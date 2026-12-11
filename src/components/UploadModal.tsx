import {
  ArrowLeft,
  Camera,
  CloudUpload,
  Film,
  ImagePlus,
  Link2,
  Save,
  Settings2,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import {
  buildCloudinaryPosterUrl,
  extractVideoDurationFromFile,
  getDefaultCloudinaryConfig,
  isValidCloudinaryUrl,
  uploadMediaToCloudinary,
} from '../lib/cloudinary';
import { formatBytes, formatDuration } from '../lib/format';
import { publishVideoToFirestore, updateCloudinarySettings } from '../services/hartlineService';
import {
  Channel,
  isShortVideo,
  UserPrivate,
  VALIDATION_LIMITS,
  VIDEO_CATEGORIES,
  VideoCategory,
  VideoItem,
  VideoVisibility,
} from '../types/hartline';

export interface UploadDraft {
  mode: 'file' | 'url';
  title: string;
  description: string;
  category: VideoCategory;
  visibility: VideoVisibility;
  manualVideoUrl: string;
  manualThumbUrl: string;
  durationSec: number;
  savedAt: number;
}

const DRAFT_STORAGE_PREFIX = 'hartline_upload_draft_v1_';

export function loadUploadDraft(uid: string): UploadDraft | null {
  try {
    const raw = localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UploadDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      mode: parsed.mode === 'url' ? 'url' : 'file',
      title: typeof parsed.title === 'string' ? parsed.title : '',
      description: typeof parsed.description === 'string' ? parsed.description : '',
      category:
        typeof parsed.category === 'string' &&
        (UPLOAD_CATEGORIES as readonly string[]).includes(parsed.category)
          ? (parsed.category as VideoCategory)
          : 'Film & Cinema',
      visibility: parsed.visibility === 'unlisted' ? 'unlisted' : 'public',
      manualVideoUrl: typeof parsed.manualVideoUrl === 'string' ? parsed.manualVideoUrl : '',
      manualThumbUrl: typeof parsed.manualThumbUrl === 'string' ? parsed.manualThumbUrl : '',
      durationSec:
        typeof parsed.durationSec === 'number' && Number.isFinite(parsed.durationSec)
          ? Math.max(0, Math.floor(parsed.durationSec))
          : 0,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveUploadDraft(uid: string, draft: UploadDraft): void {
  try {
    localStorage.setItem(`${DRAFT_STORAGE_PREFIX}${uid}`, JSON.stringify(draft));
  } catch {
    // ignore localStorage quota errors
  }
}

export function clearUploadDraft(uid: string): void {
  try {
    localStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${uid}`);
  } catch {
    // ignore storage errors
  }
}

export function hasUploadDraft(uid: string): boolean {
  return loadUploadDraft(uid) !== null;
}

interface UploadModalProps {
  channel: Channel;
  userPrivate: UserPrivate;
  initialFile?: File | null;
  initialDurationSec?: number;
  initialSource?: 'camera' | 'gallery' | 'url';
  initialMode?: 'file' | 'url';
  initialDraft?: UploadDraft | null;
  onBackToCamera?: () => void;
  onClose: () => void;
  onPublished: (video: VideoItem) => void;
  onConfigSaved: (cloudName: string, uploadPreset: string) => void;
}

const UPLOAD_CATEGORIES = VIDEO_CATEGORIES.filter((c) => c !== 'All') as VideoCategory[];

function deriveTitleFromFileName(name: string): string {
  return name
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, VALIDATION_LIMITS.MAX_TITLE_LENGTH);
}

function derivePosterFromCloudinaryVideoUrl(videoUrl: string): string {
  try {
    const parsed = new URL(videoUrl.trim());
    if (parsed.pathname.includes('/video/upload/')) {
      const jpgPath = parsed.pathname.replace(/\.(mp4|webm|mov|mkv|avi)$/i, '.jpg');
      return `${parsed.origin}${jpgPath}`;
    }
  } catch {
    // ignore
  }
  return '';
}

function probeVideoDurationFromUrl(url: string): Promise<number> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.crossOrigin = 'anonymous';
    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
      video.remove();
    };
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) ? Math.floor(video.duration) : 0;
      cleanup();
      resolve(Math.max(0, dur));
    };
    video.onerror = () => {
      cleanup();
      resolve(0);
    };
    video.src = url;
  });
}

export function UploadModal({
  channel,
  userPrivate,
  initialFile = null,
  initialDurationSec = 0,
  initialSource,
  initialMode,
  initialDraft = null,
  onBackToCamera,
  onClose,
  onPublished,
  onConfigSaved,
}: UploadModalProps) {
  const defaults = getDefaultCloudinaryConfig();
  const [cloudName, setCloudName] = useState(defaults.cloudName);
  const [uploadPreset, setUploadPreset] = useState(defaults.uploadPreset);
  const [showConfig, setShowConfig] = useState(false);

  const [mode, setMode] = useState<'file' | 'url'>(
    initialDraft?.mode || initialMode || 'file'
  );
  const [videoFile, setVideoFile] = useState<File | null>(initialFile);
  const [captureSource, setCaptureSource] = useState<'camera' | 'gallery' | 'url' | undefined>(
    initialSource
  );
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [manualVideoUrl, setManualVideoUrl] = useState(initialDraft?.manualVideoUrl || '');
  const [manualThumbUrl, setManualThumbUrl] = useState(initialDraft?.manualThumbUrl || '');
  const [durationSec, setDurationSec] = useState<number>(() => {
    if (initialDurationSec > 0) return Math.floor(initialDurationSec);
    if (initialDraft?.durationSec && initialDraft.durationSec > 0) {
      return Math.floor(initialDraft.durationSec);
    }
    return 0;
  });

  const [title, setTitle] = useState(() => {
    if (initialDraft?.title) return initialDraft.title;
    if (initialFile && initialSource === 'gallery') {
      return deriveTitleFromFileName(initialFile.name);
    }
    return '';
  });
  const [description, setDescription] = useState(initialDraft?.description || '');
  const [category, setCategory] = useState<VideoCategory>(
    initialDraft?.category || 'Film & Cinema'
  );
  const [visibility, setVisibility] = useState<VideoVisibility>(
    initialDraft?.visibility || 'public'
  );

  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [transferStats, setTransferStats] = useState('');
  const [draftSavedNotice, setDraftSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    if (!videoFile) {
      setPreviewUrl('');
      return;
    }
    const objUrl = URL.createObjectURL(videoFile);
    setPreviewUrl(objUrl);
    return () => {
      URL.revokeObjectURL(objUrl);
    };
  }, [videoFile]);

  const handleVideoFileSelect = async (file: File | null) => {
    setError(null);
    setVideoFile(file);
    setCaptureSource('gallery');
    if (!file) {
      setDurationSec(0);
      return;
    }
    if (!title.trim()) {
      setTitle(deriveTitleFromFileName(file.name));
    }
    const extractedDuration = await extractVideoDurationFromFile(file);
    setDurationSec(extractedDuration > 0 ? extractedDuration : 0);
    if (extractedDuration <= 0) {
      setError('Unable to detect video duration from this file. Choose a valid MP4, WebM, or MOV.');
    }
  };

  const handleSaveDraft = () => {
    saveUploadDraft(channel.id, {
      mode,
      title: title.trim(),
      description: description.trim(),
      category,
      visibility,
      manualVideoUrl: manualVideoUrl.trim(),
      manualThumbUrl: manualThumbUrl.trim(),
      durationSec,
      savedAt: Date.now(),
    });
    setDraftSavedNotice(true);
    window.setTimeout(() => setDraftSavedNotice(false), 2500);
  };

  const handleSaveCloudinaryConfig = async () => {
    setError(null);
    if (!cloudName.trim() || !uploadPreset.trim()) {
      setError('Enter both your Cloudinary Cloud Name and Unsigned Upload Preset.');
      return;
    }
    setSavingConfig(true);
    try {
      await updateCloudinarySettings(userPrivate.uid, cloudName.trim(), uploadPreset.trim());
      onConfigSaved(cloudName.trim(), uploadPreset.trim());
      setShowConfig(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save Cloudinary settings.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Please enter a video title.');
      return;
    }

    setUploading(true);
    try {
      let finalVideoUrl = '';
      let finalThumbUrl = '';
      let finalPublicId = '';
      let finalDuration = durationSec > 0 ? Math.floor(durationSec) : 0;
      let clientDurationSec = finalDuration;
      let cloudinaryDurationSec = 0;

      if (mode === 'file') {
        if (!videoFile) {
          throw new Error('Select or record a video file (.mp4, .webm, or .mov) to upload.');
        }

        if (clientDurationSec <= 0) {
          clientDurationSec = await extractVideoDurationFromFile(videoFile);
          if (clientDurationSec > 0) {
            finalDuration = clientDurationSec;
            setDurationSec(clientDurationSec);
          }
        }

        const activeCloudName = cloudName.trim() || defaults.cloudName;
        const activeUploadPreset = uploadPreset.trim() || defaults.uploadPreset;

        if (!activeCloudName || !activeUploadPreset) {
          setShowConfig(true);
          throw new Error(
            'Configure your Cloudinary Cloud Name and Unsigned Upload Preset before uploading files.'
          );
        }

        if (
          activeCloudName !== (userPrivate.cloudinaryCloudName || '') ||
          activeUploadPreset !== (userPrivate.cloudinaryUploadPreset || '')
        ) {
          try {
            await updateCloudinarySettings(userPrivate.uid, activeCloudName, activeUploadPreset);
            onConfigSaved(activeCloudName, activeUploadPreset);
          } catch {
            // Non-fatal: proceed with active verified unsigned Cloudinary config
          }
        }

        setUploadStage('Uploading video to Cloudinary...');
        const videoRes = await uploadMediaToCloudinary(
          videoFile,
          { cloudName: activeCloudName, uploadPreset: activeUploadPreset },
          (pct, loaded, total) => {
            setUploadProgress(pct);
            setTransferStats(`${formatBytes(loaded)} / ${formatBytes(total)}`);
          }
        );

        finalVideoUrl = videoRes.secureUrl;
        finalPublicId = videoRes.publicId;
        cloudinaryDurationSec = videoRes.durationSec > 0 ? Math.floor(videoRes.durationSec) : 0;
        if (cloudinaryDurationSec > 0) {
          finalDuration = cloudinaryDurationSec;
        }

        if (finalDuration <= 0) {
          throw new Error(
            'Unable to verify actual video duration from media metadata. Please select a valid video.'
          );
        }

        if (thumbFile) {
          setUploadStage('Uploading custom thumbnail to Cloudinary...');
          setUploadProgress(0);
          const thumbRes = await uploadMediaToCloudinary(
            thumbFile,
            { cloudName: activeCloudName, uploadPreset: activeUploadPreset },
            (pct, loaded, total) => {
              setUploadProgress(pct);
              setTransferStats(`${formatBytes(loaded)} / ${formatBytes(total)}`);
            }
          );
          finalThumbUrl = thumbRes.secureUrl;
        } else {
          finalThumbUrl = buildCloudinaryPosterUrl(activeCloudName, videoRes.publicId);
        }
      } else {
        if (!isValidCloudinaryUrl(manualVideoUrl)) {
          throw new Error(
            'Enter a valid Cloudinary video URL (e.g. https://res.cloudinary.com/...).'
          );
        }
        finalVideoUrl = manualVideoUrl.trim();
        if (finalDuration <= 0) {
          const probed = await probeVideoDurationFromUrl(finalVideoUrl);
          if (probed > 0) {
            finalDuration = probed;
            clientDurationSec = probed;
            setDurationSec(probed);
          }
        }
        if (finalDuration <= 0) {
          throw new Error(
            'Unable to detect video duration from URL. Enter the actual duration in seconds.'
          );
        }
        clientDurationSec = finalDuration;
        const derivedThumb = derivePosterFromCloudinaryVideoUrl(finalVideoUrl);
        finalThumbUrl = manualThumbUrl.trim() || derivedThumb;
        if (!finalThumbUrl) {
          throw new Error('Provide a Cloudinary thumbnail URL for this video.');
        }
        finalPublicId = finalVideoUrl.split('/').slice(-1)[0] || 'cloudinary_url';
      }

      // Reuse canonical classification logic to preserve detected type into backend validation
      const expectedIsShort = isShortVideo({ durationSec: finalDuration });

      setUploadStage('Validating duration & publishing to Firebase Firestore...');
      const created = await publishVideoToFirestore(channel, {
        title: cleanTitle,
        description: description.trim(),
        videoUrl: finalVideoUrl,
        thumbnailUrl: finalThumbUrl,
        cloudinaryPublicId: finalPublicId,
        storageProvider: 'cloudinary',
        durationSec: finalDuration,
        clientDurationSec: clientDurationSec > 0 ? clientDurationSec : finalDuration,
        cloudinaryDurationSec: cloudinaryDurationSec > 0 ? cloudinaryDurationSec : undefined,
        expectedIsShort,
        category,
        visibility,
      });

      clearUploadDraft(channel.id);
      onPublished(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      setUploadStage('');
    }
  };

  const detectedIsShort = durationSec > 0 ? isShortVideo({ durationSec }) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/70 backdrop-blur-xs">
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#13151B] border-t sm:border border-neutral-200 dark:border-white/[0.1] shadow-2xl">
        <div className="sm:hidden w-10 h-1.5 bg-neutral-300 dark:bg-neutral-700 rounded-full mx-auto mt-3" />

        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 sm:px-6 py-4 bg-white dark:bg-[#13151B] border-b border-neutral-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            {onBackToCamera && (
              <button
                type="button"
                disabled={uploading}
                onClick={onBackToCamera}
                aria-label="Back to camera"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-neutral-900 dark:text-white truncate">
                {captureSource === 'camera'
                  ? 'Edit Recording'
                  : captureSource === 'gallery'
                  ? 'Edit Video'
                  : 'Upload Video'}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                Media on Cloudinary · Metadata on Firebase Firestore
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowConfig((prev) => !prev)}
              className="h-9 px-3 rounded-lg text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] inline-flex items-center gap-1.5"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cloudinary Setup</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close upload modal"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5">
          {showConfig && (
            <div className="rounded-xl bg-neutral-50 dark:bg-[#1A1D25] border border-neutral-200 dark:border-white/[0.08] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                  Cloudinary Storage Configuration
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setCloudName(defaults.cloudName);
                    setUploadPreset(defaults.uploadPreset);
                  }}
                  className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
                >
                  Use Verified Defaults
                </button>
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Configured for unsigned browser uploads via{' '}
                <code className="font-mono break-all">
                  POST https://api.cloudinary.com/v1_1/{cloudName.trim() || 'cthyyvj7'}/auto/upload
                </code>{' '}
                using unsigned preset{' '}
                <strong className="font-mono">{uploadPreset.trim() || 'hearthline_upload'}</strong>.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Cloud Name
                  </label>
                  <input
                    type="text"
                    name="cloudinary_cloud_name"
                    autoComplete="off"
                    spellCheck={false}
                    value={cloudName}
                    onChange={(e) => setCloudName(e.target.value)}
                    placeholder="cthyyvj7"
                    className="w-full h-10 px-3 rounded-lg bg-white dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm font-mono text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Unsigned Upload Preset
                  </label>
                  <input
                    type="text"
                    name="cloudinary_upload_preset"
                    autoComplete="off"
                    spellCheck={false}
                    value={uploadPreset}
                    onChange={(e) => setUploadPreset(e.target.value)}
                    placeholder="hearthline_upload"
                    className="w-full h-10 px-3 rounded-lg bg-white dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm font-mono text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveCloudinaryConfig}
                  disabled={savingConfig}
                  className="h-9 px-3.5 rounded-lg bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {savingConfig ? 'Saving...' : 'Save to Account'}
                </button>
              </div>
            </div>
          )}

          {/* Read-only Automatic Classification Informational Banner */}
          <div
            data-testid="detected-video-type-banner"
            className="rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-neutral-50 dark:bg-[#1A1D25] px-4 py-3 flex items-center justify-between gap-3"
          >
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-semibold text-neutral-900 dark:text-white">
                {detectedIsShort === true
                  ? 'Detected Format: Shorts'
                  : detectedIsShort === false
                  ? 'Detected Format: Long Video'
                  : 'Automatic Format Detection'}
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                {durationSec > 0
                  ? detectedIsShort
                    ? `Duration ${formatDuration(durationSec)} (≤ 2:00) · Publishes to Shorts pipeline`
                    : `Duration ${formatDuration(durationSec)} (> 2:00) · Publishes to Long Video pipeline`
                  : 'Videos ≤ 2:00 publish to Shorts; videos > 2:00 publish to Long Video.'}
              </p>
            </div>
            {durationSec > 0 && (
              <span
                className={`shrink-0 px-2.5 py-1 rounded-md text-xs font-semibold ${
                  detectedIsShort
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-neutral-200 dark:bg-white/[0.1] text-neutral-800 dark:text-neutral-200'
                }`}
              >
                {detectedIsShort ? 'Shorts' : 'Long Video'}
              </span>
            )}
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 p-1 rounded-lg bg-neutral-100 dark:bg-white/[0.06] border border-neutral-200 dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => setMode('file')}
              className={`h-9 px-3 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                mode === 'file'
                  ? 'bg-white dark:bg-[#1E222B] text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>Video File</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('url')}
              className={`h-9 px-3 rounded-md text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                mode === 'url'
                  ? 'bg-white dark:bg-[#1E222B] text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Cloudinary URL</span>
            </button>
          </div>

          {mode === 'file' ? (
            <div className="space-y-3.5">
              {previewUrl && (
                <div className="rounded-xl overflow-hidden bg-black border border-neutral-200 dark:border-white/[0.1]">
                  <video
                    key={previewUrl}
                    src={previewUrl}
                    controls
                    playsInline
                    className="w-full max-h-64 object-contain mx-auto"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="flex flex-col items-center justify-center border border-dashed border-neutral-300 dark:border-white/[0.16] hover:border-rose-500 rounded-xl p-5 cursor-pointer text-center transition-colors bg-neutral-50/70 dark:bg-white/[0.02]">
                  {captureSource === 'camera' ? (
                    <Camera className="w-7 h-7 text-rose-500 mb-2" />
                  ) : (
                    <Film className="w-7 h-7 text-rose-500 mb-2" />
                  )}
                  <span className="text-sm font-semibold text-neutral-900 dark:text-white truncate max-w-full">
                    {videoFile ? videoFile.name : 'Select Video File'}
                  </span>
                  <span className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    {videoFile
                      ? `${formatBytes(videoFile.size)}${
                          durationSec > 0 ? ` · ${formatDuration(durationSec)}` : ''
                        } · Tap to replace`
                      : 'MP4, WebM, MOV'}
                  </span>
                  <input
                    type="file"
                    accept="video/*"
                    className="sr-only"
                    onChange={(e) => void handleVideoFileSelect(e.target.files?.[0] || null)}
                  />
                </label>

                <label className="flex flex-col items-center justify-center border border-dashed border-neutral-300 dark:border-white/[0.16] hover:border-rose-500 rounded-xl p-5 cursor-pointer text-center transition-colors bg-neutral-50/70 dark:bg-white/[0.02]">
                  <ImagePlus className="w-7 h-7 text-neutral-500 dark:text-neutral-400 mb-2" />
                  <span className="text-sm font-semibold text-neutral-900 dark:text-white truncate max-w-full">
                    {thumbFile ? thumbFile.name : 'Custom Thumbnail (Optional)'}
                  </span>
                  <span className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    {thumbFile ? formatBytes(thumbFile.size) : 'Auto-generated from video if omitted'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => setThumbFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  Cloudinary Video URL *
                </label>
                <input
                  type="url"
                  value={manualVideoUrl}
                  onChange={(e) => {
                    const nextUrl = e.target.value;
                    setManualVideoUrl(nextUrl);
                    if (isValidCloudinaryUrl(nextUrl)) {
                      void probeVideoDurationFromUrl(nextUrl.trim()).then((detected) => {
                        if (detected > 0) setDurationSec(detected);
                      });
                    }
                  }}
                  placeholder="https://res.cloudinary.com/cthyyvj7/video/upload/..."
                  className="w-full h-10 px-3 rounded-lg bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Thumbnail URL (Optional for .mp4/.webm/.mov)
                  </label>
                  <input
                    type="url"
                    value={manualThumbUrl}
                    onChange={(e) => setManualThumbUrl(e.target.value)}
                    placeholder="https://res.cloudinary.com/.../thumb.jpg"
                    className="w-full h-10 px-3 rounded-lg bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Duration (Seconds)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={86400}
                    value={durationSec}
                    onChange={(e) => setDurationSec(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                    className="w-full h-10 px-3 rounded-lg bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm font-mono tabular-nums text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Metadata Fields */}
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Title *
                </label>
                <span className="text-[11px] font-mono tabular-nums text-neutral-500">
                  {title.length}/{VALIDATION_LIMITS.MAX_TITLE_LENGTH}
                </span>
              </div>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.MAX_TITLE_LENGTH}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  captureSource === 'camera'
                    ? 'Give your recording a clear title'
                    : 'Give your video a clear, descriptive title'
                }
                className="w-full h-10 px-3 rounded-lg bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as VideoCategory)}
                  className="w-full h-10 px-3 rounded-lg bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500"
                >
                  {UPLOAD_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  Visibility
                </label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as VideoVisibility)}
                  className="w-full h-10 px-3 rounded-lg bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500"
                >
                  <option value="public">Public (Visible on Home)</option>
                  <option value="unlisted">Unlisted</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Description
                </label>
                <span className="text-[11px] font-mono tabular-nums text-neutral-500">
                  {description.length}/{VALIDATION_LIMITS.MAX_DESCRIPTION_LENGTH}
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={VALIDATION_LIMITS.MAX_DESCRIPTION_LENGTH}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe your video..."
                className="w-full p-3 rounded-lg bg-neutral-50 dark:bg-[#111318] border border-neutral-300 dark:border-white/[0.12] text-sm text-neutral-900 dark:text-white focus:outline-none focus:border-rose-500 resize-y"
              />
            </div>
          </div>

          {uploading && (
            <div className="rounded-xl bg-neutral-100 dark:bg-[#1A1D25] p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-neutral-800 dark:text-neutral-200">
                <span>{uploadStage}</span>
                <span className="font-mono tabular-nums">
                  {uploadProgress}% {transferStats ? `· ${transferStats}` : ''}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-neutral-200 dark:bg-white/[0.1] overflow-hidden">
                <div
                  className="h-full bg-rose-600 transition-all duration-150"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {draftSavedNotice && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              Draft saved locally. You can resume it anytime from the Create camera screen.
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 whitespace-pre-wrap break-words">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-200 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={uploading}
              className="h-10 px-3.5 rounded-lg border border-neutral-300 dark:border-white/[0.12] text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-white/[0.08] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Draft</span>
            </button>

            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={onClose}
                disabled={uploading}
                className="h-10 px-4 rounded-lg text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="h-10 px-5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                {uploading ? 'Publishing...' : 'Publish Video'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
