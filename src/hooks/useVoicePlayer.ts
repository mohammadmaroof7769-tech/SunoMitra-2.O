import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioTrackId } from '../types';
import { base64ToBlob, splitTextForTts } from '../utils/audio';

export type TtsMode = 'feedback' | 'raw' | 'polished' | 'refined' | 'chat' | 'interview';

export interface VoicePlayerState {
  activeTrack: AudioTrackId | null;
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
  progress: number;
  chunkIndex: number;
  totalChunks: number;
  playbackRate: number;
  autoplayBlocked: boolean;
  errorMessage: string | null;
}

const INITIAL_STATE: VoicePlayerState = {
  activeTrack: null,
  status: 'idle',
  progress: 0,
  chunkIndex: 0,
  totalChunks: 0,
  playbackRate: 1,
  autoplayBlocked: false,
  errorMessage: null,
};

export function useVoicePlayer() {
  const [state, setState] = useState<VoicePlayerState>(INITIAL_STATE);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceConnectedRef = useRef(false);
  const dataArrayRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  const cacheRef = useRef<Map<string, string>>(new Map());
  const inflightRef = useRef<Map<string, Promise<string>>>(new Map());
  const runIdRef = useRef(0);
  const chunksRef = useRef<string[]>([]);
  const chunkIndexRef = useRef(0);
  const activeTrackRef = useRef<AudioTrackId | null>(null);
  const modeRef = useRef<TtsMode>('feedback');
  const playbackRateRef = useRef(1);
  const isPlayingRef = useRef(false);

  const ensureAudioElement = useCallback((): HTMLAudioElement => {
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  const ensureAnalyser = useCallback(() => {
    const el = ensureAudioElement();
    if (sourceConnectedRef.current) {
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      const source = ctx.createMediaElementSource(el);
      source.connect(analyser);
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      dataArrayRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      sourceConnectedRef.current = true;
    } catch {
      // If browser blocks media element graph, HTMLAudioElement still plays directly.
    }
  }, [ensureAudioElement]);

  const unlockAudio = useCallback(() => {
    ensureAudioElement();
    ensureAnalyser();
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
  }, [ensureAudioElement, ensureAnalyser]);

  const fetchChunkUrl = useCallback(async (text: string, mode: TtsMode): Promise<string> => {
    const key = `${mode}::${text}`;
    const cached = cacheRef.current.get(key);
    if (cached) return cached;

    const existing = inflightRef.current.get(key);
    if (existing) return existing;

    const promise = (async () => {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, mode }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!response.ok || !data.audioBase64) {
        throw new Error(data.error || 'Could not generate mentor voice playback.');
      }
      const blob = base64ToBlob(data.audioBase64, data.mimeType || 'audio/wav');
      const url = URL.createObjectURL(blob);
      cacheRef.current.set(key, url);
      return url;
    })();

    inflightRef.current.set(key, promise);
    try {
      return await promise;
    } finally {
      inflightRef.current.delete(key);
    }
  }, []);

  const stop = useCallback(() => {
    runIdRef.current += 1;
    isPlayingRef.current = false;
    activeTrackRef.current = null;
    chunksRef.current = [];
    chunkIndexRef.current = 0;
    const el = audioRef.current;
    if (el) {
      el.onended = null;
      el.ontimeupdate = null;
      el.onerror = null;
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    setState((prev) => ({
      ...INITIAL_STATE,
      playbackRate: prev.playbackRate,
    }));
  }, []);

  const playChunkAt = useCallback(
    async (index: number, runId: number, trackId: AudioTrackId, mode: TtsMode) => {
      if (runId !== runIdRef.current) return;
      const chunks = chunksRef.current;
      if (index >= chunks.length) {
        isPlayingRef.current = false;
        setState((prev) => ({
          ...prev,
          status: 'idle',
          progress: 0,
          chunkIndex: 0,
          autoplayBlocked: false,
          errorMessage: null,
        }));
        activeTrackRef.current = null;
        return;
      }

      chunkIndexRef.current = index;
      setState((prev) => ({
        ...prev,
        activeTrack: trackId,
        status: 'loading',
        chunkIndex: index,
        totalChunks: chunks.length,
        progress: chunks.length > 0 ? index / chunks.length : 0,
        autoplayBlocked: false,
        errorMessage: null,
      }));

      try {
        const url = await fetchChunkUrl(chunks[index], mode);
        if (runId !== runIdRef.current) return;

        if (index + 1 < chunks.length) {
          fetchChunkUrl(chunks[index + 1], mode).catch(() => {});
        }

        const el = ensureAudioElement();
        ensureAnalyser();
        el.src = url;
        el.playbackRate = playbackRateRef.current;

        el.ontimeupdate = () => {
          if (runId !== runIdRef.current) return;
          const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 1;
          const within = Math.max(0, Math.min(1, el.currentTime / dur));
          const overall = (index + within) / chunks.length;
          setState((prev) => ({ ...prev, progress: overall }));
        };

        el.onended = () => {
          if (runId !== runIdRef.current) return;
          void playChunkAt(index + 1, runId, trackId, mode);
        };

        el.onerror = () => {
          if (runId !== runIdRef.current) return;
          isPlayingRef.current = false;
          setState((prev) => ({
            ...prev,
            status: 'error',
            errorMessage: 'Audio playback was interrupted by the browser.',
          }));
        };

        await el.play();
        if (runId !== runIdRef.current) {
          el.pause();
          return;
        }
        isPlayingRef.current = true;
        setState((prev) => ({
          ...prev,
          activeTrack: trackId,
          status: 'playing',
          chunkIndex: index,
          totalChunks: chunks.length,
          autoplayBlocked: false,
          errorMessage: null,
        }));
      } catch (err) {
        if (runId !== runIdRef.current) return;
        isPlayingRef.current = false;
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError') {
          setState((prev) => ({
            ...prev,
            activeTrack: trackId,
            status: 'paused',
            autoplayBlocked: true,
            errorMessage: null,
          }));
          return;
        }
        setState((prev) => ({
          ...prev,
          activeTrack: trackId,
          status: 'error',
          errorMessage: err instanceof Error ? err.message : 'Unable to generate voice audio.',
        }));
      }
    },
    [ensureAnalyser, ensureAudioElement, fetchChunkUrl],
  );

  const playTrack = useCallback(
    async (trackId: AudioTrackId, text: string, mode: TtsMode, forceRestart = false) => {
      const cleaned = text.trim();
      if (!cleaned) return;

      const el = ensureAudioElement();
      if (!forceRestart && activeTrackRef.current === trackId && el.src && state.status === 'paused') {
        try {
          if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
            await audioCtxRef.current.resume();
          }
          el.playbackRate = playbackRateRef.current;
          await el.play();
          isPlayingRef.current = true;
          setState((prev) => ({
            ...prev,
            status: 'playing',
            autoplayBlocked: false,
            errorMessage: null,
          }));
          return;
        } catch {
          // Fall through and reload cleanly.
        }
      }

      const chunks = splitTextForTts(
        cleaned,
        mode === 'feedback' || mode === 'chat' || mode === 'interview' ? 950 : mode === 'refined' ? 760 : 720,
      );
      if (chunks.length === 0) return;

      runIdRef.current += 1;
      const runId = runIdRef.current;
      isPlayingRef.current = false;
      activeTrackRef.current = trackId;
      modeRef.current = mode;
      chunksRef.current = chunks;
      chunkIndexRef.current = 0;

      if (el) {
        el.onended = null;
        el.ontimeupdate = null;
        el.pause();
      }

      await playChunkAt(0, runId, trackId, mode);
    },
    [ensureAudioElement, playChunkAt, state.status],
  );

  const pause = useCallback(() => {
    const el = audioRef.current;
    if (el && !el.paused) {
      el.pause();
    }
    isPlayingRef.current = false;
    setState((prev) => (prev.status === 'playing' ? { ...prev, status: 'paused' } : prev));
  }, []);

  const toggleTrack = useCallback(
    (trackId: AudioTrackId, text: string, mode: TtsMode) => {
      if (state.activeTrack === trackId && state.status === 'playing') {
        pause();
        return;
      }
      if (state.activeTrack === trackId && state.status === 'loading') {
        stop();
        return;
      }
      void playTrack(trackId, text, mode, false);
    },
    [pause, playTrack, state.activeTrack, state.status, stop],
  );

  const setPlaybackRate = useCallback((rate: number) => {
    playbackRateRef.current = rate;
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
    setState((prev) => ({ ...prev, playbackRate: rate }));
  }, []);

  const clearCache = useCallback(() => {
    stop();
    for (const url of cacheRef.current.values()) {
      URL.revokeObjectURL(url);
    }
    cacheRef.current.clear();
  }, [stop]);

  const getOutputLevel = useCallback((): number => {
    if (!isPlayingRef.current) return 0;
    const analyser = analyserRef.current;
    const data = dataArrayRef.current;
    if (!analyser || !data) {
      return 0.25 + 0.2 * Math.abs(Math.sin(performance.now() * 0.008));
    }
    analyser.getByteTimeDomainData(data);
    let sumSq = 0;
    for (let i = 0; i < data.length; i++) {
      const norm = (data[i] - 128) / 128;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / data.length);
    return Math.min(1, rms * 3.4);
  }, []);

  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      runIdRef.current += 1;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
      for (const url of cache.values()) {
        URL.revokeObjectURL(url);
      }
      cache.clear();
    };
  }, []);

  return {
    state,
    playTrack,
    toggleTrack,
    pause,
    stop,
    setPlaybackRate,
    unlockAudio,
    clearCache,
    getOutputLevel,
    currentMode: modeRef.current,
  };
}
