/**
 * patternRoutes
 *
 * REST endpoints for the pattern import & management system.
 *
 *   POST   /api/patterns/extract  – upload PDFs, get extracted metadata + images (preview)
 *   POST   /api/patterns          – save a confirmed pattern to the database
 *   GET    /api/patterns/dynamic  – list all imported (database) patterns
 *   DELETE /api/patterns/:id      – remove an imported pattern
 *
 * Imported patterns live in SQLite; their images and source PDFs are
 * written to public/patterns/<slug>/ so Vite serves them like any other
 * static asset. Static file-based patterns (src/patterns/) are untouched.
 */
import { Router } from 'express';
import multer from 'multer';
import { mkdirSync, writeFileSync, rmSync, existsSync, renameSync, readdirSync, statSync } from 'fs';
import { randomBytes } from 'crypto';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import db from './db.js';
import { extractText, extractImages, extractMetadata, toSlug } from './pdfExtractor.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_PATTERNS_DIR = join(__dirname, '..', 'public', 'patterns');
const STATIC_PATTERNS_DIR = join(__dirname, '..', 'src', 'patterns');

// Staging tokens are server-issued opaque hex ids — never client-derived paths.
const STAGING_TOKEN_RE = /^[a-f0-9]{24}$/;
const stagingDirFor = (token) => join(PUBLIC_PATTERNS_DIR, `_staging-${token}`);

/** Remove staging folders older than one hour (abandoned extracts). */
function sweepStaleStaging() {
  try {
    for (const name of readdirSync(PUBLIC_PATTERNS_DIR)) {
      if (!name.startsWith('_staging-')) continue;
      const dir = join(PUBLIC_PATTERNS_DIR, name);
      try {
        if (Date.now() - statSync(dir).mtimeMs > 60 * 60 * 1000) {
          rmSync(dir, { recursive: true, force: true });
        }
      } catch {}
    }
  } catch {}
}

/** IDs of the static (bundled) patterns, read from src/patterns/. */
function getStaticPatternIds() {
  try {
    return new Set(readdirSync(STATIC_PATTERNS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name));
  } catch {
    return new Set();
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 3 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf' || /\.pdf$/i.test(file.originalname)) cb(null, true);
    else cb(new Error('Only PDF files are accepted'));
  },
});

const router = Router();

/** Detect which pattern version a file is, from its name. */
function detectVersion(filename) {
  if (/easy\s*flow|easyflow|v3/i.test(filename)) return 'Easyflow';
  if (/compact|v1/i.test(filename)) return 'Compact';
  if (/pictures|photo|v2/i.test(filename)) return 'Pictures';
  return null;
}

/* ── Extract preview from uploaded PDFs ──────────────────────────────── */
router.post('/extract', upload.array('pdfs', 3), async (req, res) => {
  try {
    const files = req.files || [];
    if (files.length === 0) {
      return res.status(400).json({ error: 'No PDF files uploaded' });
    }

    // Prefer the "Compact" version for text (cleanest layout),
    // and the "Pictures" version for images.
    const byVersion = {};
    for (const f of files) {
      const v = detectVersion(f.originalname) || 'Unknown';
      byVersion[v] = f;
    }
    const textSource  = byVersion.Compact || byVersion.Easyflow || files[0];
    const imageSource = byVersion.Pictures || files[0];

    sweepStaleStaging();

    const text = await extractText(textSource.buffer);
    const meta = extractMetadata(text, files.map((f) => f.originalname));

    // Stage assets under a unique server-issued token (safe for concurrent extracts)
    const stagingToken = randomBytes(12).toString('hex');
    const stageDir = stagingDirFor(stagingToken);
    mkdirSync(stageDir, { recursive: true });

    const images = await extractImages(imageSource.buffer, { maxImages: 4 });
    const imagePaths = [];
    images.forEach((img, i) => {
      const name = `photo-${i + 1}.${img.ext}`;
      writeFileSync(join(stageDir, name), img.buffer);
      imagePaths.push(`/patterns/_staging-${stagingToken}/${name}`);
    });

    // Stage the PDFs too so they can be kept as downloads on save
    const pdfPaths = {};
    for (const f of files) {
      const v = detectVersion(f.originalname);
      if (!v) continue;
      const name = `${v.toLowerCase()}.pdf`;
      writeFileSync(join(stageDir, name), f.buffer);
      pdfPaths[v] = `/patterns/_staging-${stagingToken}/${name}`;
    }

    return res.json({
      stagingToken,
      slug: toSlug(meta.title || 'new-pattern'),
      metadata: meta,
      images: imagePaths,
      pdfs: pdfPaths,
      versionsDetected: files.map((f) => ({ file: f.originalname, version: detectVersion(f.originalname) })),
    });
  } catch (err) {
    console.error('[patterns/extract]', err);
    return res.status(500).json({ error: `Extraction failed: ${err.message}` });
  }
});

/* ── Save a confirmed pattern ────────────────────────────────────────── */
router.post('/', async (req, res) => {
  try {
    const { pattern, stagingToken } = req.body || {};
    if (!pattern || !pattern.title || !String(pattern.title).trim()) {
      return res.status(400).json({ error: 'Pattern title is required' });
    }
    if (stagingToken != null && !STAGING_TOKEN_RE.test(String(stagingToken))) {
      return res.status(400).json({ error: 'Invalid staging token' });
    }

    const slug = toSlug(pattern.title);

    // Refuse to overwrite an existing pattern — imported OR static (bundled)
    const existing = db.prepare('SELECT id FROM patterns WHERE id = ?').get(slug);
    if (existing || getStaticPatternIds().has(slug)) {
      return res.status(409).json({ error: `A pattern called "${pattern.title}" already exists — give it a different title.` });
    }

    // Promote staged assets to the permanent folder
    const finalDir = join(PUBLIC_PATTERNS_DIR, slug);
    const stageDir = stagingToken ? stagingDirFor(stagingToken) : null;

    const relocate = (p) =>
      typeof p === 'string' ? p.replace(`/_staging-${stagingToken}/`, `/${slug}/`) : p;

    if (stageDir && existsSync(stageDir)) {
      rmSync(finalDir, { recursive: true, force: true });
      renameSync(stageDir, finalDir);
    }

    const now = new Date().toISOString().slice(0, 10);
    const record = {
      id: slug,
      title: String(pattern.title).trim(),
      description: pattern.description || '',
      designer: pattern.designer || 'Unknown Designer',
      category: pattern.category || 'Accessories',
      difficulty: pattern.difficulty || 'Beginner',
      yarnWeight: pattern.yarnWeight || 'DK',
      yarnRequirements: pattern.yarnRequirements || '',
      needleSize: pattern.needleSize || '',
      finishedMeasurements: pattern.finishedMeasurements || {},
      gauge: pattern.gauge || '',
      estimatedTime: pattern.estimatedTime || '',
      tags: Array.isArray(pattern.tags) ? pattern.tags : [],
      priceAmount: pattern.priceAmount != null && pattern.priceAmount !== '' ? Number(pattern.priceAmount) : null,
      downloadLink: '#',
      featuredImage: relocate(pattern.featuredImage) || null,
      galleryImages: (pattern.galleryImages || []).map(relocate),
      pdfVersions: Object.fromEntries(Object.entries(pattern.pdfVersions || {}).map(([k, v]) => [k, relocate(v)])),
      addedAt: now,
      rating: 0,
      reviewCount: 0,
      popularity: 50,
      materials: Array.isArray(pattern.materials) ? pattern.materials : [],
      instructions: Array.isArray(pattern.instructions) ? pattern.instructions : [],
      reviews: [],
      imported: true,
    };

    db.prepare('INSERT INTO patterns (id, data) VALUES (?, ?)').run(slug, JSON.stringify(record));
    return res.json({ ok: true, pattern: record });
  } catch (err) {
    console.error('[patterns/save]', err);
    return res.status(500).json({ error: `Save failed: ${err.message}` });
  }
});

/* ── List imported patterns ──────────────────────────────────────────── */
router.get('/dynamic', (_req, res) => {
  const rows = db.prepare('SELECT data FROM patterns ORDER BY created_at DESC').all();
  return res.json(rows.map((r) => JSON.parse(r.data)));
});

/* ── Delete an imported pattern ──────────────────────────────────────── */
router.delete('/:id', (req, res) => {
  const { id } = req.params;
  if (!/^[a-z0-9-]{1,60}$/.test(id)) {
    return res.status(400).json({ error: 'Invalid pattern id' });
  }
  const row = db.prepare('SELECT id FROM patterns WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Pattern not found' });
  db.prepare('DELETE FROM patterns WHERE id = ?').run(id);
  // Remove its assets
  rmSync(join(PUBLIC_PATTERNS_DIR, id), { recursive: true, force: true });
  return res.json({ ok: true });
});

export default router;
