import React, { createContext, useContext, useRef, useEffect, useCallback } from 'react';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { useBasket } from '../hooks/useBasket';
import { useFavourites } from '../hooks/useFavourites';
import { useRecentlyViewed } from '../hooks/useRecentlyViewed';
import { signInUser, syncUserData, fetchUserData } from '../services/userDataService';
import { loadAllPatterns } from '../services/patternService';
import clickMp3 from '../assets/Sounds/click.mp3';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  // ─── Navigation ───────────────────────────────────────────────────────────
  const [page, setPage] = useLocalStorage('knitting-page', 'home');
  const [activeTab, setActiveTab] = React.useState('pattern');

  // ─── Appearance ───────────────────────────────────────────────────────────
  const [theme, setTheme] = useLocalStorage('knitting-theme', 'light');
  const [accent, setAccent] = useLocalStorage('knitting-accent', 'warm');
  const [clickSound, setClickSound] = useLocalStorage('knitting-click-sound', true);

  // ─── Account ──────────────────────────────────────────────────────────────
  const [isSignedIn, setIsSignedIn] = React.useState(false);
  const [showProfileForm, setShowProfileForm] = React.useState(true);
  const [profile, setProfile] = useLocalStorage('knitting-profile', {
    displayName: '',
    realName: '',
    email: '',
    bio: '',
    memberSince: '',
    patternsCompleted: '0',
  });
  const [profileSaved, setProfileSaved] = React.useState(false);
  const [signInError, setSignInError] = React.useState('');
  const [showSignOutConfirm, setShowSignOutConfirm] = React.useState(false);

  // ─── Sync status ──────────────────────────────────────────────────────────
  // 'idle' | 'syncing' | 'synced' | 'error' | 'offline'
  // 'offline' = sign-in succeeded locally but the server couldn't be reached,
  // so saved data hasn't been hydrated yet; a retry loop is running.
  const [syncStatus, setSyncStatus] = React.useState('idle');

  // ─── Basket / Favourites / Recently viewed ────────────────────────────────
  const basket = useBasket();
  const favourites = useFavourites();
  const recentlyViewed = useRecentlyViewed();

  // ─── Patterns (static + imported) ─────────────────────────────────────────
  const [allPatterns, setAllPatterns] = React.useState([]);
  const [patternsLoaded, setPatternsLoaded] = React.useState(false);
  const [patternsVersion, setPatternsVersion] = React.useState(0);

  useEffect(() => {
    let cancelled = false;
    loadAllPatterns().then((patterns) => {
      if (!cancelled) {
        setAllPatterns(patterns);
        setPatternsLoaded(true);
      }
    });
    return () => { cancelled = true; };
  }, [patternsVersion]);

  const refreshPatterns = useCallback(() => setPatternsVersion((v) => v + 1), []);

  // ─── Sound ────────────────────────────────────────────────────────────────
  const audioContextRef = useRef(null);
  const clickAudioRef = useRef(null);

  useEffect(() => {
    clickAudioRef.current = new Audio(clickMp3);
    clickAudioRef.current.preload = 'auto';
  }, []);

  const createAudioContext = () => {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor || typeof AudioCtor !== 'function') return null;
    if (!audioContextRef.current) audioContextRef.current = new AudioCtor();
    if (audioContextRef.current?.state === 'suspended') audioContextRef.current.resume();
    return audioContextRef.current;
  };

  const handleClick = () => {
    if (!clickSound) return;
    if (clickAudioRef.current) {
      clickAudioRef.current.currentTime = 0;
      try { clickAudioRef.current.play().catch(() => {}); } catch {}
      return;
    }
    const ctx = createAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc1.type = 'triangle'; osc1.frequency.setValueAtTime(320, now);
    osc2.type = 'sine';     osc2.frequency.setValueAtTime(200, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(1200, now + 0.14);
    filter.Q.setValueAtTime(5, now);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc1.connect(filter); osc2.connect(filter);
    filter.connect(gain);  gain.connect(ctx.destination);
    osc1.start(now); osc2.start(now);
    osc1.stop(now + 0.18); osc2.stop(now + 0.18);
  };

  const handleHover = () => {};

  // ─── Account actions ──────────────────────────────────────────────────────
  // Validation helpers
  const isEmailValid = /.+@.+\..+/.test(profile.email.trim());
  const VALID_MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];
  const _memberMatch = /^([A-Za-z]+)\s(\d{4})$/.exec(profile.memberSince.trim());
  const isMemberSinceValid = !!_memberMatch && VALID_MONTHS.includes(_memberMatch[1].toLowerCase());
  const isPatternsValid = /^\d{1,3}$/.test(profile.patternsCompleted.trim());
  const isRealNameValid = /^[A-Za-z\s]+$/.test(profile.realName.trim());
  const isBioValid = profile.bio.trim().length >= 1 && profile.bio.trim().length <= 1000;
  const isProfileComplete = [
    profile.displayName, profile.realName, profile.email,
    profile.bio, profile.memberSince, profile.patternsCompleted,
  ].every((v) => String(v).trim() !== '');
  const isProfileValid = isProfileComplete && isEmailValid && isMemberSinceValid && isPatternsValid && isRealNameValid && isBioValid;

  // ─── Sign-in retry (server unreachable) ───────────────────────────────────
  // If the server is down at sign-in time, keep retrying with exponential
  // back-off until it comes back, then hydrate saved data as normal.
  const signInRetryRef = useRef({ timer: null, attempt: 0, active: false });

  const cancelSignInRetry = useCallback(() => {
    clearTimeout(signInRetryRef.current.timer);
    signInRetryRef.current = { timer: null, attempt: 0, active: false };
  }, []);

  const applyServerData = useCallback((serverData) => {
    if (serverData.isReturning) {
      // Hydrate local state from the server's stored copy
      basket.setBasket(serverData.basket);
      favourites.setFavourites(serverData.favourites);
      recentlyViewed.setRecentlyViewed(serverData.recentlyViewed);
      // Merge server profile over local (server is authoritative for returning users)
      if (serverData.profile && Object.keys(serverData.profile).length > 0) {
        setProfile((current) => ({ ...current, ...serverData.profile }));
      }
    }
  }, [basket.setBasket, favourites.setFavourites, recentlyViewed.setRecentlyViewed, setProfile]);

  const scheduleSignInRetry = useCallback((email, profileSnapshot) => {
    const state = signInRetryRef.current;
    state.active = true;
    // Back-off: 2s, 4s, 8s, 16s, then every 30s
    const delay = Math.min(2000 * 2 ** state.attempt, 30000);
    state.attempt += 1;
    state.timer = setTimeout(async () => {
      if (!signInRetryRef.current.active) return;
      try {
        const serverData = await signInUser(email, profileSnapshot);
        if (!signInRetryRef.current.active) return;
        applyServerData(serverData);
        cancelSignInRetry();
        setSyncStatus('synced');
      } catch {
        if (!signInRetryRef.current.active) return;
        scheduleSignInRetry(email, profileSnapshot);
      }
    }, delay);
  }, [applyServerData, cancelSignInRetry]);

  useEffect(() => () => clearTimeout(signInRetryRef.current.timer), []);

  const handleSignIn = async () => {
    handleClick();
    if (!isProfileValid) {
      setSignInError('Please enter a valid real name, email, member since date, and patterns count before signing in.');
      return;
    }
    setSignInError('');
    setSyncStatus('syncing');
    cancelSignInRetry();

    try {
      const serverData = await signInUser(profile.email.trim(), profile);
      applyServerData(serverData);
      setSyncStatus('synced');
    } catch {
      // Server unreachable — sign in with local data and retry in the
      // background until the server comes back.
      setSyncStatus('offline');
      scheduleSignInRetry(profile.email.trim(), profile);
    }

    setIsSignedIn(true);
    setProfileSaved(false);
    setShowProfileForm(false);
  };

  const handleSignOut = () => {
    cancelSignInRetry();
    handleClick();
    setIsSignedIn(false);
    setProfileSaved(false);
    setShowProfileForm(true);
    setSyncStatus('idle');
    setProfile({ displayName: '', realName: '', email: '', bio: '', memberSince: '', patternsCompleted: '0' });
    basket.setBasket([]);
    favourites.setFavourites([]);
    recentlyViewed.setRecentlyViewed([]);
    setShowSignOutConfirm(false);
  };

  const handleProfileSave = () => {
    handleClick();
    setProfileSaved(true);
    setShowProfileForm(false);
  };

  const handleProfileFieldChange = (field, value) => {
    if (signInError) setSignInError('');
    if (field === 'bio') { setProfile((c) => ({ ...c, bio: value.slice(0, 1000) })); return; }
    if (field === 'realName') { setProfile((c) => ({ ...c, realName: value.replace(/\d/g, '') })); return; }
    if (field === 'memberSince') {
      const match = value.trim().match(/^([A-Za-z]+)\s(\d{4})$/);
      setProfile((c) => ({ ...c, memberSince: match ? `${match[1]} ${match[2]}` : value }));
      return;
    }
    if (field === 'patternsCompleted') {
      const digits = value.replace(/\D/g, '');
      const num = digits ? Number(digits) : 0;
      setProfile((c) => ({ ...c, patternsCompleted: num > 999 ? '999' : String(num) }));
      return;
    }
    setProfile((c) => ({ ...c, [field]: value }));
  };

  const avatarLabel = isSignedIn && profile.realName.trim()
    ? profile.realName.trim().split(/\s+/)[0].slice(0, 1).toUpperCase()
    : '';

  const handleTab = (tab) => { handleClick(); setActiveTab(tab); };

  // ─── Debounced server sync ─────────────────────────────────────────────────
  // Fires 2 s after any change to basket / favourites / recentlyViewed / profile
  // while the user is signed in.
  const syncTimerRef = useRef(null);

  const scheduleSync = useCallback(() => {
    if (!isSignedIn || !profile.email) return;
    // Don't push local state while a sign-in retry is pending — local data
    // hasn't been hydrated from the server yet, and pushing now could
    // overwrite the user's saved data with an empty basket/favourites.
    if (signInRetryRef.current.active) return;
    clearTimeout(syncTimerRef.current);
    setSyncStatus('syncing');
    syncTimerRef.current = setTimeout(async () => {
      try {
        await syncUserData({
          email:          profile.email.trim(),
          basket:         basket.basket,
          favourites:     favourites.favourites,
          recentlyViewed: recentlyViewed.recentlyViewed,
          profile,
        });
        setSyncStatus('synced');
      } catch {
        setSyncStatus('error');
      }
    }, 2000);
  }, [
    isSignedIn,
    profile,
    basket.basket,
    favourites.favourites,
    recentlyViewed.recentlyViewed,
  ]);

  useEffect(() => {
    scheduleSync();
    return () => clearTimeout(syncTimerRef.current);
  }, [scheduleSync]);

  // ─── Periodic background refresh ──────────────────────────────────────────
  // While signed in and the tab is visible, poll the server every 30 s so
  // changes made on another device show up without signing out/in.
  const POLL_INTERVAL_MS = 30000;
  const syncPendingRef = useRef(false);

  // Track whether a debounced local push is pending; if so, skip applying
  // server data (our local state is newer and about to be pushed).
  useEffect(() => {
    syncPendingRef.current = syncStatus === 'syncing';
  }, [syncStatus]);

  const refreshFromServer = useCallback(async () => {
    if (!isSignedIn || !profile.email) return;
    if (document.visibilityState !== 'visible') return;
    if (syncPendingRef.current) return; // local changes pending push
    try {
      const data = await fetchUserData(profile.email.trim());
      if (syncPendingRef.current) return; // local change happened mid-fetch
      // Only apply changes — writing identical state would re-trigger the
      // debounced push and cause a pointless sync every poll cycle.
      const applyIfChanged = (setter) => (next) => {
        setter((current) =>
          JSON.stringify(current) === JSON.stringify(next) ? current : next
        );
      };
      // Server is reachable again — if a sign-in retry was pending, this
      // fetch hydrates the saved data, so the retry loop is no longer needed.
      if (signInRetryRef.current.active) {
        cancelSignInRetry();
        setSyncStatus('synced');
      }
      applyIfChanged(basket.setBasket)(data.basket);
      applyIfChanged(favourites.setFavourites)(data.favourites);
      applyIfChanged(recentlyViewed.setRecentlyViewed)(data.recentlyViewed);
      if (data.profile && Object.keys(data.profile).length > 0) {
        setProfile((current) => {
          const merged = { ...current, ...data.profile };
          return JSON.stringify(current) === JSON.stringify(merged) ? current : merged;
        });
      }
    } catch {
      // Server unreachable — keep local state, try again next cycle
    }
  }, [isSignedIn, profile.email]);

  const refreshRef = useRef(refreshFromServer);
  useEffect(() => { refreshRef.current = refreshFromServer; }, [refreshFromServer]);

  useEffect(() => {
    if (!isSignedIn) return;
    const interval = setInterval(() => refreshRef.current(), POLL_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshRef.current();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isSignedIn]);

  return (
    <AppContext.Provider value={{
      // navigation
      page, setPage, activeTab, setActiveTab, handleTab,
      // appearance
      theme, setTheme, accent, setAccent, clickSound, setClickSound,
      // account
      isSignedIn, showProfileForm, setShowProfileForm,
      profile, setProfile, profileSaved, setProfileSaved,
      signInError, setSignInError,
      isEmailValid, isMemberSinceValid, isPatternsValid, isRealNameValid, isBioValid,
      isProfileComplete, isProfileValid,
      handleSignIn, handleSignOut, handleProfileSave, handleProfileFieldChange,
      avatarLabel,
      showSignOutConfirm, setShowSignOutConfirm,
      syncStatus,
      // patterns
      allPatterns, patternsLoaded, refreshPatterns,
      // basket (spread hook)
      ...basket,
      // favourites (spread hook — isFavourite, toggleFavourite, favourites, setFavourites)
      ...favourites,
      // recently viewed
      ...recentlyViewed,
      // sound
      handleClick, handleHover,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
