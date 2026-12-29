import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  MessageSquareText,
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
} from 'lucide-react';
import type { CallTurn, LiveCallConfig } from '../types';
import { LEVEL_META } from '../types';
import {
  decodePcm16Base64ToFloat32,
  downsampleToPcm16Base64,
  formatClock,
} from '../utils/audio';
import { CallRingtone } from '../utils/ringtone';
import { LiveWaveform } from './LiveWaveform';
import { MentorAvatar } from './MentorAvatar';

type CallPhase = 'ringing' | 'connecting' | 'connected' | 'error';

interface LiveCallStageProps {
  config: LiveCallConfig;
  initialStream: MediaStream;
  onEndCall: (conversation: CallTurn[], durationSeconds: number) => void;
  onCancel: (errorMessage?: string) => void;
}

export function LiveCallStage({
  config,
  initialStream,
  onEndCall,
  onCancel,
}: LiveCallStageProps) {
  const [phase, setPhase] = useState<CallPhase>('ringing');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isIqraSpeaking, setIsIqraSpeaking] = useState(false);
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);
  const [showTranscript, setShowTranscript] = useState(true);
  const [turns, setTurns] = useState<CallTurn[]>([]);
  const [liveUserDraft, setLiveUserDraft] = useState('');
  const [liveIqraDraft, setLiveIqraDraft] = useState('');
  const [activeAnalyser, setActiveAnalyser] = useState<AnalyserNode | null>(null);

  const ringtoneRef = useRef<CallRingtone | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream>(initialStream);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const inputDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);

  const outputCtxRef = useRef<AudioContext | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);

  const isMutedRef = useRef(false);
  const isIqraSpeakingRef = useRef(false);
  const isEndingRef = useRef(false);
  const callStartedAtRef = useRef<number>(0);
  const turnsRef = useRef<CallTurn[]>([]);
  const userDraftRef = useRef('');
  const iqraDraftRef = useRef('');
  const durationRef = useRef(0);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns, liveUserDraft, liveIqraDraft]);

  const flushTurn = useCallback((speaker: 'User' | 'IQRA') => {
    const ref = speaker === 'User' ? userDraftRef : iqraDraftRef;
    const text = ref.current.replace(/\s+/g, ' ').trim();
    if (!text) return;
    ref.current = '';
    if (speaker === 'User') {
      setLiveUserDraft('');
    } else {
      setLiveIqraDraft('');
    }
    const elapsed = callStartedAtRef.current
      ? Math.max(0, Math.round((Date.now() - callStartedAtRef.current) / 1000))
      : durationRef.current;

    const prevTurns = turnsRef.current;
    const last = prevTurns[prevTurns.length - 1];
    if (last && last.speaker === speaker && elapsed - last.timestampSeconds < 3) {
      const merged = { ...last, text: `${last.text} ${text}`.trim() };
      const next = [...prevTurns.slice(0, -1), merged];
      turnsRef.current = next;
      setTurns(next);
    } else {
      const next: CallTurn[] = [
        ...prevTurns,
        {
          id: `${speaker.toLowerCase()}-${Date.now()}-${prevTurns.length}`,
          speaker,
          text,
          timestampSeconds: elapsed,
        },
      ];
      turnsRef.current = next;
      setTurns(next);
    }
  }, []);

  const stopOutputPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore stop errors.
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    isIqraSpeakingRef.current = false;
    setIsIqraSpeaking(false);
    setActiveAnalyser(inputAnalyserRef.current);
  }, []);

  const cleanupAll = useCallback(() => {
    ringtoneRef.current?.stop();
    ringtoneRef.current = null;
    stopOutputPlayback();

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore.
      }
      processorRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore.
      }
      wsRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
    }
  }, [stopOutputPlayback]);

  const scheduleAudioChunk = useCallback((base64Pcm: string) => {
    const outCtx = outputCtxRef.current;
    const outAnalyser = outputAnalyserRef.current;
    if (!outCtx || !outAnalyser) return;

    if (outCtx.state === 'suspended') {
      void outCtx.resume().catch(() => {});
    }

    const floats = decodePcm16Base64ToFloat32(base64Pcm);
    if (floats.length === 0) return;

    const buffer = outCtx.createBuffer(1, floats.length, 24000);
    buffer.getChannelData(0).set(floats);

    const source = outCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(outAnalyser);

    const startAt = Math.max(outCtx.currentTime + 0.02, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    if (!isIqraSpeakingRef.current) {
      isIqraSpeakingRef.current = true;
      setIsIqraSpeaking(true);
      setActiveAnalyser(outAnalyser);
    }

    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        isIqraSpeakingRef.current = false;
        setIsIqraSpeaking(false);
        setActiveAnalyser(inputAnalyserRef.current);
      }
    };

    source.start(startAt);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let ringMinTimer: number | null = null;
    let durationTimer: number | null = null;
    let voiceDetectTimer: number | null = null;

    // 1. Start realistic phone ringback immediately
    const ring = new CallRingtone();
    ringtoneRef.current = ring;
    ring.start();

    const setup = async () => {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      // Dedicated 24kHz output context for Gemini Live voice clarity
      let outCtx: AudioContext;
      try {
        outCtx = new AudioCtx({ sampleRate: 24000 });
      } catch {
        outCtx = new AudioCtx();
      }
      if (outCtx.state === 'suspended') {
        await outCtx.resume().catch(() => {});
      }
      const outAnalyser = outCtx.createAnalyser();
      outAnalyser.fftSize = 256;
      outAnalyser.smoothingTimeConstant = 0.78;
      outAnalyser.connect(outCtx.destination);
      outputCtxRef.current = outCtx;
      outputAnalyserRef.current = outAnalyser;
      outputDataRef.current = new Uint8Array(new ArrayBuffer(outAnalyser.frequencyBinCount));
      nextStartTimeRef.current = outCtx.currentTime;

      // Input capture context
      const inCtx = new AudioCtx();
      if (inCtx.state === 'suspended') {
        await inCtx.resume().catch(() => {});
      }
      const inSource = inCtx.createMediaStreamSource(streamRef.current);
      const inAnalyser = inCtx.createAnalyser();
      inAnalyser.fftSize = 256;
      inAnalyser.smoothingTimeConstant = 0.72;
      inSource.connect(inAnalyser);

      const processor = inCtx.createScriptProcessor(4096, 1, 1);
      const silentGain = inCtx.createGain();
      silentGain.gain.value = 0;
      inSource.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inCtx.destination);

      inputCtxRef.current = inCtx;
      inputAnalyserRef.current = inAnalyser;
      inputDataRef.current = new Uint8Array(new ArrayBuffer(inAnalyser.frequencyBinCount));
      processorRef.current = processor;
      setActiveAnalyser(inAnalyser);

      // Voice activity visual indicator
      voiceDetectTimer = window.setInterval(() => {
        if (isMutedRef.current || isIqraSpeakingRef.current) {
          setIsUserSpeaking(false);
          return;
        }
        const node = inputAnalyserRef.current;
        const buf = inputDataRef.current;
        if (!node || !buf) return;
        node.getByteTimeDomainData(buf);
        let sumSq = 0;
        for (let i = 0; i < buf.length; i++) {
          const norm = (buf[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / buf.length);
        setIsUserSpeaking(rms > 0.032);
      }, 140);

      // Give the phone ring ~1.6s of natural dialing feel before picking up
      await new Promise<void>((resolve) => {
        ringMinTimer = window.setTimeout(resolve, 1600);
      });
      if (cancelled) return;

      setPhase('connecting');

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({
        topic: config.topic,
        level: config.level,
      });
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live-call?${qs.toString()}`);
      wsRef.current = ws;

      let connectedOnce = false;

      const markConnected = () => {
        if (connectedOnce || cancelled) return;
        connectedOnce = true;
        ringtoneRef.current?.stop();
        ringtoneRef.current = null;
        callStartedAtRef.current = Date.now();
        setPhase('connected');

        durationTimer = window.setInterval(() => {
          const secs = Math.floor((Date.now() - callStartedAtRef.current) / 1000);
          durationRef.current = secs;
          setDurationSeconds(secs);
        }, 500);
      };

      processor.onaudioprocess = (audioEvent) => {
        if (cancelled || isEndingRef.current || isMutedRef.current || !connectedOnce) return;
        const activeWs = wsRef.current;
        if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;
        const input = audioEvent.inputBuffer.getChannelData(0);
        const pcmBase64 = downsampleToPcm16Base64(input, inCtx.sampleRate, 16000);
        activeWs.send(JSON.stringify({ audio: pcmBase64 }));
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
          };
          if (msg.type === 'ready') {
            markConnected();
          } else if (msg.type === 'audio' && msg.data) {
            markConnected();
            // Flush user's pending utterance once IQRA begins replying
            if (userDraftRef.current.trim()) {
              flushTurn('User');
            }
            scheduleAudioChunk(msg.data);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            if (iqraDraftRef.current.trim()) {
              flushTurn('IQRA');
            }
            const next = `${userDraftRef.current}${userDraftRef.current && !/\s$/.test(userDraftRef.current) && !/^[\s.,!?;:'"’)\]]/.test(msg.text) ? ' ' : ''}${msg.text}`;
            userDraftRef.current = next.replace(/\s+/g, ' ');
            setLiveUserDraft(userDraftRef.current.trim());
          } else if (msg.type === 'outputTranscript' && msg.text) {
            if (userDraftRef.current.trim()) {
              flushTurn('User');
            }
            const next = `${iqraDraftRef.current}${iqraDraftRef.current && !/\s$/.test(iqraDraftRef.current) && !/^[\s.,!?;:'"’)\]]/.test(msg.text) ? ' ' : ''}${msg.text}`;
            iqraDraftRef.current = next.replace(/\s+/g, ' ');
            setLiveIqraDraft(iqraDraftRef.current.trim());
          } else if (msg.type === 'turnComplete') {
            flushTurn('IQRA');
          } else if (msg.type === 'interrupted') {
            stopOutputPlayback();
            flushTurn('IQRA');
          } else if (msg.type === 'error') {
            ringtoneRef.current?.stop();
            setErrorMsg(msg.message || 'Live voice connection encountered an issue.');
            setPhase('error');
          } else if (msg.type === 'closed' && !isEndingRef.current) {
            ringtoneRef.current?.stop();
            if (!connectedOnce) {
              setErrorMsg('Could not connect to IQRA right now. Please try calling again.');
              setPhase('error');
            }
          }
        } catch {
          // Ignore malformed frames.
        }
      };

      ws.onerror = () => {
        if (cancelled || isEndingRef.current) return;
        ringtoneRef.current?.stop();
        setErrorMsg('Network issue interrupted the live call connection. You can end the call to review your conversation so far.');
        setPhase('error');
      };
    };

    void setup();

    return () => {
      cancelled = true;
      if (ringMinTimer !== null) window.clearTimeout(ringMinTimer);
      if (durationTimer !== null) window.clearInterval(durationTimer);
      if (voiceDetectTimer !== null) window.clearInterval(voiceDetectTimer);
      cleanupAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getLevel = useCallback((): number => {
    const useOutput = isIqraSpeakingRef.current;
    const node = useOutput ? outputAnalyserRef.current : inputAnalyserRef.current;
    const buf = useOutput ? outputDataRef.current : inputDataRef.current;
    if (!node || !buf) return 0;
    if (!useOutput && isMutedRef.current) return 0;
    node.getByteTimeDomainData(buf);
    let sumSq = 0;
    for (let i = 0; i < buf.length; i++) {
      const norm = (buf[i] - 128) / 128;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / buf.length);
    return Math.min(1, rms * (useOutput ? 3.8 : 4.6));
  }, []);

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    streamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });
  };

  const handleEndCall = () => {
    if (isEndingRef.current) return;
    isEndingRef.current = true;
    flushTurn('User');
    flushTurn('IQRA');
    const finalTurns = [...turnsRef.current];
    const finalDuration = callStartedAtRef.current
      ? Math.max(1, Math.round((Date.now() - callStartedAtRef.current) / 1000))
      : Math.max(1, durationRef.current);
    cleanupAll();

    if (finalTurns.filter((t) => t.speaker === 'User').length === 0) {
      onCancel(
        'IQRA did not catch any spoken English before the call ended. Try calling again and speak after IQRA greets you!',
      );
      return;
    }
    onEndCall(finalTurns, finalDuration);
  };

  const avatarMood =
    phase === 'ringing' || phase === 'connecting'
      ? 'ready'
      : isIqraSpeaking
        ? 'speaking'
        : isMuted
          ? 'idle'
          : 'listening';

  const statusLabel =
    phase === 'ringing'
      ? 'Ringing IQRA...'
      : phase === 'connecting'
        ? 'Connecting call...'
        : phase === 'error'
          ? 'Call interrupted'
          : isIqraSpeaking
            ? 'IQRA is speaking'
            : isMuted
              ? 'Microphone muted'
              : isUserSpeaking
                ? 'Listening to you...'
                : 'Listening · Go ahead';

  return (
    <section className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-[820px] flex-col items-center justify-center px-4 py-8 text-center sm:px-6 sm:py-12">
      <div className="sm-panel animate-sm-fade-up w-full rounded-2xl border-emerald-400/22 px-6 py-9 sm:px-10 sm:py-11">
        <p className="text-xs font-medium text-emerald-300/85">
          Live Call <span aria-hidden="true">·</span> {LEVEL_META[config.level].label}
        </p>
        <h1 className="mx-auto mt-1.5 max-w-2xl font-display text-balance text-2xl font-bold tracking-tight text-white sm:text-3xl">
          {config.topic}
        </h1>

        <div className="mt-7 flex justify-center">
          <MentorAvatar mood={avatarMood} size="xl" variant="call" getLevel={getLevel} />
        </div>

        <div className="mt-5 flex flex-col items-center gap-1.5">
          <div className="inline-flex items-center gap-2 text-sm font-medium">
            {phase === 'connected' && isIqraSpeaking ? (
              <Volume2 className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            ) : phase === 'connected' && isMuted ? (
              <MicOff className="h-4 w-4 text-amber-300" aria-hidden="true" />
            ) : (
              <Mic
                className={`h-4 w-4 ${
                  phase === 'connected' ? 'text-emerald-400' : 'text-cyan-300 animate-pulse'
                }`}
                aria-hidden="true"
              />
            )}
            <span
              className={
                isIqraSpeaking
                  ? 'text-cyan-200'
                  : isMuted
                    ? 'text-amber-200'
                    : phase === 'error'
                      ? 'text-rose-300'
                      : 'text-emerald-200'
              }
            >
              {statusLabel}
            </span>
          </div>

          <p
            aria-live="off"
            className="font-mono text-3xl font-semibold tracking-tight text-white tabular-nums sm:text-4xl"
          >
            {formatClock(durationSeconds)}
          </p>
        </div>

        <div className="mx-auto mt-6 max-w-lg">
          <LiveWaveform
            analyser={activeAnalyser}
            active={phase === 'connected' && (isIqraSpeaking || !isMuted)}
            overtime={false}
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mx-auto mt-5 flex max-w-lg items-start gap-2.5 rounded-xl border border-rose-400/35 bg-rose-950/55 px-4 py-3 text-left text-xs leading-relaxed text-rose-100"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
            <p>{errorMsg}</p>
          </div>
        )}

        {/* Call Controls */}
        <div className="mt-8 flex items-center justify-center gap-6 sm:gap-8">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            className="flex flex-col items-center gap-2 cursor-pointer"
          >
            <span
              className={`flex h-14 w-14 items-center justify-center rounded-full border transition-all sm:h-16 sm:w-16 ${
                isMuted
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                  : 'border-slate-600/80 bg-slate-900/75 text-slate-100 hover:border-cyan-400/50 hover:text-cyan-200'
              }`}
            >
              {isMuted ? (
                <MicOff className="h-6 w-6" aria-hidden="true" />
              ) : (
                <Mic className="h-6 w-6" aria-hidden="true" />
              )}
            </span>
            <span className="text-xs font-medium text-slate-300">
              {isMuted ? 'Unmute' : 'Mute'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleEndCall}
            aria-label="End Call"
            className="group flex flex-col items-center gap-2 cursor-pointer"
          >
            <span className="flex h-18 w-18 items-center justify-center rounded-full bg-rose-600 text-white shadow-[0_0_32px_-4px_rgba(244,63,94,0.75)] transition-all duration-150 group-hover:scale-105 group-hover:bg-rose-500 group-active:scale-95 sm:h-20 sm:w-20">
              <PhoneOff className="h-7 w-7 sm:h-8 sm:w-8" aria-hidden="true" />
            </span>
            <span className="text-xs font-bold tracking-wide text-rose-300">
              End Call
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowTranscript((prev) => !prev)}
            aria-expanded={showTranscript}
            className="flex flex-col items-center gap-2 cursor-pointer"
          >
            <span
              className={`flex h-14 w-14 items-center justify-center rounded-full border transition-all sm:h-16 sm:w-16 ${
                showTranscript
                  ? 'border-cyan-400/50 bg-cyan-500/18 text-cyan-200'
                  : 'border-slate-600/80 bg-slate-900/75 text-slate-300 hover:border-cyan-400/40'
              }`}
            >
              <MessageSquareText className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="text-xs font-medium text-slate-300">
              {showTranscript ? 'Hide text' : 'Show text'}
            </span>
          </button>
        </div>

        {showTranscript && (
          <div className="mx-auto mt-7 max-w-xl rounded-xl border border-cyan-400/18 bg-slate-950/70 p-4 text-left sm:p-5">
            <p className="text-xs font-medium text-cyan-300/85">
              Live conversation notes
            </p>
            <div className="mt-3 max-h-48 space-y-3 overflow-y-auto pr-1 text-sm leading-relaxed">
              {turns.length === 0 && !liveIqraDraft && !liveUserDraft && (
                <p className="text-slate-400">
                  {phase === 'ringing' || phase === 'connecting'
                    ? 'Connecting you to IQRA...'
                    : 'IQRA is ready to greet you.'}
                </p>
              )}

              {turns.map((turn) => (
                <div key={turn.id} className={turn.speaker === 'IQRA' ? 'text-cyan-100' : 'text-slate-100'}>
                  <span
                    className={`mr-2 font-mono text-xs font-semibold ${
                      turn.speaker === 'IQRA' ? 'text-cyan-300' : 'text-emerald-300'
                    }`}
                  >
                    {turn.speaker}:
                  </span>
                  <span>{turn.text}</span>
                </div>
              ))}

              {liveIqraDraft && (
                <div className="text-cyan-100/85 italic">
                  <span className="mr-2 font-mono text-xs font-semibold not-italic text-cyan-300">
                    IQRA:
                  </span>
                  <span>{liveIqraDraft}</span>
                </div>
              )}

              {liveUserDraft && (
                <div className="text-slate-200/85 italic">
                  <span className="mr-2 font-mono text-xs font-semibold not-italic text-emerald-300">
                    You:
                  </span>
                  <span>{liveUserDraft}</span>
                </div>
              )}
              <div ref={transcriptEndRef} />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
