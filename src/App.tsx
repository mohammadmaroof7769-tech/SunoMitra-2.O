import { useCallback, useEffect, useRef, useState } from 'react';
import { AnalyzingView } from './components/AnalyzingView';
import { CountdownModal } from './components/CountdownModal';
import { ElectronicBackground } from './components/ElectronicBackground';
import { Header } from './components/Header';
import { HomeHub } from './components/HomeHub';
import { InterviewReportView } from './components/InterviewReportView';
import { InterviewRoom } from './components/InterviewRoom';
import { InterviewSetup } from './components/InterviewSetup';
import { LiveCallReportView } from './components/LiveCallReportView';
import { LiveCallSetup } from './components/LiveCallSetup';
import { LiveCallStage } from './components/LiveCallStage';
import { PresentationStage } from './components/PresentationStage';
import { ReportView } from './components/ReportView';
import { SetupView } from './components/SetupView';
import { useVoicePlayer } from './hooks/useVoicePlayer';
import type {
  AppStage,
  CallTurn,
  EvaluationReport,
  InterviewConfig,
  InterviewReport,
  InterviewTurn,
  LiveCallConfig,
  LiveCallReport,
  SessionConfig,
} from './types';
import { LEVEL_META, getEffectiveJobRole } from './types';
import {
  blobToBase64,
  downsampleToPcm16Base64,
  pickSupportedMimeType,
} from './utils/audio';
import type { GeneratedPdfAsset } from './utils/pdfReport';
import {
  buildInterviewPdf,
  buildLiveCallPdf,
  buildPresentationPdf,
} from './utils/pdfReport';

const DEFAULT_CONFIG: SessionConfig = {
  topic: '',
  durationMinutes: 3,
  level: 'Intermediate',
};

const DEFAULT_CALL_CONFIG: LiveCallConfig = {
  topic: '',
  level: 'Intermediate',
};

const DEFAULT_INTERVIEW_CONFIG: InterviewConfig = {
  role: 'Software Developer',
  customRole: '',
  experienceLevel: 'Fresher',
  interviewType: 'Mixed Interview',
  difficulty: 'Intermediate',
  language: 'English',
  resumeSummary: null,
};

function describeMicError(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Microphone access was blocked. Please allow microphone access for SunoMitra in your browser address bar, then try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was detected on this device. Please connect a microphone and try again.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your microphone is currently in use by another application. Close the other app or select a different microphone, then try again.';
  }
  if (name === 'OverconstrainedError') {
    return 'Could not initialize your microphone with default audio settings. Please check your input device and try again.';
  }
  return 'Unable to access your microphone. Please verify microphone permissions in your browser and try again.';
}

export function App() {
  const [stage, setStage] = useState<AppStage>('home');

  // Verbal Presentation state
  const [config, setConfig] = useState<SessionConfig>(DEFAULT_CONFIG);
  const [isRequestingMic, setIsRequestingMic] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordedSeconds, setRecordedSeconds] = useState(0);
  const [hasSpoken, setHasSpoken] = useState(false);
  const [silentSeconds, setSilentSeconds] = useState(0);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [liveFinalTranscript, setLiveFinalTranscript] = useState('');
  const [liveInterimTranscript, setLiveInterimTranscript] = useState('');
  const [liveCaptionNote, setLiveCaptionNote] = useState<string | null>(null);
  const [report, setReport] = useState<EvaluationReport | null>(null);

  // Live Call with IQRA state
  const [callConfig, setCallConfig] = useState<LiveCallConfig>(DEFAULT_CALL_CONFIG);
  const [isConnectingCall, setIsConnectingCall] = useState(false);
  const [callError, setCallError] = useState<string | null>(null);
  const [callStream, setCallStream] = useState<MediaStream | null>(null);
  const [callDurationSeconds, setCallDurationSeconds] = useState(0);
  const [liveCallReport, setLiveCallReport] = useState<LiveCallReport | null>(null);

  // AI Interview Room state
  const [interviewConfig, setInterviewConfig] = useState<InterviewConfig>(DEFAULT_INTERVIEW_CONFIG);
  const [isStartingInterview, setIsStartingInterview] = useState(false);
  const [interviewError, setInterviewError] = useState<string | null>(null);
  const [interviewStream, setInterviewStream] = useState<MediaStream | null>(null);
  const [interviewDurationSeconds, setInterviewDurationSeconds] = useState(0);
  const [interviewReport, setInterviewReport] = useState<InterviewReport | null>(null);

  const [pdfAsset, setPdfAsset] = useState<GeneratedPdfAsset | null>(null);

  const topicInputRef = useRef<HTMLInputElement | null>(null);
  const callTopicInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recAudioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const timeDomainRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recorderMimeRef = useRef<string>('audio/webm');
  const wsRef = useRef<WebSocket | null>(null);
  const timerIntervalRef = useRef<number | null>(null);
  const startTimestampRef = useRef<number>(0);
  const lastVoiceTimestampRef = useRef<number>(0);
  const hasSpokenRef = useRef(false);
  const stoppingRef = useRef(false);
  const configRef = useRef(config);
  const callConfigRef = useRef(callConfig);
  const interviewConfigRef = useRef(interviewConfig);
  const pdfUrlRef = useRef<string | null>(null);

  const voicePlayer = useVoicePlayer();

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    callConfigRef.current = callConfig;
  }, [callConfig]);

  useEffect(() => {
    interviewConfigRef.current = interviewConfig;
  }, [interviewConfig]);

  const setPdfUrlSafe = useCallback((nextAsset: GeneratedPdfAsset | null) => {
    if (pdfUrlRef.current) {
      URL.revokeObjectURL(pdfUrlRef.current);
      pdfUrlRef.current = null;
    }
    if (nextAsset) {
      pdfUrlRef.current = nextAsset.url;
    }
    setPdfAsset(nextAsset);
  }, []);

  const updatePdfForReport = useCallback(
    (nextReport: EvaluationReport | null) => {
      if (!nextReport) {
        setPdfUrlSafe(null);
        return;
      }
      try {
        setPdfUrlSafe(buildPresentationPdf(nextReport));
      } catch (err) {
        console.error('Could not generate presentation PDF:', err);
        setPdfUrlSafe(null);
      }
    },
    [setPdfUrlSafe],
  );

  const updatePdfForCallReport = useCallback(
    (nextReport: LiveCallReport | null) => {
      if (!nextReport) {
        setPdfUrlSafe(null);
        return;
      }
      try {
        setPdfUrlSafe(buildLiveCallPdf(nextReport));
      } catch (err) {
        console.error('Could not generate live call PDF:', err);
        setPdfUrlSafe(null);
      }
    },
    [setPdfUrlSafe],
  );

  const updatePdfForInterviewReport = useCallback(
    (nextReport: InterviewReport | null) => {
      if (!nextReport) {
        setPdfUrlSafe(null);
        return;
      }
      try {
        setPdfUrlSafe(buildInterviewPdf(nextReport));
      } catch (err) {
        console.error('Could not generate interview PDF:', err);
        setPdfUrlSafe(null);
      }
    },
    [setPdfUrlSafe],
  );

  const getMicLevel = useCallback((): number => {
    const node = analyserRef.current;
    const buf = timeDomainRef.current;
    if (!node || !buf) return 0;
    node.getByteTimeDomainData(buf);
    let sumSq = 0;
    for (let i = 0; i < buf.length; i++) {
      const normalized = (buf[i] - 128) / 128;
      sumSq += normalized * normalized;
    }
    const rms = Math.sqrt(sumSq / buf.length);
    return Math.min(1, rms * 4.5);
  }, []);

  const teardownCaptionStream = useCallback(() => {
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
      processorRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore close errors.
      }
      wsRef.current = null;
    }
  }, []);

  const teardownCaptureResources = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    teardownCaptionStream();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors.
      }
    }
    mediaRecorderRef.current = null;
    if (recAudioCtxRef.current) {
      recAudioCtxRef.current.close().catch(() => {});
      recAudioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    analyserRef.current = null;
    timeDomainRef.current = null;
    setAnalyser(null);
  }, [teardownCaptionStream]);

  useEffect(() => {
    return () => {
      teardownCaptureResources();
      if (pdfUrlRef.current) {
        URL.revokeObjectURL(pdfUrlRef.current);
      }
    };
  }, [teardownCaptureResources]);

  const startLiveCaptionBridge = useCallback((stream: MediaStream, ctx: AudioContext) => {
    setLiveFinalTranscript('');
    setLiveInterimTranscript('');
    setLiveCaptionNote(null);

    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/transcribe`);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            text?: string;
            reason?: string;
          };
          if (msg.type === 'interim' && typeof msg.text === 'string') {
            setLiveInterimTranscript(msg.text.trim());
          } else if (msg.type === 'final' && typeof msg.text === 'string') {
            const added = msg.text.trim();
            if (added) {
              setLiveFinalTranscript((prev) => (prev ? `${prev} ${added}` : added));
            }
            setLiveInterimTranscript('');
          } else if (msg.type === 'unavailable' && msg.reason) {
            setLiveCaptionNote(msg.reason);
          }
        } catch {
          // Ignore malformed message.
        }
      };

      ws.onerror = () => {
        setLiveCaptionNote('Live captions unavailable; your full presentation audio is still being recorded.');
      };

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const muteGain = ctx.createGain();
      muteGain.gain.value = 0;

      source.connect(processor);
      processor.connect(muteGain);
      muteGain.connect(ctx.destination);
      processorRef.current = processor;

      processor.onaudioprocess = (audioEvent) => {
        const currentWs = wsRef.current;
        if (!currentWs || currentWs.readyState !== WebSocket.OPEN) return;
        const input = audioEvent.inputBuffer.getChannelData(0);
        const pcmBase64 = downsampleToPcm16Base64(input, ctx.sampleRate, 16000);
        currentWs.send(JSON.stringify({ audio: pcmBase64 }));
      };
    } catch {
      setLiveCaptionNote('Live captions unavailable; your full presentation audio is still being recorded.');
    }
  }, []);

  // ---------- Option 1: Verbal Presentation handlers ----------
  const handleSubmitStart = useCallback(
    async (submitted: SessionConfig) => {
      setBannerError(null);
      setConfig(submitted);
      configRef.current = submitted;
      voicePlayer.stop();
      voicePlayer.unlockAudio();

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setBannerError(
          'Your browser does not support microphone recording here. Please open SunoMitra in a modern browser over HTTPS.',
        );
        return;
      }
      if (typeof MediaRecorder === 'undefined') {
        setBannerError(
          'Audio recording (MediaRecorder) is unavailable in this browser. Please switch to an updated Chrome, Edge, Firefox, or Safari browser.',
        );
        return;
      }

      setIsRequestingMic(true);
      teardownCaptureResources();

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        streamRef.current = stream;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
        const source = ctx.createMediaStreamSource(stream);
        const node = ctx.createAnalyser();
        node.fftSize = 256;
        node.smoothingTimeConstant = 0.72;
        source.connect(node);

        recAudioCtxRef.current = ctx;
        analyserRef.current = node;
        timeDomainRef.current = new Uint8Array(new ArrayBuffer(node.frequencyBinCount));
        setAnalyser(node);

        stoppingRef.current = false;
        setStage('countdown');
      } catch (err) {
        teardownCaptureResources();
        setBannerError(describeMicError(err));
      } finally {
        setIsRequestingMic(false);
      }
    },
    [teardownCaptureResources, voicePlayer],
  );

  const startRecordingNow = useCallback(() => {
    const stream = streamRef.current;
    const ctx = recAudioCtxRef.current;
    if (!stream || !ctx) {
      setBannerError('Microphone stream was lost before recording started. Please try again.');
      setStage('setup');
      return;
    }

    recordedChunksRef.current = [];
    const preferredMime = pickSupportedMimeType();
    let recorder: MediaRecorder;
    try {
      const options: MediaRecorderOptions = {};
      if (preferredMime) options.mimeType = preferredMime;
      options.audioBitsPerSecond = 32000;
      recorder = new MediaRecorder(stream, options);
    } catch {
      recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
    }

    recorderMimeRef.current = recorder.mimeType || preferredMime || 'audio/webm';
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        recordedChunksRef.current.push(event.data);
      }
    };

    mediaRecorderRef.current = recorder;
    recorder.start(1000);

    startLiveCaptionBridge(stream, ctx);

    const now = Date.now();
    startTimestampRef.current = now;
    lastVoiceTimestampRef.current = now;
    hasSpokenRef.current = false;
    setHasSpoken(false);
    setSilentSeconds(0);
    setElapsedSeconds(0);

    timerIntervalRef.current = window.setInterval(() => {
      const tickNow = Date.now();
      const elapsed = Math.floor((tickNow - startTimestampRef.current) / 1000);
      setElapsedSeconds(elapsed);

      const level = getMicLevel();
      if (level > 0.08) {
        lastVoiceTimestampRef.current = tickNow;
        if (!hasSpokenRef.current) {
          hasSpokenRef.current = true;
          setHasSpoken(true);
        }
        setSilentSeconds(0);
      } else {
        setSilentSeconds(Math.floor((tickNow - lastVoiceTimestampRef.current) / 1000));
      }
    }, 250);

    setStage('presenting');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [getMicLevel, startLiveCaptionBridge]);

  const handleCancelActiveSession = useCallback(() => {
    teardownCaptureResources();
    recordedChunksRef.current = [];
    setLiveFinalTranscript('');
    setLiveInterimTranscript('');
    setStage('setup');
  }, [teardownCaptureResources]);

  const handleStopAndEvaluate = useCallback(async () => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;
    voicePlayer.unlockAudio();

    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    teardownCaptionStream();

    const actualSeconds = Math.max(1, Math.round((Date.now() - startTimestampRef.current) / 1000));
    setRecordedSeconds(actualSeconds);

    const recorder = mediaRecorderRef.current;
    const mimeType = recorder?.mimeType || recorderMimeRef.current || 'audio/webm';

    const finalizedBlob = await new Promise<Blob>((resolve) => {
      if (!recorder || recorder.state === 'inactive') {
        resolve(new Blob(recordedChunksRef.current, { type: mimeType }));
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve(new Blob(recordedChunksRef.current, { type: mimeType }));
      };
      recorder.onstop = finish;
      recorder.onerror = finish;
      try {
        recorder.stop();
      } catch {
        finish();
      }
      window.setTimeout(finish, 2500);
    });

    teardownCaptureResources();
    recordedChunksRef.current = [];
    setStage('analyzing');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    const activeConfig = configRef.current;

    try {
      if (finalizedBlob.size < 400) {
        throw new Error(
          'The recording was too short or empty. Please check your microphone and speak for a few seconds before pressing Stop.',
        );
      }

      const audioBase64 = await blobToBase64(finalizedBlob);
      const response = await fetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: activeConfig.topic,
          targetDurationMinutes: activeConfig.durationMinutes,
          actualDurationSeconds: actualSeconds,
          level: activeConfig.level,
          mimeType,
          audioBase64,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as Partial<EvaluationReport> & {
        error?: string;
      };

      if (!response.ok || !data.id || !data.scores || !data.rawTranscript) {
        throw new Error(data.error || 'IQRA could not evaluate your presentation. Please try again.');
      }

      const completedReport = data as EvaluationReport;
      voicePlayer.clearCache();
      setReport(completedReport);
      updatePdfForReport(completedReport);
      setBannerError(null);
      setStage('report');
      window.scrollTo({ top: 0, behavior: 'smooth' });

      if (completedReport.spokenFeedbackScript) {
        void voicePlayer.playTrack(
          'feedback',
          completedReport.spokenFeedbackScript,
          'feedback',
          true,
        );
      }
    } catch (err) {
      setBannerError(
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while evaluating your presentation.',
      );
      setStage('setup');
    } finally {
      stoppingRef.current = false;
    }
  }, [teardownCaptionStream, teardownCaptureResources, updatePdfForReport, voicePlayer]);

  const handleRefinedGenerated = useCallback(
    (reportId: string, refinedPresentation: string) => {
      setReport((curr) => {
        if (!curr || curr.id !== reportId) return curr;
        return { ...curr, refinedPresentation };
      });
    },
    [],
  );

  // ---------- Option 2: Live Call with IQRA handlers ----------
  const handleStartLiveCall = useCallback(
    async (submitted: LiveCallConfig) => {
      setCallError(null);
      setCallConfig(submitted);
      callConfigRef.current = submitted;
      voicePlayer.stop();
      voicePlayer.unlockAudio();

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCallError(
          'Your browser does not support microphone access here. Please open SunoMitra in a modern browser over HTTPS.',
        );
        return;
      }

      setIsConnectingCall(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        setCallStream(stream);
        setStage('live-call');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        setCallError(describeMicError(err));
      } finally {
        setIsConnectingCall(false);
      }
    },
    [voicePlayer],
  );

  const handleCancelLiveCall = useCallback((errorMessage?: string) => {
    setCallStream(null);
    if (errorMessage) {
      setCallError(errorMessage);
    }
    setStage('live-setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleEndLiveCall = useCallback(
    async (conversation: CallTurn[], durationSeconds: number) => {
      setCallStream(null);
      setCallDurationSeconds(durationSeconds);
      voicePlayer.unlockAudio();
      setStage('live-analyzing');
      window.scrollTo({ top: 0, behavior: 'smooth' });

      const activeCall = callConfigRef.current;

      try {
        const response = await fetch('/api/evaluate-call', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            topic: activeCall.topic,
            level: activeCall.level,
            durationSeconds,
            conversation,
          }),
        });

        const data = (await response.json().catch(() => ({}))) as Partial<LiveCallReport> & {
          error?: string;
        };

        if (!response.ok || !data.id || !data.scores) {
          throw new Error(
            data.error || 'IQRA could not evaluate your call right now. Please try again.',
          );
        }

        const completedCall = data as LiveCallReport;
        voicePlayer.clearCache();
        setLiveCallReport(completedCall);
        updatePdfForCallReport(completedCall);
        setCallError(null);
        setStage('live-report');
        window.scrollTo({ top: 0, behavior: 'smooth' });

        if (completedCall.spokenFeedbackScript) {
          void voicePlayer.playTrack(
            'feedback',
            completedCall.spokenFeedbackScript,
            'feedback',
            true,
          );
        }
      } catch (err) {
        setCallError(
          err instanceof Error
            ? err.message
            : 'An unexpected error occurred while evaluating your call.',
        );
        setStage('live-setup');
      }
    },
    [updatePdfForCallReport, voicePlayer],
  );

  // ---------- Option 3: AI Interview Room handlers ----------
  const handleStartInterview = useCallback(
    async (submitted: InterviewConfig) => {
      setInterviewError(null);
      setInterviewConfig(submitted);
      interviewConfigRef.current = submitted;
      voicePlayer.stop();
      voicePlayer.unlockAudio();

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setInterviewError(
          'Your browser does not support microphone access here. Please open SunoMitra in a modern browser over HTTPS.',
        );
        return;
      }

      setIsStartingInterview(true);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        setInterviewStream(stream);
        setStage('interview-room');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        setInterviewError(describeMicError(err));
      } finally {
        setIsStartingInterview(false);
      }
    },
    [voicePlayer],
  );

  const handleCancelInterview = useCallback((errorMessage?: string) => {
    setInterviewStream(null);
    if (errorMessage) {
      setInterviewError(errorMessage);
    }
    setStage('interview-setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleEndInterview = useCallback(
    async (transcript: InterviewTurn[], durationSeconds: number) => {
      setInterviewStream(null);
      setInterviewDurationSeconds(durationSeconds);
      voicePlayer.unlockAudio();
      setStage('interview-analyzing');
      window.scrollTo({ top: 0, behavior: 'smooth' });

      const active = interviewConfigRef.current;
      const effectiveRole = getEffectiveJobRole(active);

      try {
        const response = await fetch('/api/interview/evaluate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jobRole: effectiveRole,
            experienceLevel: active.experienceLevel,
            interviewType: active.interviewType,
            difficulty: active.difficulty,
            language: active.language,
            durationSeconds,
            resumeSummary: active.resumeSummary,
            transcript,
          }),
        });

        const data = (await response.json().catch(() => ({}))) as Partial<InterviewReport> & {
          error?: string;
        };

        if (!response.ok || !data.id || !data.scores) {
          throw new Error(
            data.error || 'IQRA could not evaluate your interview right now. Please try again.',
          );
        }

        const completed = data as InterviewReport;
        voicePlayer.clearCache();
        setInterviewReport(completed);
        updatePdfForInterviewReport(completed);
        setInterviewError(null);
        setStage('interview-report');
        window.scrollTo({ top: 0, behavior: 'smooth' });

        if (completed.spokenFeedbackScript) {
          void voicePlayer.playTrack(
            'feedback',
            completed.spokenFeedbackScript,
            'interview',
            true,
          );
        }
      } catch (err) {
        setInterviewError(
          err instanceof Error
            ? err.message
            : 'An unexpected error occurred while evaluating your interview.',
        );
        setStage('interview-setup');
      }
    },
    [updatePdfForInterviewReport, voicePlayer],
  );

  // ---------- Navigation handlers ----------
  const handleSelectPresentation = useCallback(() => {
    voicePlayer.stop();
    teardownCaptureResources();
    setBannerError(null);
    setStage('setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => topicInputRef.current?.focus(), 140);
  }, [teardownCaptureResources, voicePlayer]);

  const handleSelectLiveCall = useCallback(() => {
    voicePlayer.stop();
    teardownCaptureResources();
    setCallError(null);
    setStage('live-setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(() => callTopicInputRef.current?.focus(), 140);
  }, [teardownCaptureResources, voicePlayer]);

  const handleSelectInterview = useCallback(() => {
    voicePlayer.stop();
    teardownCaptureResources();
    setInterviewError(null);
    setStage('interview-setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [teardownCaptureResources, voicePlayer]);

  const handleNewSession = useCallback(() => {
    voicePlayer.stop();
    teardownCaptureResources();
    setBannerError(null);
    setCallError(null);
    setInterviewError(null);
    setConfig((prev) => ({ ...prev, topic: '' }));
    setStage('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [teardownCaptureResources, voicePlayer]);

  const handlePracticeSameTopic = useCallback(() => {
    voicePlayer.stop();
    teardownCaptureResources();
    setBannerError(null);
    if (report) {
      const validDuration = [1, 3, 5, 10, 15].includes(report.targetDurationMinutes)
        ? (report.targetDurationMinutes as SessionConfig['durationMinutes'])
        : 3;
      setConfig({
        topic: report.topic,
        durationMinutes: validDuration,
        level: report.level,
      });
    }
    setStage('setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [report, teardownCaptureResources, voicePlayer]);

  const handleGoHome = useCallback(() => {
    if (
      stage === 'analyzing' ||
      stage === 'countdown' ||
      stage === 'live-analyzing' ||
      stage === 'interview-analyzing'
    ) {
      return;
    }
    if (stage === 'presenting' || stage === 'live-call' || stage === 'interview-room') return;
    voicePlayer.stop();
    setStage('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [stage, voicePlayer]);

  return (
    <div className="relative min-h-screen bg-[#050816] text-slate-100">
      <ElectronicBackground />
      <div className="relative z-10">
        <Header
          stage={stage}
          onGoHome={handleGoHome}
          onSelectPresentation={handleSelectPresentation}
          onSelectLiveCall={handleSelectLiveCall}
          onSelectInterview={handleSelectInterview}
          onStopPresentation={() => void handleStopAndEvaluate()}
          onNewSession={stage === 'countdown' ? handleCancelActiveSession : handleNewSession}
          pdfUrl={pdfAsset?.url ?? null}
        />

        <main>
          {stage === 'home' && (
            <HomeHub
              onSelectPresentation={handleSelectPresentation}
              onSelectLiveCall={handleSelectLiveCall}
              onSelectInterview={handleSelectInterview}
            />
          )}

          {(stage === 'setup' || stage === 'countdown') && (
            <SetupView
              config={config}
              onChangeConfig={setConfig}
              onSubmitStart={(cfg) => void handleSubmitStart(cfg)}
              onBack={handleGoHome}
              isRequestingMic={isRequestingMic}
              bannerError={bannerError}
              onDismissError={() => setBannerError(null)}
              topicInputRef={topicInputRef}
            />
          )}

          {stage === 'countdown' && (
            <CountdownModal
              config={config}
              getMicLevel={getMicLevel}
              onComplete={startRecordingNow}
              onCancel={handleCancelActiveSession}
              secondsTotal={10}
            />
          )}

          {stage === 'presenting' && (
            <PresentationStage
              config={config}
              elapsedSeconds={elapsedSeconds}
              analyser={analyser}
              getMicLevel={getMicLevel}
              hasSpoken={hasSpoken}
              silentSeconds={silentSeconds}
              liveFinalTranscript={liveFinalTranscript}
              liveInterimTranscript={liveInterimTranscript}
              liveCaptionNote={liveCaptionNote}
              onStop={() => void handleStopAndEvaluate()}
              onCancel={handleCancelActiveSession}
            />
          )}

          {stage === 'analyzing' && (
            <AnalyzingView
              topic={config.topic}
              levelLabel={LEVEL_META[config.level].label}
              recordedSeconds={recordedSeconds}
              mode="presentation"
            />
          )}

          {stage === 'report' && report && (
            <ReportView
              report={report}
              pdfAsset={pdfAsset}
              voiceState={voicePlayer.state}
              getOutputLevel={voicePlayer.getOutputLevel}
              onToggleTrack={voicePlayer.toggleTrack}
              onPlayTrack={voicePlayer.playTrack}
              onPauseVoice={voicePlayer.pause}
              onSetPlaybackRate={voicePlayer.setPlaybackRate}
              onNewSession={handleNewSession}
              onPracticeSameTopic={handlePracticeSameTopic}
              onRefinedGenerated={handleRefinedGenerated}
            />
          )}

          {stage === 'live-setup' && (
            <LiveCallSetup
              config={callConfig}
              onChangeConfig={setCallConfig}
              onStartCall={(cfg) => void handleStartLiveCall(cfg)}
              onBack={handleGoHome}
              isConnecting={isConnectingCall}
              bannerError={callError}
              onDismissError={() => setCallError(null)}
              topicInputRef={callTopicInputRef}
            />
          )}

          {stage === 'live-call' && callStream && (
            <LiveCallStage
              config={callConfig}
              initialStream={callStream}
              onEndCall={(conv, dur) => void handleEndLiveCall(conv, dur)}
              onCancel={handleCancelLiveCall}
            />
          )}

          {stage === 'live-analyzing' && (
            <AnalyzingView
              topic={callConfig.topic}
              levelLabel={LEVEL_META[callConfig.level].label}
              recordedSeconds={callDurationSeconds}
              mode="call"
            />
          )}

          {stage === 'live-report' && liveCallReport && (
            <LiveCallReportView
              report={liveCallReport}
              pdfAsset={pdfAsset}
              voiceState={voicePlayer.state}
              getOutputLevel={voicePlayer.getOutputLevel}
              onToggleTrack={voicePlayer.toggleTrack}
              onCallAgain={handleSelectLiveCall}
              onGoHome={handleGoHome}
            />
          )}

          {stage === 'interview-setup' && (
            <InterviewSetup
              config={interviewConfig}
              onChangeConfig={setInterviewConfig}
              onStartInterview={(cfg) => void handleStartInterview(cfg)}
              onBack={handleGoHome}
              isStarting={isStartingInterview}
              bannerError={interviewError}
              onDismissError={() => setInterviewError(null)}
            />
          )}

          {stage === 'interview-room' && interviewStream && (
            <InterviewRoom
              config={interviewConfig}
              initialStream={interviewStream}
              onEndInterview={(transcript, dur) => void handleEndInterview(transcript, dur)}
              onCancel={handleCancelInterview}
            />
          )}

          {stage === 'interview-analyzing' && (
            <AnalyzingView
              topic={getEffectiveJobRole(interviewConfig)}
              levelLabel={`${interviewConfig.interviewType} · ${LEVEL_META[interviewConfig.difficulty].shortLabel}`}
              recordedSeconds={interviewDurationSeconds}
              mode="interview"
            />
          )}

          {stage === 'interview-report' && interviewReport && (
            <InterviewReportView
              report={interviewReport}
              pdfAsset={pdfAsset}
              voiceState={voicePlayer.state}
              getOutputLevel={voicePlayer.getOutputLevel}
              onToggleTrack={voicePlayer.toggleTrack}
              onNewInterview={handleSelectInterview}
              onGoHome={handleGoHome}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
