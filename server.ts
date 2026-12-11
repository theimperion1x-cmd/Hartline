import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  isShortVideo,
  SHORT_VIDEO_MAX_DURATION_SEC,
  VALIDATION_LIMITS,
  VIDEO_CATEGORIES,
} from './src/types/hartline.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_CATEGORIES = new Set<string>(
  VIDEO_CATEGORIES.filter((c) => c !== 'All')
);

function parseMp4MvhdDurationSec(buffer: Uint8Array): number {
  // Search for 'mvhd' atom header in MP4/MOV initial buffer
  for (let i = 4; i <= buffer.length - 24; i++) {
    if (
      buffer[i] === 0x6d &&
      buffer[i + 1] === 0x76 &&
      buffer[i + 2] === 0x68 &&
      buffer[i + 3] === 0x64
    ) {
      const version = buffer[i + 4];
      const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
      if (version === 0 && i + 24 <= buffer.length) {
        const timescale = view.getUint32(i + 16, false);
        const duration = view.getUint32(i + 20, false);
        if (timescale > 0 && duration > 0) {
          return Math.floor(duration / timescale);
        }
      } else if (version === 1 && i + 36 <= buffer.length) {
        const timescale = view.getUint32(i + 24, false);
        const high = view.getUint32(i + 28, false);
        const low = view.getUint32(i + 32, false);
        const duration = high * 4294967296 + low;
        if (timescale > 0 && duration > 0) {
          return Math.floor(duration / timescale);
        }
      }
    }
  }
  return 0;
}

async function probeRemoteVideoDurationSec(videoUrl: string): Promise<{
  reachable: boolean;
  isHtml: boolean;
  containerDurationSec: number;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(videoUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-65535' },
      signal: controller.signal,
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const isHtml = contentType.includes('text/html');
    if (!res.ok && res.status !== 206) {
      return { reachable: false, isHtml, containerDurationSec: 0 };
    }
    if (isHtml) {
      return { reachable: true, isHtml: true, containerDurationSec: 0 };
    }
    const arrayBuf = await res.arrayBuffer();
    const containerDurationSec = parseMp4MvhdDurationSec(new Uint8Array(arrayBuf));
    return { reachable: true, isHtml: false, containerDurationSec };
  } catch {
    // Allow fallback to Cloudinary upload metadata if remote CDN probe times out
    return { reachable: true, isHtml: false, containerDurationSec: 0 };
  } finally {
    clearTimeout(timeout);
  }
}

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/videos/validate-publish', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const videoUrl = typeof body.videoUrl === 'string' ? body.videoUrl.trim() : '';
    const thumbnailUrl = typeof body.thumbnailUrl === 'string' ? body.thumbnailUrl.trim() : '';
    const category = typeof body.category === 'string' ? body.category : '';
    const visibility = typeof body.visibility === 'string' ? body.visibility : '';
    const storageProvider = typeof body.storageProvider === 'string' ? body.storageProvider : '';

    if (!title || title.length > VALIDATION_LIMITS.MAX_TITLE_LENGTH) {
      return res.status(400).json({
        error: `Video title must be between 1 and ${VALIDATION_LIMITS.MAX_TITLE_LENGTH} characters.`,
      });
    }
    if (description.length > VALIDATION_LIMITS.MAX_DESCRIPTION_LENGTH) {
      return res.status(400).json({
        error: `Description exceeds ${VALIDATION_LIMITS.MAX_DESCRIPTION_LENGTH} characters.`,
      });
    }
    if (!ALLOWED_CATEGORIES.has(category)) {
      return res.status(400).json({ error: 'Invalid video category.' });
    }
    if (visibility !== 'public' && visibility !== 'unlisted') {
      return res.status(400).json({ error: 'Invalid video visibility.' });
    }
    if (storageProvider !== 'cloudinary' && storageProvider !== 'starter_reel') {
      return res.status(400).json({ error: 'Invalid storage provider.' });
    }

    try {
      const parsedVideo = new URL(videoUrl);
      const parsedThumb = new URL(thumbnailUrl);
      if (
        (parsedVideo.protocol !== 'https:' && parsedVideo.protocol !== 'http:') ||
        (parsedThumb.protocol !== 'https:' && parsedThumb.protocol !== 'http:')
      ) {
        return res.status(400).json({ error: 'Video and thumbnail URLs must use HTTP(S).' });
      }
    } catch {
      return res.status(400).json({ error: 'Invalid video or thumbnail URL.' });
    }

    const rawDuration = Number(body.durationSec);
    const clientDuration =
      typeof body.clientDurationSec === 'number' && Number.isFinite(body.clientDurationSec)
        ? Math.floor(body.clientDurationSec)
        : 0;
    const cloudinaryDuration =
      typeof body.cloudinaryDurationSec === 'number' && Number.isFinite(body.cloudinaryDurationSec)
        ? Math.floor(body.cloudinaryDurationSec)
        : 0;

    if (!Number.isFinite(rawDuration) || rawDuration <= 0 || rawDuration > 86400) {
      return res.status(400).json({
        error: 'Invalid video duration. Actual video duration must be greater than 0 seconds.',
      });
    }

    if (
      cloudinaryDuration > 0 &&
      clientDuration > 0 &&
      isShortVideo({ durationSec: cloudinaryDuration }) !==
        isShortVideo({ durationSec: clientDuration })
    ) {
      return res.status(400).json({
        error: `Inconsistent video duration metadata: client reported ${clientDuration}s while Cloudinary measured ${cloudinaryDuration}s.`,
      });
    }

    let verifiedDurationSec =
      cloudinaryDuration > 0 ? cloudinaryDuration : Math.floor(rawDuration);

    const probe = await probeRemoteVideoDurationSec(videoUrl);
    if (!probe.reachable || probe.isHtml) {
      return res.status(400).json({
        error: 'Video URL could not be verified as a valid media stream.',
      });
    }

    if (probe.containerDurationSec > 0) {
      if (
        isShortVideo({ durationSec: probe.containerDurationSec }) !==
        isShortVideo({ durationSec: verifiedDurationSec })
      ) {
        return res.status(400).json({
          error: `Backend media validation mismatch: probed duration (${probe.containerDurationSec}s) conflicts with submitted duration (${verifiedDurationSec}s).`,
        });
      }
      verifiedDurationSec = probe.containerDurationSec;
    }

    // Reuse existing canonical classification function
    const classifiedIsShort = isShortVideo({ durationSec: verifiedDurationSec });
    const contentType = classifiedIsShort ? 'shorts' : 'long';

    if (
      typeof body.expectedIsShort === 'boolean' &&
      body.expectedIsShort !== classifiedIsShort
    ) {
      return res.status(400).json({
        error: `Video classification mismatch: ${verifiedDurationSec}s is classified as ${contentType} (Shorts <= ${SHORT_VIDEO_MAX_DURATION_SEC}s).`,
      });
    }

    if (
      typeof body.expectedContentType === 'string' &&
      body.expectedContentType !== contentType
    ) {
      return res.status(400).json({
        error: `Content type mismatch: expected ${body.expectedContentType} but detected ${contentType} for ${verifiedDurationSec}s.`,
      });
    }

    return res.json({
      valid: true,
      verifiedDurationSec,
      isShort: classifiedIsShort,
      contentType,
      thresholdSec: SHORT_VIDEO_MAX_DURATION_SEC,
    });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`HARTLINE server listening on http://0.0.0.0:${port}`);
  });
}

if (process.env.HARTLINE_TEST_IMPORT !== '1') {
  void startServer();
}
