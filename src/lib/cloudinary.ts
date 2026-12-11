export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  durationSec: number;
  resourceType?: string;
  width?: number;
  height?: number;
  format?: string;
}

export interface CloudinaryConfig {
  cloudName: string;
  uploadPreset: string;
}

export const DEFAULT_CLOUDINARY_CLOUD_NAME = 'cthyyvj7';
export const DEFAULT_CLOUDINARY_UPLOAD_PRESET = 'hearthline_upload';

export function getDefaultCloudinaryConfig(): CloudinaryConfig {
  return {
    cloudName: DEFAULT_CLOUDINARY_CLOUD_NAME,
    uploadPreset: DEFAULT_CLOUDINARY_UPLOAD_PRESET,
  };
}

export function buildCloudinaryPosterUrl(cloudName: string, publicId: string): string {
  const rawCloud = cloudName.trim();
  const cleanCloud = encodeURIComponent(
    !rawCloud || rawCloud === 'cthyvvj7' ? DEFAULT_CLOUDINARY_CLOUD_NAME : rawCloud
  );
  const cleanId = publicId.replace(/^\/+/, '');
  return `https://res.cloudinary.com/${cleanCloud}/video/upload/w_1280,h_720,c_fill,q_auto,f_jpg/${cleanId}.jpg`;
}

export function isValidCloudinaryUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      parsed.hostname.includes('cloudinary.com')
    );
  } catch {
    return false;
  }
}

export function extractVideoDurationFromFile(file: File): Promise<number> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;

    let settled = false;
    let timeoutId: number | null = null;

    const finish = (rawSeconds: number) => {
      if (settled) return;
      settled = true;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      video.ontimeupdate = null;
      video.onloadedmetadata = null;
      video.onerror = null;
      URL.revokeObjectURL(objectUrl);
      video.remove();
      const duration = Number.isFinite(rawSeconds) && rawSeconds > 0 ? Math.floor(rawSeconds) : 0;
      resolve(duration);
    };

    timeoutId = window.setTimeout(() => finish(0), 5000);

    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        finish(video.duration);
        return;
      }
      // Browser MediaRecorder WebM blobs can report Infinity duration until seeked
      if (video.duration === Infinity) {
        video.ontimeupdate = () => {
          if (Number.isFinite(video.duration) && video.duration > 0) {
            finish(video.duration);
          } else if (Number.isFinite(video.currentTime) && video.currentTime > 0) {
            finish(video.currentTime);
          } else {
            finish(0);
          }
        };
        video.currentTime = 1e101;
      } else {
        finish(0);
      }
    };

    video.onerror = () => finish(0);
    video.src = objectUrl;
  });
}

export function uploadMediaToCloudinary(
  file: File,
  config: CloudinaryConfig,
  onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void
): Promise<CloudinaryUploadResult> {
  const rawCloudName = (config.cloudName || '').trim();
  const cloudName =
    !rawCloudName || rawCloudName === 'cthyvvj7'
      ? DEFAULT_CLOUDINARY_CLOUD_NAME
      : rawCloudName;
  const uploadPreset = (config.uploadPreset || '').trim() || DEFAULT_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) {
    return Promise.reject(
      new Error('Cloudinary Cloud Name and Unsigned Upload Preset are required before uploading.')
    );
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/auto/upload`;

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', uploadPreset);

    // Unsigned Cloudinary upload: never set manual Content-Type header or send api_key/api_secret.
    xhr.open('POST', endpoint, true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(percent, event.loaded, event.total);
      }
    };

    xhr.onload = () => {
      const rawBody = typeof xhr.responseText === 'string' ? xhr.responseText.trim() : '';

      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const data = JSON.parse(rawBody);
          if (!data?.secure_url || !data?.public_id) {
            reject(
              new Error(
                `Cloudinary returned HTTP ${xhr.status} without media URLs: ${rawBody.slice(0, 400)}`
              )
            );
            return;
          }
          resolve({
            secureUrl: String(data.secure_url),
            publicId: String(data.public_id),
            durationSec: typeof data.duration === 'number' ? Math.floor(data.duration) : 0,
            resourceType: data.resource_type,
            width: data.width,
            height: data.height,
            format: data.format,
          });
        } catch {
          reject(
            new Error(
              `Unexpected response format returned by Cloudinary (HTTP ${xhr.status}): ${rawBody.slice(0, 400)}`
            )
          );
        }
      } else {
        let errorDetails = rawBody ? rawBody.slice(0, 500) : 'Empty response body';
        try {
          const errJson = JSON.parse(rawBody) as { error?: Record<string, unknown> };
          if (errJson?.error) {
            const msg = errJson.error.message ? String(errJson.error.message) : '';
            const extraEntries = Object.entries(errJson.error)
              .filter(([k, v]) => k !== 'message' && v !== undefined && v !== null && String(v) !== '')
              .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`);
            if (msg && extraEntries.length > 0) {
              errorDetails = `${msg} (${extraEntries.join(', ')})`;
            } else if (msg) {
              errorDetails = msg;
            } else {
              errorDetails = JSON.stringify(errJson.error);
            }
          }
        } catch {
          // Keep rawBody slice when response is non-JSON
        }

        const fullMessage = `Cloudinary upload failed (HTTP ${xhr.status}) [endpoint=${endpoint}, preset=${uploadPreset}]: ${errorDetails}`;
        console.error(fullMessage);
        reject(new Error(fullMessage));
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(
          `Network error while uploading media to Cloudinary (${endpoint}). Check your internet connection or CORS settings.`
        )
      );
    };

    xhr.send(formData);
  });
}
