import {
  Camera,
  FileEdit,
  Images,
  Link2,
  Mic,
  MicOff,
  RefreshCw,
  Square,
  SwitchCamera,
  X,
} from 'lucide-react';
import { ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import { extractVideoDurationFromFile } from '../lib/cloudinary';
import { formatDuration } from '../lib/format';
import { isShortVideo } from '../types/hartline';

export interface CapturedMediaPayload {
  file: File;
  durationSec: number;
  isShort: boolean;
  source: 'camera' | 'gallery';
}

interface CreateCameraModalProps {
  hasDraft?: boolean;
  onClose: () => void;
  onMediaCaptured: (payload: CapturedMediaPayload) => void;
  onOpenUrlUpload: () => void;
  onResumeDraft?: () => void;
}

function pickSupportedRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function CreateCameraModal({
  hasDraft = false,
  onClose,
  onMediaCaptured,
  onOpenUrlUpload,
  onResumeDraft,
}: CreateCameraModalProps) {
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const recordingStartMsRef = useRef<number>(0);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [micMuted, setMicMuted] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<'initializing' | 'ready' | 'unavailable'>(
    'initializing'
  );
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisStatus, setAnalysisStatus] = useState('');
  const [captureError, setCaptureError] = useState<string | null>(null);

  const stopCameraStream = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
  }, []);

  const startCameraStream = useCallback(
    async (mode: 'user' | 'environment') => {
      stopCameraStream();
      setCameraStatus('initializing');
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraStatus('unavailable');
        setCameraError(
          'Camera capture is not supported in this browser. Select a video from Gallery instead.'
        );
        return;
      }

      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode } },
          audio: true,
        });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: mode } },
            audio: false,
          });
        } catch (err) {
          setCameraStatus('unavailable');
          setCameraError(
            err instanceof Error && err.name === 'NotAllowedError'
              ? 'Camera permission was denied. Allow camera access or select a video from Gallery.'
              : 'No active camera detected on this device. Choose a video from Gallery below.'
          );
          return;
        }
      }

      streamRef.current = stream;
      stream.getAudioTracks().forEach((t) => {
        t.enabled = !micMuted;
      });
      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = stream;
        void previewVideoRef.current.play().catch(() => {});
      }
      setCameraStatus('ready');
    },
    [micMuted, stopCameraStream]
  );

  useEffect(() => {
    void startCameraStream(facingMode);
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopCameraStream();
    };
  }, [facingMode]);

  useEffect(() => {
    if (!streamRef.current) return;
    streamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !micMuted;
    });
  }, [micMuted]);

  const handleClose = () => {
    if (recording && recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.onstop = null;
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    stopCameraStream();
    onClose();
  };

  const handleStartRecording = () => {
    if (!streamRef.current || recording || analyzing) return;
    setCaptureError(null);

    if (typeof MediaRecorder === 'undefined') {
      setCaptureError('Video recording is not supported in this browser. Use Gallery instead.');
      return;
    }

    chunksRef.current = [];
    const mimeType = pickSupportedRecorderMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(streamRef.current, { mimeType })
        : new MediaRecorder(streamRef.current);
    } catch {
      recorder = new MediaRecorder(streamRef.current);
    }

    recorderRef.current = recorder;
    recordingStartMsRef.current = Date.now();
    setElapsedSec(0);
    setRecording(true);

    timerIntervalRef.current = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - recordingStartMsRef.current) / 1000));
    }, 250);

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onstop = async () => {
      if (timerIntervalRef.current !== null) {
        window.clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      setRecording(false);
      const measuredElapsedSec = Math.max(
        1,
        Math.floor((Date.now() - recordingStartMsRef.current) / 1000)
      );

      const finalMime = recorder.mimeType || mimeType || 'video/webm';
      const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunksRef.current, { type: finalMime });

      if (blob.size === 0) {
        setCaptureError('Recorded clip was empty. Please try recording again.');
        return;
      }

      const recordedFile = new File([blob], `hartline_recording_${Date.now()}.${ext}`, {
        type: finalMime,
      });

      setAnalyzing(true);
      setAnalysisStatus('Reading recorded video metadata...');
      try {
        const metadataDuration = await extractVideoDurationFromFile(recordedFile);
        const actualDurationSec = metadataDuration > 0 ? metadataDuration : measuredElapsedSec;
        const detectedShort = isShortVideo({ durationSec: actualDurationSec });

        stopCameraStream();
        onMediaCaptured({
          file: recordedFile,
          durationSec: actualDurationSec,
          isShort: detectedShort,
          source: 'camera',
        });
      } catch {
        setCaptureError('Could not read recorded video metadata. Please try again.');
      } finally {
        setAnalyzing(false);
        setAnalysisStatus('');
      }
    };

    recorder.start(250);
  };

  const handleStopRecording = () => {
    if (!recorderRef.current || recorderRef.current.state === 'inactive') return;
    recorderRef.current.stop();
  };

  const handleGalleryChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;

    setCaptureError(null);
    setAnalyzing(true);
    setAnalysisStatus('Detecting video duration...');
    try {
      const actualDurationSec = await extractVideoDurationFromFile(file);
      if (!actualDurationSec || actualDurationSec <= 0) {
        setCaptureError(
          'Unable to detect video duration from this file. Choose a valid MP4, WebM, or MOV video.'
        );
        return;
      }
      const detectedShort = isShortVideo({ durationSec: actualDurationSec });
      stopCameraStream();
      onMediaCaptured({
        file,
        durationSec: actualDurationSec,
        isShort: detectedShort,
        source: 'gallery',
      });
    } catch {
      setCaptureError('Failed to inspect selected video file.');
    } finally {
      setAnalyzing(false);
      setAnalysisStatus('');
    }
  };

  const liveIsShort = isShortVideo({ durationSec: elapsedSec });

  return (
    <div
      role="dialog"
      aria-label="Create video camera"
      className="fixed inset-0 z-50 bg-black text-white flex flex-col select-none"
    >
      {/* Hidden Gallery Input */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="video/*"
        className="sr-only"
        onChange={handleGalleryChange}
      />

      {/* Full-Screen Camera Preview Stage */}
      <div className="relative flex-1 overflow-hidden bg-neutral-950 flex items-center justify-center">
        <video
          ref={previewVideoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${
            facingMode === 'user' ? '-scale-x-100' : ''
          } ${cameraStatus !== 'ready' ? 'hidden' : ''}`}
        />

        {cameraStatus === 'initializing' && (
          <div className="flex flex-col items-center gap-3 text-neutral-300 px-6 text-center">
            <Camera className="w-10 h-10 text-rose-500 animate-pulse" />
            <p className="text-sm font-medium">Starting camera...</p>
          </div>
        )}

        {cameraStatus === 'unavailable' && (
          <div className="max-w-sm mx-auto px-6 py-8 rounded-2xl bg-neutral-900/95 border border-white/[0.1] text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-white/[0.08] flex items-center justify-center mx-auto">
              <Camera className="w-6 h-6 text-rose-500" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-base font-bold text-white">Camera unavailable</h2>
              <p className="text-xs text-neutral-300 leading-relaxed">
                {cameraError || 'Select a video from your Gallery to continue.'}
              </p>
            </div>
            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Images className="w-4 h-4" />
                <span>Choose from Gallery</span>
              </button>
              <button
                type="button"
                onClick={() => void startCameraStream(facingMode)}
                className="h-10 px-4 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry Camera</span>
              </button>
            </div>
          </div>
        )}

        {/* Analyzing Overlay */}
        {analyzing && (
          <div className="absolute inset-0 z-30 bg-black/75 backdrop-blur-xs flex flex-col items-center justify-center gap-3 px-6 text-center">
            <div className="w-9 h-9 rounded-full border-2 border-white/25 border-t-rose-500 animate-spin" />
            <p className="text-sm font-semibold text-white">{analysisStatus || 'Processing video...'}</p>
          </div>
        )}

        {/* Top Bar Scrim */}
        <div className="absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/80 via-black/40 to-transparent px-4 pt-4 pb-10 flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close camera"
            className="min-w-[44px] min-h-[44px] rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-xs flex items-center justify-center text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="text-center pt-1.5 min-w-0">
            {recording ? (
              <div className="inline-flex flex-col items-center gap-0.5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-black/60 backdrop-blur-xs">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                  <span className="font-mono text-sm font-bold tabular-nums text-white">
                    {formatDuration(elapsedSec)}
                  </span>
                </div>
                <span className="text-[11px] font-medium text-white/85">
                  {liveIsShort ? 'Shorts (≤ 2:00)' : 'Long Video (> 2:00)'}
                </span>
              </div>
            ) : (
              <div className="space-y-0.5">
                <p className="font-display text-sm font-bold text-white">Create Video</p>
                <p className="text-[11px] text-white/75">
                  Auto-detects Shorts (≤ 2:00) or Long Video (&gt; 2:00)
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasDraft && onResumeDraft && !recording && (
              <button
                type="button"
                onClick={() => {
                  stopCameraStream();
                  onResumeDraft();
                }}
                aria-label="Resume saved draft"
                className="min-h-[44px] px-3 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-xs text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors"
              >
                <FileEdit className="w-4 h-4 text-rose-400" />
                <span className="hidden sm:inline">Draft</span>
              </button>
            )}

            <button
              type="button"
              disabled={cameraStatus !== 'ready' || recording}
              onClick={() => setMicMuted((prev) => !prev)}
              aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
              className="min-w-[44px] min-h-[44px] rounded-full bg-black/50 hover:bg-black/70 disabled:opacity-40 backdrop-blur-xs flex items-center justify-center text-white transition-colors"
            >
              {micMuted ? <MicOff className="w-5 h-5 text-rose-400" /> : <Mic className="w-5 h-5" />}
            </button>

            <button
              type="button"
              disabled={recording}
              onClick={() => setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'))}
              aria-label="Flip camera"
              className="min-w-[44px] min-h-[44px] rounded-full bg-black/50 hover:bg-black/70 disabled:opacity-40 backdrop-blur-xs flex items-center justify-center text-white transition-colors"
            >
              <SwitchCamera className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Error Banner */}
        {captureError && (
          <div className="absolute bottom-36 inset-x-4 sm:inset-x-auto sm:max-w-md sm:mx-auto z-20 rounded-xl bg-rose-950/90 border border-rose-500/40 px-4 py-3 text-xs font-medium text-rose-100 text-center shadow-xl">
            {captureError}
          </div>
        )}

        {/* Bottom Thumb-Zone Controls */}
        <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-6 pt-12 pb-7 flex items-center justify-between max-w-xl mx-auto">
          {/* Gallery Picker Button */}
          <button
            type="button"
            disabled={recording || analyzing}
            onClick={() => galleryInputRef.current?.click()}
            className="min-w-[64px] min-h-[56px] flex flex-col items-center justify-center gap-1.5 text-white hover:text-rose-300 disabled:opacity-40 transition-colors"
          >
            <span className="w-12 h-12 rounded-xl bg-white/[0.14] hover:bg-white/[0.22] border border-white/[0.2] flex items-center justify-center">
              <Images className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-semibold">Gallery</span>
          </button>

          {/* Primary Record / Stop Trigger */}
          <button
            type="button"
            disabled={cameraStatus !== 'ready' || analyzing}
            onClick={recording ? handleStopRecording : handleStartRecording}
            aria-label={recording ? 'Stop recording' : 'Start recording'}
            className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center disabled:opacity-35 transition-transform active:scale-95"
          >
            {recording ? (
              <span className="w-8 h-8 rounded-lg bg-rose-600 flex items-center justify-center">
                <Square className="w-4 h-4 fill-white text-white" />
              </span>
            ) : (
              <span className="w-15 h-15 rounded-full bg-rose-600 hover:bg-rose-500 transition-colors" />
            )}
          </button>

          {/* Cloudinary URL Shortcut */}
          <button
            type="button"
            disabled={recording || analyzing}
            onClick={() => {
              stopCameraStream();
              onOpenUrlUpload();
            }}
            className="min-w-[64px] min-h-[56px] flex flex-col items-center justify-center gap-1.5 text-white hover:text-rose-300 disabled:opacity-40 transition-colors"
          >
            <span className="w-12 h-12 rounded-xl bg-white/[0.14] hover:bg-white/[0.22] border border-white/[0.2] flex items-center justify-center">
              <Link2 className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-semibold">URL</span>
          </button>
        </div>
      </div>
    </div>
  );
}
