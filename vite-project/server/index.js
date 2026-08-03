import express from 'express';
import cors from 'cors';
import db from './db.js';
import patternRoutes from './patternRoutes.js';

const app = express();
const PORT = 3001;

app.use(cors({ origin: true }));
app.use(express.json({ limit: '5mb' }));

// ── Pattern import & management ───────────────────────────────────────────────
app.use('/api/patterns', patternRoutes);

// ── Sign in / register ────────────────────────────────────────────────────────
// POST /api/signin
// Body: { email, profile }
// Returns the stored basket, favourites, recently_viewed, profile for this email.
// If the user is new, seeds their row with the provided profile.
app.post('/api/signin', (req, res) => {
  const { email, profile } = req.body || {};
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ error: 'email required' });
  }

  const row = db.prepare('SELECT * FROM user_data WHERE email = ?').get(email);

  if (row) {
    // Returning user — send back their stored data
    return res.json({
      profile:        JSON.parse(row.profile),
      basket:         JSON.parse(row.basket),
      favourites:     JSON.parse(row.favourites),
      recentlyViewed: JSON.parse(row.recently_viewed),
      isReturning:    true,
    });
  }

  // New user — create a row seeded with whatever they typed locally
  const profileJson        = JSON.stringify(profile || {});
  const emptyBasket        = '[]';
  const emptyFavourites    = '[]';
  const emptyRecentlyViewed = '[]';

  db.prepare(`
    INSERT INTO user_data (email, profile, basket, favourites, recently_viewed)
    VALUES (?, ?, ?, ?, ?)
  `).run(email, profileJson, emptyBasket, emptyFavourites, emptyRecentlyViewed);

  return res.json({
    profile:        profile || {},
    basket:         [],
    favourites:     [],
    recentlyViewed: [],
    isReturning:    false,
  });
});

// ── Sync all user data ────────────────────────────────────────────────────────
// PUT /api/user/sync
// Body: { email, basket, favourites, recentlyViewed, profile }
app.put('/api/user/sync', (req, res) => {
  const { email, basket, favourites, recentlyViewed, profile } = req.body || {};
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ error: 'email required' });
  }

  db.prepare(`
    INSERT INTO user_data (email, profile, basket, favourites, recently_viewed, updated_at)
    VALUES (?, ?, ?, ?, ?, unixepoch())
    ON CONFLICT(email) DO UPDATE SET
      profile         = excluded.profile,
      basket          = excluded.basket,
      favourites      = excluded.favourites,
      recently_viewed = excluded.recently_viewed,
      updated_at      = unixepoch()
  `).run(
    email,
    JSON.stringify(profile        || {}),
    JSON.stringify(basket         || []),
    JSON.stringify(favourites     || []),
    JSON.stringify(recentlyViewed || []),
  );

  return res.json({ ok: true });
});

// ── Fetch current user data ──────────────────────────────────────────────────
// GET /api/user/data?email=...
app.get('/api/user/data', (req, res) => {
  const email = req.query.email;
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ error: 'email required' });
  }

  const row = db.prepare('SELECT * FROM user_data WHERE email = ?').get(email);
  if (!row) return res.status(404).json({ error: 'user not found' });

  return res.json({
    profile:        JSON.parse(row.profile),
    basket:         JSON.parse(row.basket),
    favourites:     JSON.parse(row.favourites),
    recentlyViewed: JSON.parse(row.recently_viewed),
    updatedAt:      row.updated_at,
  });
});

// ── Health ────────────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`[server] listening on http://localhost:${PORT}`);
});
