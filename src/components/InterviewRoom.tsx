import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  FileText,
  MessageSquareText,
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
  WifiOff,
} from 'lucide-react';
import type { InterviewConfig, InterviewTurn } from '../types';
import { LEVEL_META, getEffectiveJobRole } from '../types';
import {
  decodePcm16Base64ToFloat32,
  downsampleToPcm16Base64,
  formatClock,
} from '../utils/audio';
import { playMeetingConnectChime } from '../utils/ringtone';
import { LiveWaveform } from './LiveWaveform';
import { MentorAvatar } from './MentorAvatar';

type RoomPhase = 'preparing' | 'connecting' | 'connected' | 'error';

interface InterviewRoomProps {
  config: InterviewConfig;
  initialStream: MediaStream;
  onEndInterview: (transcript: InterviewTurn[], durationSeconds: number) => void;
  onCancel: (errorMessage?: string) => void;
}

export function InterviewRoom({
  config,
  initialStream,
  onEndInterview,
  onCancel,
}: InterviewRoomProps) {
  const [phase, setPhase] = useState<RoomPhase>('preparing');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isIqraSpeaking, setIsIqraSpeaking] = useState(false);
  const [isCandidateSpeaking, setIsCandidateSpeaking] = useState(false);
  const [showTranscript, setShowTranscript] = useState(true);
  const [turns, setTurns] = useState<InterviewTurn[]>([]);
  const [liveCandidateDraft, setLiveCandidateDraft] = useState('');
  const [liveIqraDraft, setLiveIqraDraft] = useState('');
  const [activeAnalyser, setActiveAnalyser] = useState<AnalyserNode | null>(null);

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
  const startedAtRef = useRef<number>(0);
  const turnsRef = useRef<InterviewTurn[]>([]);
  const candidateDraftRef = useRef('');
  const iqraDraftRef = useRef('');
  const durationRef = useRef(0);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const effectiveRole = getEffectiveJobRole(config);
  const candidateLabel = config.resumeSummary?.candidateName
    ? config.resumeSummary.candidateName.split(' ')[0]
    : 'You';

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns, liveCandidateDraft, liveIqraDraft]);

  const flushTurn = useCallback((speaker: 'Candidate' | 'IQRA') => {
    const ref = speaker === 'Candidate' ? candidateDraftRef : iqraDraftRef;
    const text = ref.current.replace(/\s+/g, ' ').trim();
    if (!text) return;
    ref.current = '';
    if (speaker === 'Candidate') {
      setLiveCandidateDraft('');
    } else {
      setLiveIqraDraft('');
    }

    const elapsed = startedAtRef.current
      ? Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000))
      : durationRef.current;

    const prevTurns = turnsRef.current;
    const last = prevTurns[prevTurns.length - 1];
    if (last && last.speaker === speaker && elapsed - last.timestampSeconds < 3) {
      const merged = { ...last, text: `${last.text} ${text}`.trim() };
      const next = [...prevTurns.slice(0, -1), merged];
      turnsRef.current = next;
      setTurns(next);
    } else {
      const next: InterviewTurn[] = [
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
    let prepTimer: number | null = null;
    let durationTimer: number | null = null;
    let voiceDetectTimer: number | null = null;

    // Play realistic corporate meeting connection chime immediately
    playMeetingConnectChime();

    const setup = async () => {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      // Dedicated 24kHz output context for Gemini Live speech clarity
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

      // Voice activity detector for candidate visual indicator
      voiceDetectTimer = window.setInterval(() => {
        if (isMutedRef.current || isIqraSpeakingRef.current) {
          setIsCandidateSpeaking(false);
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
        setIsCandidateSpeaking(rms > 0.032);
      }, 140);

      // Brief calm preparation screen before IQRA joins
      await new Promise<void>((resolve) => {
        prepTimer = window.setTimeout(resolve, 1450);
      });
      if (cancelled) return;

      setPhase('connecting');

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/interview`);
      wsRef.current = ws;

      let connectedOnce = false;

      const markConnected = () => {
        if (connectedOnce || cancelled) return;
        connectedOnce = true;
        startedAtRef.current = Date.now();
        setPhase('connected');

        durationTimer = window.setInterval(() => {
          const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
          durationRef.current = secs;
          setDurationSeconds(secs);
        }, 500);
      };

      ws.onopen = () => {
        if (cancelled) return;
        ws.send(
          JSON.stringify({
            type: 'init',
            config: {
              jobRole: effectiveRole,
              experienceLevel: config.experienceLevel,
              interviewType: config.interviewType,
              difficulty: config.difficulty,
              language: config.language,
              resumeSummary: config.resumeSummary,
            },
          }),
        );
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
            if (candidateDraftRef.current.trim()) {
              flushTurn('Candidate');
            }
            scheduleAudioChunk(msg.data);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            if (iqraDraftRef.current.trim()) {
              flushTurn('IQRA');
            }
            const next = `${candidateDraftRef.current}${candidateDraftRef.current && !/\s$/.test(candidateDraftRef.current) && !/^[\s.,!?;:'"’)\]]/.test(msg.text) ? ' ' : ''}${msg.text}`;
            candidateDraftRef.current = next.replace(/\s+/g, ' ');
            setLiveCandidateDraft(candidateDraftRef.current.trim());
          } else if (msg.type === 'outputTranscript' && msg.text) {
            if (candidateDraftRef.current.trim()) {
              flushTurn('Candidate');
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
            setErrorMsg(msg.message || 'Live interview connection encountered an issue.');
            setPhase('error');
          } else if (msg.type === 'closed' && !isEndingRef.current) {
            if (!connectedOnce) {
              setErrorMsg('Could not join the AI Interview Room right now. Please try again.');
              setPhase('error');
            }
          }
        } catch {
          // Ignore malformed frames.
        }
      };

      ws.onerror = () => {
        if (cancelled || isEndingRef.current) return;
        setErrorMsg(
          'Network issue interrupted the interview connection. You can end the interview to evaluate your saved transcript so far.',
        );
        setPhase('error');
      };
    };

    void setup();

    return () => {
      cancelled = true;
      if (prepTimer !== null) window.clearTimeout(prepTimer);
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

  const handleEndInterview = () => {
    if (isEndingRef.current) return;
    isEndingRef.current = true;
    flushTurn('Candidate');
    flushTurn('IQRA');
    const finalTurns = [...turnsRef.current];
    const finalDuration = startedAtRef.current
      ? Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000))
      : Math.max(1, durationRef.current);
    cleanupAll();

    if (finalTurns.filter((t) => t.speaker === 'Candidate').length === 0) {
      onCancel(
        'No spoken answers were captured before the interview ended. Please enter the room and respond after IQRA greets you.',
      );
      return;
    }
    onEndInterview(finalTurns, finalDuration);
  };

  const avatarMood =
    phase === 'preparing' || phase === 'connecting'
      ? 'analyzing'
      : isIqraSpeaking
        ? 'speaking'
        : isMuted
          ? 'idle'
          : 'listening';

  const statusLabel =
    phase === 'preparing'
      ? 'Preparing your interview room...'
      : phase === 'connecting'
        ? 'Connecting with IQRA...'
        : phase === 'error'
          ? 'Connection interrupted'
          : isIqraSpeaking
            ? 'IQRA is speaking'
            : isMuted
              ? 'Microphone muted'
              : isCandidateSpeaking
                ? 'Listening to your answer...'
                : 'Listening · Go ahead';

  return (
    <section className="mx-auto max-w-[1160px] px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      {/* Virtual Room Top Status Bar */}
      <div className="sm-panel-soft mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 via-violet-600 to-cyan-500 text-white">
            <Briefcase className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="font-display text-sm font-bold text-white sm:text-base">
              {effectiveRole}
            </p>
            <p className="text-xs text-slate-400">
              {config.experienceLevel} <span aria-hidden="true">·</span> {config.interviewType}{' '}
              <span aria-hidden="true">·</span> {LEVEL_META[config.difficulty].shortLabel}
              {config.resumeSummary && (
                <>
                  {' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <FileText className="h-3 w-3" aria-hidden="true" />
                    Resume active
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-5">
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-xs font-medium ${
              phase === 'connected'
                ? 'text-emerald-300'
                : phase === 'error'
                  ? 'text-rose-300'
                  : 'text-cyan-300'
            }`}
          >
            {phase === 'connected' ? (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : phase === 'error' ? (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" aria-hidden="true" />
            )}
            {phase === 'connected'
              ? 'Connected'
              : phase === 'error'
                ? 'Interrupted'
                : 'Connecting'}
          </span>
          <span
            aria-live="off"
            className="font-mono text-lg font-semibold tracking-tight text-white tabular-nums"
          >
            {formatClock(durationSeconds)}
          </span>
        </div>
      </div>

      {/* Main Split Interview Room */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Interviewer Stage */}
        <div
          className={`sm-panel flex flex-col items-center justify-between rounded-2xl border-violet-400/25 px-5 py-7 text-center sm:px-7 ${
            showTranscript ? 'lg:col-span-7' : 'lg:col-span-12'
          }`}
        >
          <div className="w-full">
            <p className="font-mono text-xs font-medium text-violet-300">
              AI Interview Room <span aria-hidden="true">·</span> {config.language === 'English' ? 'English' : 'English + Hindi Support'}
            </p>

            <div className="mt-5 flex justify-center px-1">
              <MentorAvatar mood={avatarMood} size="xl" variant="interview" getLevel={getLevel} />
            </div>

            <p className="mt-5 font-display text-lg font-bold text-white">IQRA</p>
            <div className="mt-1.5 inline-flex items-center gap-2 text-sm font-medium">
              {phase === 'connected' && isIqraSpeaking ? (
                <Volume2 className="h-4 w-4 text-cyan-300" aria-hidden="true" />
              ) : phase === 'connected' && isMuted ? (
                <MicOff className="h-4 w-4 text-amber-300" aria-hidden="true" />
              ) : (
                <Mic
                  className={`h-4 w-4 ${
                    phase === 'connected' ? 'text-emerald-400' : 'text-violet-300 animate-pulse'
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

            {phase === 'preparing' && (
              <p className="mx-auto mt-3 max-w-sm text-xs leading-relaxed text-slate-300">
                Take a deep breath and sit comfortably. IQRA will greet you in a moment — speak naturally and finish your answers at your own pace.
              </p>
            )}

            <div className="mx-auto mt-6 max-w-md">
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
          </div>

          {/* Room Controls */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-6 border-t border-cyan-400/15 pt-7 sm:gap-8 w-full">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className="flex flex-col items-center gap-2 cursor-pointer"
            >
              <span
                className={`flex h-14 w-14 items-center justify-center rounded-full border transition-all ${
                  isMuted
                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                    : 'border-slate-600/80 bg-slate-900/75 text-slate-100 hover:border-cyan-400/50 hover:text-cyan-200'
                }`}
              >
                {isMuted ? (
                  <MicOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Mic className="h-5 w-5" aria-hidden="true" />
                )}
              </span>
              <span className="text-xs font-medium text-slate-300">
                {isMuted ? 'Unmute' : 'Mute'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleEndInterview}
              aria-label="End Interview"
              className="group flex flex-col items-center gap-2 cursor-pointer"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-[0_0_32px_-4px_rgba(244,63,94,0.75)] transition-all duration-150 group-hover:scale-105 group-hover:bg-rose-500 group-active:scale-95">
                <PhoneOff className="h-6 w-6" aria-hidden="true" />
              </span>
              <span className="text-xs font-bold tracking-wide text-rose-300">
                End Interview
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowTranscript((prev) => !prev)}
              aria-expanded={showTranscript}
              className="flex flex-col items-center gap-2 cursor-pointer"
            >
              <span
                className={`flex h-14 w-14 items-center justify-center rounded-full border transition-all ${
                  showTranscript
                    ? 'border-cyan-400/50 bg-cyan-500/18 text-cyan-200'
                    : 'border-slate-600/80 bg-slate-900/75 text-slate-300 hover:border-cyan-400/40'
                }`}
              >
                <MessageSquareText className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-xs font-medium text-slate-300">
                {showTranscript ? 'Hide transcript' : 'Show transcript'}
              </span>
            </button>
          </div>
        </div>

        {/* Right: Live Conversation Transcript */}
        {showTranscript && (
          <aside className="sm-panel flex max-h-[640px] flex-col rounded-2xl border-cyan-400/20 p-5 sm:p-6 lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-cyan-400/15 pb-3.5">
              <h2 className="font-display text-sm font-bold text-white">
                Live Interview Transcript
              </h2>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {turns.length} {turns.length === 1 ? 'turn' : 'turns'}
              </span>
            </div>

            <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1 text-sm leading-relaxed">
              {turns.length === 0 && !liveIqraDraft && !liveCandidateDraft && (
                <p className="text-slate-400">
                  {phase === 'preparing' || phase === 'connecting'
                    ? 'Waiting for IQRA to join the room...'
                    : 'The interview transcript will appear here live as you and IQRA speak.'}
                </p>
              )}

              {turns.map((turn) => {
                const isIqra = turn.speaker === 'IQRA';
                return (
                  <div
                    key={turn.id}
                    className={`rounded-xl border px-3.5 py-2.5 ${
                      isIqra
                        ? 'border-violet-400/22 bg-violet-950/20 text-slate-100'
                        : 'border-cyan-400/20 bg-slate-900/70 text-slate-100'
                    }`}
                  >
                    <p
                      className={`font-mono text-[11px] font-semibold ${
                        isIqra ? 'text-violet-300' : 'text-cyan-300'
                      }`}
                    >
                      {isIqra ? 'IQRA' : candidateLabel} · {formatClock(turn.timestampSeconds)}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed">{turn.text}</p>
                  </div>
                );
              })}

              {liveIqraDraft && (
                <div className="rounded-xl border border-violet-400/25 bg-violet-950/25 px-3.5 py-2.5 text-slate-200 italic">
                  <p className="font-mono text-[11px] font-semibold not-italic text-violet-300">
                    IQRA · speaking
                  </p>
                  <p className="mt-1 text-sm">{liveIqraDraft}</p>
                </div>
              )}

              {liveCandidateDraft && (
                <div className="rounded-xl border border-cyan-400/25 bg-slate-900/80 px-3.5 py-2.5 text-slate-200 italic">
                  <p className="font-mono text-[11px] font-semibold not-italic text-cyan-300">
                    {candidateLabel} · speaking
                  </p>
                  <p className="mt-1 text-sm">{liveCandidateDraft}</p>
                </div>
              )}
              <div ref={transcriptEndRef} />
            </div>

            <p className="mt-4 border-t border-cyan-400/12 pt-3 text-[11px] leading-relaxed text-slate-400">
              Your complete transcript is saved locally during the call and sent once to evaluate all 10 interview scores after you click End Interview.
            </p>
          </aside>
        )}
      </div>
    </section>
  );
}
