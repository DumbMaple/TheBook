import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Pause, Play, Square, Trash2 } from 'lucide-react';

export interface RecordedAudio {
  blob: Blob;
  mimeType: string;
  durationSec: number;
  url: string;
}

type MicPermissionState = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unavailable';

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

function pickSupportedMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const mime of MIME_CANDIDATES) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function getMicEnableHelp(): string {
  if (typeof navigator === 'undefined') {
    return 'Allow microphone access in your browser site settings, then try again.';
  }
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) {
    return 'Open Settings → Safari → Microphone (or tap aA in the address bar → Website Settings → Microphone) and select Allow.';
  }
  if (/android/.test(ua)) {
    return 'Tap the settings/lock icon next to the URL bar → Permissions → Microphone → Allow, then reload.';
  }
  return 'Click the lock/settings icon on the left side of your browser address bar → set Microphone to Allow, then try again.';
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function VoiceRecorder({
  maxDurationSec = 180,
  actionLabel = 'Use recording',
  busy = false,
  compact = false,
  onConfirm,
  onCancel,
}: {
  maxDurationSec?: number;
  actionLabel?: string;
  busy?: boolean;
  compact?: boolean;
  onConfirm: (audio: RecordedAudio) => void | Promise<void>;
  onCancel?: () => void;
}) {
  const [status, setStatus] = useState<'idle' | 'requesting' | 'recording' | 'paused' | 'preview'>('idle');
  const [permState, setPermState] = useState<MicPermissionState>('unknown');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<RecordedAudio | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const previewUrlRef = useRef<string>('');

  // Silently inspect microphone permission state (never triggers a prompt or shows an error preemptively)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setPermState('unavailable');
      return;
    }

    let statusObj: PermissionStatus | null = null;
    let active = true;

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((res) => {
          if (!active) return;
          statusObj = res;
          setPermState(res.state as MicPermissionState);
          res.onchange = () => {
            if (!active) return;
            setPermState(res.state as MicPermissionState);
            if (res.state === 'granted') setError('');
          };
        })
        .catch(() => {
          // Safari/older browsers throw on microphone query; getUserMedia handles the prompt directly
          if (active) setPermState('prompt');
        });
    } else {
      setPermState('prompt');
    }

    return () => {
      active = false;
      if (statusObj) statusObj.onchange = null;
    };
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopStreamTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const revokePreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = '';
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimer();
      stopStreamTracks();
      revokePreview();
    };
  }, [clearTimer, stopStreamTracks, revokePreview]);

  const stopRecording = useCallback(() => {
    clearTimer();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
  }, [clearTimer]);

  const startRecording = async () => {
    setError('');
    if (typeof window === 'undefined' || !window.isSecureContext) {
      setPermState('unavailable');
      setError('Microphone recording requires HTTPS (or localhost). Open TheBook over a secure connection.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setPermState('unavailable');
      setError('Voice recording is not supported in this browser.');
      return;
    }

    setStatus('requesting');
    try {
      // Directly invoked inside user button click so the browser shows its real permission prompt
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      setPermState('granted');
      streamRef.current = stream;
      chunksRef.current = [];
      elapsedRef.current = 0;
      setElapsedSec(0);
      revokePreview();
      setPreview(null);

      const mimeType = pickSupportedMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        clearTimer();
        stopStreamTracks();
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        if (blob.size === 0) {
          setError('No audio was captured. Please try again.');
          setStatus('idle');
          return;
        }
        const url = URL.createObjectURL(blob);
        previewUrlRef.current = url;
        setPreview({
          blob,
          mimeType: finalMime.split(';')[0].trim() || 'audio/webm',
          durationSec: Math.max(1, elapsedRef.current),
          url,
        });
        setStatus('preview');
      };

      recorder.start(250);
      setStatus('recording');
      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSec(elapsedRef.current);
        if (elapsedRef.current >= maxDurationSec) {
          stopRecording();
        }
      }, 1000);
    } catch (err) {
      stopStreamTracks();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setPermState('denied');
        setError(`Microphone access is blocked. ${getMicEnableHelp()}`);
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setError('No microphone was found on this device. Connect a mic and try again.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setError('Your microphone is currently in use by another app or tab.');
      } else if (name === 'SecurityError') {
        setPermState('denied');
        setError(`Browser policy blocked microphone access. ${getMicEnableHelp()}`);
      } else {
        setError('Could not start the microphone. Please try again.');
      }
      setStatus('idle');
    }
  };

  const togglePause = () => {
    const rec = recorderRef.current;
    if (!rec || typeof rec.pause !== 'function' || typeof rec.resume !== 'function') return;
    if (status === 'recording') {
      rec.pause();
      clearTimer();
      setStatus('paused');
    } else if (status === 'paused') {
      rec.resume();
      setStatus('recording');
      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSec(elapsedRef.current);
        if (elapsedRef.current >= maxDurationSec) {
          stopRecording();
        }
      }, 1000);
    }
  };

  const handleDiscard = () => {
    clearTimer();
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.ondataavailable = null;
      rec.onstop = null;
      rec.stop();
    }
    stopStreamTracks();
    revokePreview();
    chunksRef.current = [];
    setPreview(null);
    setElapsedSec(0);
    elapsedRef.current = 0;
    setError('');
    setStatus('idle');
    onCancel?.();
  };

  const canPause = typeof MediaRecorder !== 'undefined' && 'pause' in MediaRecorder.prototype;

  return (
    <div
      className={`rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-paper-soft)] ${
        compact ? 'p-3 space-y-2.5' : 'p-4 sm:p-5 space-y-4'
      }`}
    >
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-[#c97a70]/50 bg-[#fdf0ee] px-3.5 py-2.5 text-xs leading-relaxed text-[#8f2d23] dark:border-[#e08b7e]/45 dark:bg-[#2a1514]/88 dark:text-[#f4b9b0]"
        >
          {error}
        </p>
      )}

      {!error && permState === 'denied' && status === 'idle' && (
        <p className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          Microphone access is currently blocked in your browser. {getMicEnableHelp()}
        </p>
      )}

      {(status === 'idle' || status === 'requesting') && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-olive-soft)] text-[var(--accent-sage)]">
              <Mic className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-[var(--text-primary)]">
                {status === 'requesting' ? 'Waiting for microphone...' : 'Ready to record'}
              </p>
              <p className="font-mono text-[12px] text-[var(--text-muted)]">
                Up to {formatDuration(maxDurationSec)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onCancel && (
              <button
                type="button"
                onClick={handleDiscard}
                className="min-h-[44px] rounded-xl border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              disabled={status === 'requesting' || permState === 'unavailable'}
              onClick={() => void startRecording()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-olive)] px-4 py-2.5 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90 disabled:opacity-55"
            >
              <Mic className="h-4 w-4" />
              {status === 'requesting' ? 'Requesting...' : 'Start recording'}
            </button>
          </div>
        </div>
      )}

      {(status === 'recording' || status === 'paused') && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className={`h-3 w-3 rounded-full ${
                status === 'recording' ? 'bg-[#c45c52] animate-pulse' : 'bg-[var(--accent-sage)]'
              }`}
              aria-hidden="true"
            />
            <div>
              <p className="font-mono text-[15px] font-medium text-[var(--text-primary)] tabular-nums">
                {formatDuration(elapsedSec)}
              </p>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                {status === 'recording' ? 'Recording...' : 'Paused'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canPause && (
              <button
                type="button"
                onClick={togglePause}
                aria-label={status === 'recording' ? 'Pause recording' : 'Resume recording'}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-paper-solid)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)]"
              >
                {status === 'recording' ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {status === 'recording' ? 'Pause' : 'Resume'}
              </button>
            )}
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-xs font-medium text-white dark:text-[#090909]"
            >
              <Square className="h-3.5 w-3.5" />
              Stop
            </button>
          </div>
        </div>
      )}

      {status === 'preview' && preview && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[12px] text-[var(--accent-sage)] tabular-nums">
              Recorded · {formatDuration(preview.durationSec)}
            </span>
          </div>
          <audio src={preview.url} controls className="w-full h-10" />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleDiscard}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[#c45c52]/12 hover:text-[#c45c52] disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              Discard
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onConfirm(preview)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-olive)] px-4 py-2 text-sm font-medium text-white dark:text-[#090909] hover:opacity-90 disabled:opacity-60"
            >
              {busy ? 'Saving...' : actionLabel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
