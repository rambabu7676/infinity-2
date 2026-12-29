import express, { type Request, type Response, type NextFunction } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import { initializeApp as initializeAdminApp, getApps as getAdminApps, getApp as getAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase projectId from firebase-applet-config.json for ID token verification (no IAM required for verifyIdToken)
let firebaseProjectId = '';
try {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const rawConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
  firebaseProjectId = typeof rawConfig.projectId === 'string' ? rawConfig.projectId.trim() : '';
} catch (err) {
  console.error('Failed to read firebase-applet-config.json:', err);
}

const adminApp = firebaseProjectId
  ? getAdminApps().length > 0
    ? getAdminApp()
    : initializeAdminApp({ projectId: firebaseProjectId })
  : null;

interface AuthenticatedRequest extends Request {
  firebaseUser?: DecodedIdToken;
}

const ALLOWED_UPLOAD_FOLDERS = new Set([
  'infinity_app',
  'infinity_app/reels',
  'infinity_app/stories',
  'infinity_app/posts',
]);

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!adminApp) {
    res.status(503).json({ error: 'Firebase authentication verifier is not configured on the server.' });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please log in to upload media.' });
    return;
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Authentication required. Missing Firebase ID token.' });
    return;
  }

  try {
    const decoded = await getAdminAuth(adminApp).verifyIdToken(idToken);
    if (!decoded || !decoded.uid || decoded.firebase?.sign_in_provider === 'anonymous') {
      res.status(401).json({ error: 'A valid signed-in user account is required to upload media.' });
      return;
    }
    req.firebaseUser = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token. Please log in again.' });
  }
}

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// Configure Cloudinary server-side instance (Credentials from env only - never exposed to client)
const cloudName = process.env.CLOUDINARY_CLOUD_NAME || process.env.VITE_CLOUDINARY_CLOUD_NAME || '';
const apiKey = process.env.CLOUDINARY_API_KEY || '';
const apiSecret = process.env.CLOUDINARY_API_SECRET || '';

if (cloudName) {
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB max
  },
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 1. Check Cloudinary Configuration Status (Safe for frontend, NO secret revealed)
app.get('/api/cloudinary/config', (_req, res) => {
  const isConfigured = Boolean(cloudName && (apiSecret || process.env.VITE_CLOUDINARY_UPLOAD_PRESET));
  res.json({
    configured: isConfigured,
    cloudName: cloudName || null,
    hasApiKey: Boolean(apiKey),
    hasApiSecret: Boolean(apiSecret),
    hasUploadPreset: Boolean(process.env.VITE_CLOUDINARY_UPLOAD_PRESET),
  });
});

// 1b. Server timestamp endpoint for accurate countdown & reward expiry sync
app.get('/api/rewards/time', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ serverTime: Date.now() });
});

// 2. Server-side Secure Upload Route (Requires verified Firebase ID Token before accepting upload)
app.post('/api/cloudinary/upload', requireFirebaseAuth, upload.single('file'), async (req: AuthenticatedRequest, res) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'No file provided' });
    }

    const requestedFolder = typeof req.body.folder === 'string' ? req.body.folder.trim() : 'infinity_app';
    if (!ALLOWED_UPLOAD_FOLDERS.has(requestedFolder)) {
      return res.status(400).json({ error: 'Invalid upload folder' });
    }
    const folder = requestedFolder;

    const mime = (file.mimetype || '').toLowerCase();
    const isAllowedMime =
      !mime ||
      mime === 'application/octet-stream' ||
      mime.startsWith('image/') ||
      mime.startsWith('video/');
    if (!isAllowedMime) {
      return res.status(400).json({ error: 'Only image and video uploads are allowed' });
    }
    const inferredType = mime.startsWith('video/')
      ? 'video'
      : mime.startsWith('image/')
      ? 'image'
      : '';
    const requestedType = typeof req.body.resource_type === 'string' ? req.body.resource_type.trim() : inferredType;
    if (requestedType !== 'image' && requestedType !== 'video') {
      return res.status(400).json({ error: 'Only image and video uploads are allowed' });
    }
    const resourceType = requestedType;

    // If server has API Secret configured, upload using Node SDK stream
    if (cloudName && apiSecret && apiKey) {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder,
          resource_type: resourceType as any,
          transformation: [
            resourceType === 'video'
              ? { quality: 'auto', fetch_format: 'auto', width: 1080, crop: 'limit' }
              : { quality: 'auto', fetch_format: 'auto', width: 1080, crop: 'limit' },
          ],
          ...(resourceType === 'video'
            ? {
                eager: [{ streaming_profile: 'auto', format: 'm3u8' }],
                eager_async: true,
              }
            : {}),
        },
        (error, result) => {
          if (error || !result) {
            console.error('Cloudinary Server Upload Stream Error:', error);
            return res.status(500).json({ error: error?.message || 'Upload failed' });
          }
          return res.json(result);
        }
      );

      uploadStream.end(file.buffer);
    } else if (cloudName && process.env.VITE_CLOUDINARY_UPLOAD_PRESET) {
      // Forward using unsigned preset
      const formData = new FormData();
      formData.append('file', new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }));
      formData.append('upload_preset', process.env.VITE_CLOUDINARY_UPLOAD_PRESET);
      formData.append('folder', folder);

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`,
        {
          method: 'POST',
          body: formData,
        }
      );

      if (!response.ok) {
        const errText = await response.text();
        return res.status(response.status).json({ error: errText });
      }

      const data = await response.json();
      return res.json(data);
    } else {
      return res.status(400).json({
        error: 'Cloudinary credentials not configured. Please set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET or CLOUDINARY_API_SECRET.',
      });
    }
  } catch (err: any) {
    console.error('Upload Error in server.ts:', err);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
});

// 3. Server-side Verified Cloudinary Delete Route (Requires Firebase Auth, ownership, backup verification & shared-ref check)
const VALID_CLOUDINARY_PUBLIC_ID_RE = /^infinity_app\/[a-zA-Z0-9_\-/]+$/;

app.post('/api/cloudinary/delete', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const uid = req.firebaseUser?.uid || '';
    const {
      publicId,
      resourceType,
      ownerUid,
      backupVerified,
      sharedRefFound,
    } = (req.body || {}) as {
      publicId?: unknown;
      resourceType?: unknown;
      ownerUid?: unknown;
      backupVerified?: unknown;
      sharedRefFound?: unknown;
    };

    if (typeof ownerUid !== 'string' || !ownerUid.trim() || ownerUid.trim() !== uid) {
      return res.status(403).json({
        deleted: false,
        status: 'failed',
        error: 'You can only delete your own media files.',
      });
    }

    if (backupVerified !== true) {
      return res.status(400).json({
        deleted: false,
        status: 'pending_backup',
        error: 'A verified backup is required before deleting any Cloudinary file.',
      });
    }

    if (sharedRefFound === true) {
      return res.status(200).json({
        deleted: false,
        status: 'blocked_shared_ref',
        message: 'Media file is still used elsewhere in your profile or content, so it was kept safe on Cloudinary.',
      });
    }

    const cleanPublicId = typeof publicId === 'string' ? publicId.trim() : '';
    if (
      !cleanPublicId ||
      cleanPublicId.includes('..') ||
      !VALID_CLOUDINARY_PUBLIC_ID_RE.test(cleanPublicId)
    ) {
      return res.status(400).json({
        deleted: false,
        status: 'failed',
        error: 'Invalid or protected Cloudinary public ID.',
      });
    }

    const cleanType = resourceType === 'video' ? 'video' : resourceType === 'image' ? 'image' : '';
    if (!cleanType) {
      return res.status(400).json({
        deleted: false,
        status: 'failed',
        error: 'Invalid resource type. Expected image or video.',
      });
    }

    // Never pretend a file was deleted when server-side API credentials are absent
    if (!(cloudName && apiKey && apiSecret)) {
      return res.status(200).json({
        deleted: false,
        status: 'blocked_no_secret',
        message: 'Cloudinary API Key/Secret are not configured on the server, so the media file was kept safe on Cloudinary.',
      });
    }

    const destroyResult = await cloudinary.uploader.destroy(cleanPublicId, {
      resource_type: cleanType,
      invalidate: true,
    });

    const outcome = String(destroyResult?.result || '').toLowerCase();
    const isDeleted = outcome === 'ok' || outcome === 'not found';

    return res.status(200).json({
      deleted: isDeleted,
      status: isDeleted ? 'verified_deleted' : 'failed',
      result: destroyResult?.result || 'unknown',
    });
  } catch (err: any) {
    console.error('Cloudinary Verified Delete Error in server.ts:', err);
    return res.status(500).json({
      deleted: false,
      status: 'failed',
      error: err?.message || 'Failed to delete media from Cloudinary.',
    });
  }
});

// Mount Vite in development or serve static in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (normalized.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (normalized.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Infinity Server running on port ${PORT}`);
  });
}

startServer();
