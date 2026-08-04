/**
 * pdfExtractor
 *
 * Extracts text, images, and structured knitting-pattern metadata
 * from uploaded pattern PDFs using pdf-parse (pure JS, no system deps).
 */
import { PDFParse } from 'pdf-parse';

/** Extract full text from a PDF buffer. */
export async function extractText(buffer) {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    return result.text || '';
  } finally {
    try { await parser.destroy(); } catch {}
  }
}

/**
 * Extract candidate photos from a PDF.
 * Tries embedded images page-by-page (tolerating failures), keeps the
 * largest ones, and falls back to a full render of page 1.
 * Returns an array of { buffer, width, height, ext } sorted best-first.
 */
export async function extractImages(buffer, { maxImages = 4 } = {}) {
  const collected = [];

  // 1) Try embedded images, one page at a time so one bad page can't kill the rest
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const info = await parser.getInfo();
    const pageCount = Math.min(info?.total ?? 1, 12);
    for (let p = 1; p <= pageCount; p++) {
      try {
        const res = await parser.getImage({ first: p, last: p });
        for (const page of res.pages || []) {
          for (const img of page.images || []) {
            const w = img.width || 0;
            const h = img.height || 0;
            // Skip tiny images (icons, QR codes) and extreme banners
            if (w < 220 || h < 220) continue;
            const ratio = w / h;
            if (ratio > 3.5 || ratio < 0.28) continue;
            const data = img.data;
            if (!data || data.length < 8000) continue;
            collected.push({
              buffer: Buffer.from(data),
              width: w,
              height: h,
              ext: guessExt(Buffer.from(data)),
              area: w * h,
              page: page.pageNumber,
            });
          }
        }
      } catch {
        // this page's images couldn't be decoded — continue
      }
    }
  } catch {
    // getInfo failed; fall through to screenshot
  }

  // Prefer photos that appear early in the document, then larger area
  collected.sort((a, b) => (a.page - b.page) || (b.area - a.area));

  // Deduplicate near-identical sizes (same photo embedded twice)
  const unique = [];
  for (const img of collected) {
    if (!unique.some((u) => u.width === img.width && u.height === img.height && Math.abs(u.buffer.length - img.buffer.length) < 2048)) {
      unique.push(img);
    }
    if (unique.length >= maxImages) break;
  }

  // 2) Fallback — render page 1 as a screenshot (always works)
  if (unique.length === 0) {
    try {
      const res = await parser.getScreenshot({ first: 1, last: 1, scale: 2 });
      const page = res.pages?.[0];
      if (page?.data) {
        unique.push({
          buffer: Buffer.from(page.data),
          width: page.width || 0,
          height: page.height || 0,
          ext: 'png',
        });
      }
    } catch {}
  }

  try { await parser.destroy(); } catch {}
  return unique;
}

function guessExt(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  return 'png';
}

/* ────────────────────────────────────────────────────────────────────
 * Metadata heuristics
 * ──────────────────────────────────────────────────────────────────── */

const YARN_WEIGHTS = [
  [/super\s*bulky|super\s*chunky/i, 'Super Bulky'],
  [/\bbulky\b|\bchunky\b/i, 'Bulky'],
  [/\baran\b/i, 'Aran'],
  [/\bworsted\b|10[\s-]*ply/i, 'Worsted'],
  [/\bdk\b|double\s*knit/i, 'DK'],
  [/\bsport\b|5[\s-]*ply/i, 'Sport'],
  [/\bfingering\b|\bsock\s*yarn\b|4[\s-]*ply/i, 'Fingering'],
  [/\blace\s*weight\b/i, 'Lace'],
];

const CATEGORY_RULES = [
  [/sunflower|daisy|rose|tulip|daffodil|primrose|fuchsia|flower|floral|bouquet|leaf|leaves|plant/i, 'Flowers & Decor'],
  [/blanket|throw|afghan/i, 'Blankets'],
  [/sweater|jumper|cardigan|pullover|vest|top\b/i, 'Clothing'],
  [/\btoy\b|teddy|bear\b|bunny|rabbit|animal|doll/i, 'Toys'],
  [/baby|newborn|infant|bootee|bootie/i, 'Baby'],
  [/hat\b|beanie|beret|scarf|cowl|shawl|wrap\b|mitten|glove|sock|headband|hairband|brooch|bag\b|purse/i, 'Accessories'],
];

const SKIP_TITLE = /^(fitting in knitting|handmade|copyright|www\.|https?:|page\s*[|:]|linktr\.ee|before you start|abbreviations|knitting pattern$|--\s*\d)/i;
const NOISE_LINE = /^(k|p|st|sts|inc|k2tog|p2tog|st-st|g-st|cast|row|yrn|b&t|sl2tog|p2sso)\b/i;

export function extractMetadata(text, filenames = []) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);

  // ── Title ─────────────────────────────────────────────────────────
  // Prefer a line like "Knitted X" / "X Knitting Pattern" near the top
  let title = '';
  for (const line of lines.slice(0, 60)) {
    if (SKIP_TITLE.test(line) || NOISE_LINE.test(line)) continue;
    if (line.length < 4 || line.length > 60) continue;
    if (/knitted\s+\w+|knitting\s+pattern/i.test(line)) {
      title = line.replace(/\s*knitting\s*pattern\s*/i, ' ').replace(/\s+/g, ' ').trim();
      break;
    }
  }
  // Fallback: try the filename (strip version markers)
  if (!title && filenames.length) {
    const base = filenames[0]
      .replace(/\.pdf$/i, '')
      .replace(/^V\d+[_\s-]*(COMPACT|PICTURES|EASYFLOW)?[_\s-]*/i, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\b(fitting in knitting|knitting pattern|pdf)\b/gi, '')
      .replace(/\d{6,}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (base) title = base.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  // Last resort: first plausible line
  if (!title) {
    for (const line of lines.slice(0, 40)) {
      if (!SKIP_TITLE.test(line) && !NOISE_LINE.test(line) && line.length >= 4 && line.length <= 60) {
        title = line;
        break;
      }
    }
  }

  // ── Designer ──────────────────────────────────────────────────────
  let designer = '';
  const byMatch = text.match(/(?:designed?\s+by|pattern\s+by|created\s+by)\s+([A-Z][A-Za-z'-]+(?:\s+[A-Z][A-Za-z'-]+)?)/);
  if (byMatch) designer = byMatch[1].trim();
  else if (/fitting\s*in\s*knitting|fittinginknitting/i.test(text)) designer = 'Ali Corah';

  // ── Needle size ───────────────────────────────────────────────────
  let needleSize = '';
  const needle = text.match(/(\d+(?:\.\d+)?)\s*mm\s*(?:knitting\s*)?needle/i) || text.match(/needles?\s*[-–:]?\s*(\d+(?:\.\d+)?)\s*mm/i);
  if (needle) needleSize = `${needle[1]} mm`;

  // ── Yarn weight ───────────────────────────────────────────────────
  let yarnWeight = '';
  for (const [re, weight] of YARN_WEIGHTS) {
    if (re.test(text)) { yarnWeight = weight; break; }
  }

  // ── Yarn requirements (colours etc.) ─────────────────────────────
  let yarnRequirements = '';
  const yarnLine = text.match(/(?:double\s*knitting|dk|worsted|aran|bulky|chunky|fingering|sport)[^.\n]*yarn[^.\n]*(?:[-–][^.\n]*)?/i);
  if (yarnLine) yarnRequirements = yarnLine[0].replace(/\s+/g, ' ').trim();

  // ── Estimated time ────────────────────────────────────────────────
  let estimatedTime = '';
  const timeTotal = text.match(/total\s*time\s*[-–:]?\s*(\d+)\s*hours?\s*(\d+)?\s*(?:min(?:ute)?s?)?/i);
  if (timeTotal) {
    estimatedTime = timeTotal[2] ? `${timeTotal[1]} hrs ${timeTotal[2]} mins` : `${timeTotal[1]} hrs`;
  } else {
    const hrs = text.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/i);
    if (hrs) estimatedTime = `${hrs[1]} hrs`;
    else {
      const mins = text.match(/(\d+)\s*min(?:ute)?s?\s*(?:each|per|total)/i);
      if (mins) estimatedTime = `${mins[1]} mins`;
    }
  }

  // ── Difficulty ────────────────────────────────────────────────────
  let difficulty = 'Beginner';
  if (/\badvanced\b/i.test(text)) difficulty = 'Advanced';
  else if (/\bintermediate\b/i.test(text)) difficulty = 'Intermediate';
  else if (/suitable\s+for\s+beginners|\bbeginner/i.test(text)) difficulty = 'Beginner';
  else if (/intarsia|fair\s*isle|stranded|brioche|entrelac|steek/i.test(text)) difficulty = 'Advanced';
  else if (/\bcable|short\s*row|provisional|magic\s*loop/i.test(text)) difficulty = 'Intermediate';

  // ── Category ──────────────────────────────────────────────────────
  let category = 'Accessories';
  const probe = `${title} ${text.slice(0, 4000)}`;
  for (const [re, cat] of CATEGORY_RULES) {
    if (re.test(probe)) { category = cat; break; }
  }

  // ── Finished measurements ─────────────────────────────────────────
  const finishedMeasurements = {};
  const sizeMatches = [...text.matchAll(/([A-Z][A-Za-z ]{2,30}?)\s*Size\s*[-–:]?\s*(\d+(?:\.\d+)?\s*cm[^\n.]{0,40}?(?:width|height|length|circumference)?[^\n.]{0,40}?)(?:\n|\.)/gi)];
  for (const m of sizeMatches.slice(0, 3)) {
    const key = m[1].trim().replace(/\s+(.)/g, (_, c) => c.toUpperCase()).replace(/^(.)/, (c) => c.toLowerCase());
    finishedMeasurements[key] = m[2].replace(/\s+/g, ' ').trim();
  }

  // ── Materials ("What you will need") ─────────────────────────────
  let materials = [];
  const matSection = text.match(/what\s+you\s+will\s+need[.\s]*([\s\S]{0,1200}?)(?=top\s*tips|how\s+to\s+make|think\s+about|in\s+particular|Page\s*\||$)/i);
  if (matSection) {
    materials = matSection[1]
      .split('\n')
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length > 4 && l.length < 120)
      .filter((l) => !/^(total\s*time|approx|\(|copyright|fittinginknitting)/i.test(l))
      .slice(0, 10);
  }

  // ── Description ───────────────────────────────────────────────────
  let description = '';
  const howTo = text.match(/how\s+to\s+make\s+it[.\s]*([\s\S]{0,700}?)(?=what\s+you\s+will|top\s*tips|sunflower\s+head\s+size|size\s*[-–]|$)/i);
  if (howTo) {
    description = howTo[1].replace(/\s+/g, ' ').trim();
    // Trim to end of last full sentence within limit
    if (description.length > 380) {
      const cut = description.slice(0, 380);
      description = cut.slice(0, Math.max(cut.lastIndexOf('.'), 200) + 1);
    }
  }

  // ── Tags ──────────────────────────────────────────────────────────
  const titleWords = title.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/)
    .filter((w) => w.length > 3 && !['knitted', 'knitting', 'pattern'].includes(w));
  const tags = [...new Set([
    ...titleWords,
    difficulty.toLowerCase(),
    ...(estimatedTime && parseFloat(estimatedTime) <= 3 ? ['quick'] : []),
    ...(category === 'Flowers & Decor' ? ['flower', 'decoration'] : []),
    ...(category === 'Toys' ? ['toy', 'gift'] : []),
    'gift',
  ])].slice(0, 8);

  return {
    title,
    designer,
    description,
    category,
    difficulty,
    yarnWeight,
    yarnRequirements,
    needleSize,
    estimatedTime,
    finishedMeasurements,
    materials,
    tags,
  };
}

/** Make a URL-safe slug from a title. */
export function toSlug(title) {
  return String(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || `pattern-${Date.now()}`;
}
