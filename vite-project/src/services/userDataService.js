/**
 * userDataService
 *
 * Thin wrappers around the /api endpoints so components never
 * embed fetch logic directly.
 */

const BASE = '/api';

/**
 * Sign in with an email address.
 * If the user is new, seeds their server row from `profile`.
 * Returns { profile, basket, favourites, recentlyViewed, isReturning }.
 */
export async function signInUser(email, profile) {
  const res = await fetch(`${BASE}/signin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, profile }),
  });
  if (!res.ok) throw new Error(`Sign-in failed: ${res.status}`);
  return res.json();
}

/**
 * Fetch the latest stored state for a signed-in user.
 * Returns { profile, basket, favourites, recentlyViewed, updatedAt }.
 */
export async function fetchUserData(email) {
  const res = await fetch(`${BASE}/user/data?email=${encodeURIComponent(email)}`);
  if (!res.ok) throw new Error(`Fetch user data failed: ${res.status}`);
  return res.json();
}

/**
 * Persist the current user state to the server.
 * Silently ignored when called without an email (not signed in).
 */
export async function syncUserData({ email, basket, favourites, recentlyViewed, profile }) {
  if (!email) return;
  const res = await fetch(`${BASE}/user/sync`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, basket, favourites, recentlyViewed, profile }),
  });
  if (!res.ok) throw new Error(`Sync failed: ${res.status}`);
  return res.json();
}
