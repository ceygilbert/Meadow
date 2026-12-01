import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { randomUUID as uuidv4 } from 'crypto';
import { query, execute, isMysqlConfigured } from './db';

export const uploadRouter = Router();
export const mediaRouter = Router();

const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
try {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
} catch (err: any) {
  console.warn('[Upload] Could not initialize local uploads dir:', err?.message || err);
}

const ALLOWED_MEDIA_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'video/mp4',
  'video/webm',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/rtf',
  'text/plain',
]);

const CANONICAL_MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.rtf': 'application/rtf',
  '.txt': 'text/plain',
};

const ALLOWED_MEDIA_EXTS = new Set(Object.keys(CANONICAL_MIME_BY_EXT));

const ALLOWED_BROWSER_MIMES_BY_EXT: Record<string, Set<string>> = {
  '.jpg': new Set(['image/jpeg', 'image/pjpeg', 'application/octet-stream', '']),
  '.jpeg': new Set(['image/jpeg', 'image/pjpeg', 'application/octet-stream', '']),
  '.png': new Set(['image/png', 'application/octet-stream', '']),
  '.webp': new Set(['image/webp', 'application/octet-stream', '']),
  '.gif': new Set(['image/gif', 'application/octet-stream', '']),
  '.svg': new Set(['image/svg+xml', 'text/xml', 'application/xml']),
  '.mp4': new Set(['video/mp4', 'application/octet-stream', '']),
  '.webm': new Set(['video/webm', 'application/octet-stream', '']),
  '.pdf': new Set(['application/pdf', 'application/x-pdf', 'application/octet-stream', '']),
  '.doc': new Set(['application/msword', 'application/x-ole-storage', 'application/octet-stream', '']),
  '.docx': new Set([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
    'application/x-zip-compressed',
    'application/octet-stream',
    '',
  ]),
  '.rtf': new Set(['application/rtf', 'text/rtf', 'text/plain', 'application/octet-stream', '']),
  '.txt': new Set(['text/plain', 'application/octet-stream', '']),
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB max
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedMimes = ALLOWED_BROWSER_MIMES_BY_EXT[ext];
    if (ALLOWED_MEDIA_EXTS.has(ext) && (!allowedMimes || allowedMimes.has(file.mimetype || ''))) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file format. Allowed: JPG, PNG, WEBP, GIF, SVG, MP4, WEBM, PDF, DOC, DOCX, RTF, TXT.'));
    }
  },
});

let mediaTableEnsured = false;

async function ensureMediaMysqlTable(): Promise<void> {
  if (!isMysqlConfigured() || mediaTableEnsured) return;
  await execute(`
    CREATE TABLE IF NOT EXISTS \`media_files\` (
      \`id\` VARCHAR(64) NOT NULL,
      \`bucket\` VARCHAR(64) NOT NULL DEFAULT 'general',
      \`filename\` VARCHAR(255) NOT NULL,
      \`mimetype\` VARCHAR(100) NOT NULL DEFAULT 'application/octet-stream',
      \`file_size\` INT NOT NULL DEFAULT 0,
      \`data\` LONGBLOB NOT NULL,
      \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      INDEX \`idx_media_files_bucket\` (\`bucket\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  mediaTableEnsured = true;
}

// POST /api/upload - Save uploaded product/category/brand/banner/resume media directly into MySQL (NO Supabase)
uploadRouter.post('/', (req: Request, res: Response) => {
  upload.single('file')(req, res, async (uploadErr: any) => {
    if (uploadErr) {
      return res.status(400).json({ error: uploadErr.message || 'Invalid file upload' });
    }

    try {
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: 'No file uploaded' });
      }

      const rawBucket = String(req.query.bucket || req.body?.bucket || 'general');
      const safeBucket = rawBucket.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 50) || 'general';
      const ext = path.extname(req.file.originalname || '').toLowerCase() || '.png';
      const safeOriginal = path
        .basename(req.file.originalname || 'file', ext)
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 60);
      const mediaId = uuidv4();
      const safeFilename = `${safeOriginal}_${Date.now()}${ext}`;
      const mimetype = CANONICAL_MIME_BY_EXT[ext]
        || (ALLOWED_MEDIA_MIMES.has(req.file.mimetype) ? req.file.mimetype : 'application/octet-stream');

      // 1. Primary: Persist binary directly into MySQL `media_files` table
      if (isMysqlConfigured()) {
        await ensureMediaMysqlTable();
        await execute(
          `INSERT INTO media_files (id, bucket, filename, mimetype, file_size, data)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [mediaId, safeBucket, safeFilename, mimetype, req.file.size, req.file.buffer]
        );

        return res.json({
          success: true,
          storage: 'mysql',
          id: mediaId,
          bucket: safeBucket,
          publicUrl: `/api/media/${mediaId}`,
          filename: safeFilename,
          originalName: req.file.originalname,
          size: req.file.size,
          mimetype,
        });
      }

      // 2. Local disk fallback ONLY when MySQL is not configured (never Supabase)
      if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
      }
      const localName = `${mediaId}${ext}`;
      const targetPath = path.resolve(uploadsDir, localName);
      if (!targetPath.startsWith(uploadsDir + path.sep)) {
        return res.status(400).json({ error: 'Invalid upload path' });
      }
      fs.writeFileSync(targetPath, req.file.buffer);

      return res.json({
        success: true,
        storage: 'local',
        id: mediaId,
        bucket: safeBucket,
        publicUrl: `/api/media/${mediaId}`,
        localUrl: `/uploads/${localName}`,
        filename: localName,
        originalName: req.file.originalname,
        size: req.file.size,
        mimetype,
      });
    } catch (err: any) {
      console.error('[Upload MySQL Error]:', err);
      res.status(500).json({ error: err.message || 'File upload failed' });
    }
  });
});

// GET /api/media/:id - Serve uploaded media directly from MySQL `media_files` (with `store_images` & local fallback)
mediaRouter.get('/:id', async (req: Request, res: Response) => {
  try {
    const rawId = String(req.params.id || '');
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(rawId)) {
      return res.status(400).json({ error: 'Invalid media ID' });
    }

    if (isMysqlConfigured()) {
      try {
        await ensureMediaMysqlTable();
        const rows = await query<any>(
          'SELECT mimetype, data, filename FROM media_files WHERE id = ? LIMIT 1',
          [rawId]
        );
        if (rows.length > 0 && rows[0].data) {
          const safeMime = ALLOWED_MEDIA_MIMES.has(rows[0].mimetype)
            ? rows[0].mimetype
            : 'application/octet-stream';
          const safeDispName = String(rows[0].filename || 'file').replace(/[^a-zA-Z0-9._-]/g, '_') || 'file';
          res.setHeader('Content-Type', safeMime);
          res.setHeader('X-Content-Type-Options', 'nosniff');
          if (safeMime === 'image/svg+xml') {
            res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
          }
          if (safeMime === 'application/pdf' || safeMime.startsWith('image/') || safeMime.startsWith('video/')) {
            res.setHeader('Content-Disposition', `inline; filename="${safeDispName}"`);
          } else {
            res.setHeader('Content-Disposition', `attachment; filename="${safeDispName}"`);
          }
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          return res.send(rows[0].data);
        }

        // Also check store_images table in case an ID originated there
        const storeRows = await query<any>(
          'SELECT mimetype, data FROM store_images WHERE id = ? LIMIT 1',
          [rawId]
        );
        if (storeRows.length > 0 && storeRows[0].data) {
          const safeMime = ALLOWED_MEDIA_MIMES.has(storeRows[0].mimetype)
            ? storeRows[0].mimetype
            : 'application/octet-stream';
          res.setHeader('Content-Type', safeMime);
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          return res.send(storeRows[0].data);
        }
      } catch (dbErr: any) {
        console.warn('[Media MySQL Read Error]:', dbErr.message);
      }
    }

    // Local disk fallback
    if (fs.existsSync(uploadsDir)) {
      const files = fs.readdirSync(uploadsDir);
      const match = files.find((f) => f.startsWith(`${rawId}.`));
      if (match) {
        const resolved = path.resolve(uploadsDir, match);
        if (resolved.startsWith(uploadsDir + path.sep) && fs.existsSync(resolved)) {
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          return res.sendFile(resolved);
        }
      }
    }

    return res.status(404).json({ error: 'Media file not found' });
  } catch (err: any) {
    console.error('[Media GET Error]:', err);
    res.status(500).json({ error: 'Failed to load media file' });
  }
});
