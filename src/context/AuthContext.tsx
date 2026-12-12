import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  assertDbMutation,
  supabase,
  supabaseConfigured,
  throwDbError,
  toAppUser,
  toRow,
  fromRow,
  type AppUser,
} from '../lib/supabase';
import { apiUrl } from '../lib/apiBase';
import { createAccountGuard } from '../lib/accountScope';
import { authRedirectOrigin, shouldMarkProfileLoadingAfterAuth } from '../lib/authHelpers';
import { clearAllOfflineData } from '../lib/offlineDb';
import { clearSignedInStorage } from '../lib/signOutCleanup';
import { isMissingChildAgesColumn } from '../lib/childAges';
import { DEFAULT_MARKET_ID } from '../data/nigerianCatalog';
import { useTheme } from './ThemeContext';
import type { ThemeId, UserProfile } from '../types/chowkart';

interface AuthContextValue {
  user: AppUser | null;
  profile: UserProfile | null;
  isGuest: boolean;
  isAdmin: boolean;
  authReady: boolean;
  profileLoading: boolean;
  profileError: string | null;
  reloadProfile: () => Promise<void>;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  /** Resolves to true when the user must confirm their email before signing in. */
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<{ needsEmailConfirmation: boolean }>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  /** True after the user opened a password-reset link from their email. */
  passwordRecovery: boolean;
  resendVerificationEmail: () => Promise<void>;
  resendConfirmationForEmail: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  saveUserProfile: (patch: Partial<UserProfile>) => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const GUEST_PROFILE_KEY = 'chowkart_guest_profile';

export function buildDefaultProfile(
  uid: string,
  fullName: string,
  email: string,
  theme: ThemeId,
  customThemeColor?: string | null
): UserProfile {
  return {
    uid,
    fullName: fullName.trim().slice(0, 100) || 'ChowKart Shopper',
    email: email.trim().slice(0, 160),
    themePreference: theme,
    customThemeColor: theme === 'custom' ? customThemeColor || '#0D6E4E' : null,
    locationState: 'Lagos',
    locationCity: 'Lagos',
    locationArea: 'Ikeja / Ojodu / Berger',
    preferredMarketId: DEFAULT_MARKET_ID,
    preferredMarketName: 'Mile 12 International Market',
    householdAdults: 1,
    householdChildren: 0,
    defaultBudgetNgn: 18000,
    defaultDurationDays: 7,
    defaultSelectedDays: [],
    pantryItems: ['Seasoning Cubes & Salt Pack'],
    allergies: [],
    dislikes: [],
    dietType: 'none',
    homeCuisines: [],
    includeHomeCuisines: false,
    healthConditions: [],
    foodNotes: '',
    onboardingCompleted: false,
    deletionRequested: false,
  };
}

const AuthContext = createContext<AuthContextValue | null>(null);

const PROFILE_KEYS: Array<keyof UserProfile> = [
  'fullName',
  'email',
  'themePreference',
  'customThemeColor',
  'locationState',
  'locationCity',
  'locationArea',
  'preferredMarketId',
  'preferredMarketName',
  'householdAdults',
  'householdChildren',
  'householdChildAges',
  'defaultBudgetNgn',
  'defaultDurationDays',
  'defaultSelectedDays',
  'pantryItems',
  'allergies',
  'dislikes',
  'dietType',
  'homeCuisines',
  'includeHomeCuisines',
  'healthConditions',
  'defaultCookingStyle',
  'foodNotes',
  'onboardingCompleted',
  'deletionRequested',
];

function profileFromRow(row: Record<string, unknown>): UserProfile {
  const { id, ...rest } = fromRow<UserProfile & { id: string }>(row);
  return { ...rest, uid: id };
}

function cleanProfilePatch(patch: Partial<UserProfile>): Partial<UserProfile> {
  const clean: Partial<UserProfile> = {};
  for (const k of PROFILE_KEYS) {
    if (patch[k] !== undefined) (clean as Record<string, unknown>)[k] = patch[k];
  }
  return clean;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { theme, customColor, setTheme, setCustomTheme } = useTheme();
  const [user, setUser] = useState<AppUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('chowkart_guest_mode') === 'true';
    } catch {
      return false;
    }
  });
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordRecovery, setPasswordRecovery] = useState(false);

  // Keep the latest theme in a ref so loading a profile doesn't re-run auth effects.
  const themeRef = useRef({ theme, customColor });
  themeRef.current = { theme, customColor };

  // Monotonic guard preventing stale background profile/admin loads or rollbacks
  // from a previous account from overwriting the active account's state.
  const authGuardRef = useRef(createAccountGuard(isGuest ? 'guest' : null));
  const loadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelScheduledProfileLoad = useCallback(() => {
    if (loadTimerRef.current !== null) {
      clearTimeout(loadTimerRef.current);
      loadTimerRef.current = null;
    }
  }, []);

  const applyTheme = useCallback(
    (p: Pick<UserProfile, 'themePreference' | 'customThemeColor'>) => {
      if (p.themePreference === 'custom' && p.customThemeColor) setCustomTheme(p.customThemeColor);
      else if (p.themePreference && p.themePreference !== 'custom') setTheme(p.themePreference);
    },
    [setTheme, setCustomTheme]
  );

  useEffect(() => {
    if (isGuest && !user) {
      if (authGuardRef.current.currentScope() !== 'guest') {
        authGuardRef.current.setScope('guest');
      }
      const { theme: t, customColor: c } = themeRef.current;
      try {
        const raw = localStorage.getItem(GUEST_PROFILE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as UserProfile;
          if (parsed && parsed.uid === 'guest') {
            setProfile(parsed);
            applyTheme(parsed);
          } else {
            setProfile(buildDefaultProfile('guest', 'Guest Preview', '', t, c));
          }
        } else {
          setProfile(buildDefaultProfile('guest', 'Guest Preview', '', t, c));
        }
      } catch {
        setProfile(buildDefaultProfile('guest', 'Guest Preview', '', t, c));
      }
      setIsAdmin(false);
      setProfileError(null);
      setProfileLoading(false);
    }
  }, [isGuest, user, applyTheme]);

  /** Load (or, if the sign-up trigger hasn't run yet, create) the user's profile. */
  const loadProfile = useCallback(
    async (appUser: AppUser) => {
      const ticket = authGuardRef.current.beginLoad(appUser.uid);
      if (!authGuardRef.current.isLatestLoad(ticket)) return;

      setProfileLoading(true);
      setProfileError(null);
      try {
        const [{ data: row, error }, { data: adminRow }] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', appUser.uid).maybeSingle(),
          supabase.from('admins').select('user_id').eq('user_id', appUser.uid).maybeSingle(),
        ]);
        // Abort if the user switched accounts or logged out while requests were in flight.
        if (!authGuardRef.current.isLatestLoad(ticket)) return;

        setIsAdmin(Boolean(adminRow));
        throwDbError(error, 'read', 'profiles');

        if (row) {
          const loaded = profileFromRow(row);
          if (loaded.uid !== appUser.uid || !authGuardRef.current.isLatestLoad(ticket)) return;
          setProfile(loaded);
          setProfileError(null);
          applyTheme(loaded);
          return;
        }

        const { theme: t, customColor: c } = themeRef.current;
        const initial = buildDefaultProfile(
          appUser.uid,
          appUser.displayName || appUser.email?.split('@')[0] || 'ChowKart Shopper',
          appUser.email || '',
          t,
          c
        );
        const { error: insertError } = await supabase
          .from('profiles')
          .upsert(toRow({ ...initial, id: initial.uid }, ['uid']), { onConflict: 'id', ignoreDuplicates: true });
        if (!authGuardRef.current.isLatestLoad(ticket)) return;
        throwDbError(insertError, 'create', 'profiles');
        setProfile(initial);
        setProfileError(null);
      } catch (err) {
        if (authGuardRef.current.isLatestLoad(ticket)) {
          console.error(err);
          setProfileError(
            err instanceof Error ? err.message : 'Could not load your saved profile right now.'
          );
        }
      } finally {
        if (authGuardRef.current.isLatestLoad(ticket)) {
          setProfileLoading(false);
          setAuthReady(true);
        }
      }
    },
    [applyTheme]
  );

  useEffect(() => {
    if (!supabaseConfigured) {
      setAuthReady(true);
      setProfileLoading(false);
      return;
    }

    let disposed = false;
    let currentUid: string | null = null;

    const handleSession = (sessionUser: import('@supabase/supabase-js').User | null) => {
      if (disposed) return;

      if (!sessionUser) {
        cancelScheduledProfileLoad();
        currentUid = null;
        let guest = false;
        try {
          guest = sessionStorage.getItem('chowkart_guest_mode') === 'true';
        } catch {
          // ignore
        }
        authGuardRef.current.setScope(guest ? 'guest' : null);
        setUser(null);
        setIsAdmin(false);
        setPasswordRecovery(false);
        setProfileError(null);
        if (!guest) setProfile(null);
        setAuthReady(true);
        setProfileLoading(false);
        return;
      }

      const appUser = toAppUser(sessionUser);
      const switchedAccount = currentUid !== appUser.uid;
      if (switchedAccount) {
        cancelScheduledProfileLoad();
        currentUid = appUser.uid;
        // Immediately invalidate previous account requests and clear previous profile/admin state.
        authGuardRef.current.setScope(appUser.uid);
        setProfile(null);
        setProfileError(null);
        setIsAdmin(false);
        setProfileLoading(true);
      }

      setUser(appUser);
      setIsGuest(false);
      try {
        sessionStorage.removeItem('chowkart_guest_mode');
      } catch {
        // ignore
      }

      // Token refreshes fire this too; only reload the profile for a new user.
      if (switchedAccount) {
        // Run outside the auth callback (Supabase advises against awaiting in it).
        loadTimerRef.current = setTimeout(() => {
          loadTimerRef.current = null;
          if (!disposed) void loadProfile(appUser);
        }, 0);
      }
    };

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      handleSession(session?.user ?? null);
    });

    return () => {
      disposed = true;
      cancelScheduledProfileLoad();
      sub.subscription.unsubscribe();
    };
  }, [loadProfile, cancelScheduledProfileLoad]);

  const enterGuestMode = useCallback(() => {
    cancelScheduledProfileLoad();
    authGuardRef.current.setScope('guest');
    setIsAdmin(false);
    setIsGuest(true);
    setProfileLoading(false);
    try {
      sessionStorage.setItem('chowkart_guest_mode', 'true');
    } catch {
      // ignore
    }
    const { theme: t, customColor: c } = themeRef.current;
    let nextProfile: UserProfile | null = null;
    try {
      const raw = localStorage.getItem(GUEST_PROFILE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UserProfile;
        if (parsed && parsed.uid === 'guest') nextProfile = parsed;
      }
    } catch {
      // ignore
    }
    if (!nextProfile) {
      nextProfile = buildDefaultProfile('guest', 'Guest Preview', '', t, c);
      try {
        localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(nextProfile));
      } catch {
        // ignore
      }
    }
    setProfile(nextProfile);
  }, [cancelScheduledProfileLoad]);

  const exitGuestMode = useCallback(() => {
    cancelScheduledProfileLoad();
    authGuardRef.current.setScope(null);
    setIsGuest(false);
    setProfile(null);
    setIsAdmin(false);
    setProfileLoading(false);
    try {
      sessionStorage.removeItem('chowkart_guest_mode');
    } catch {
      // ignore
    }
  }, [cancelScheduledProfileLoad]);

  const registerWithEmail = useCallback(
    async (fullName: string, email: string, password: string) => {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${authRedirectOrigin()}/`,
          data: {
            full_name: fullName.trim().slice(0, 100),
            theme_preference: theme,
            custom_theme_color: theme === 'custom' ? customColor : null,
          },
        },
      });
      if (error) throw error;
      if (data.session && data.user && shouldMarkProfileLoadingAfterAuth(authGuardRef.current.currentScope(), data.user.id)) {
        setProfile(null);
        setProfileError(null);
        setProfileLoading(true);
      }
      // No session means Supabase is waiting for the user to confirm their email.
      return { needsEmailConfirmation: !data.session };
    },
    [theme, customColor]
  );

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
    if (data.user && shouldMarkProfileLoadingAfterAuth(authGuardRef.current.currentScope(), data.user.id)) {
      // Only set loading if onAuthStateChange has not already transitioned the
      // guard to this user — otherwise we could clobber an already-loaded profile.
      setProfile(null);
      setProfileError(null);
      setProfileLoading(true);
    }
  }, []);

  const reloadProfile = useCallback(async () => {
    if (!user) return;
    await loadProfile(user);
  }, [loadProfile, user]);

  const loginWithGoogle = useCallback(async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/` },
    });
    if (error) throw error;
  }, []);

  const sendResetEmail = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${authRedirectOrigin()}/reset-password`,
    });
    if (error) throw error;
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    setPasswordRecovery(false);
  }, []);

  const resendConfirmationForEmail = useCallback(async (email: string) => {
    const cleaned = email.trim();
    if (!cleaned) throw new Error('Enter your email address first.');
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: cleaned,
      options: { emailRedirectTo: `${authRedirectOrigin()}/` },
    });
    if (error) throw error;
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!user?.email) return;
    await resendConfirmationForEmail(user.email);
  }, [resendConfirmationForEmail, user]);

  const logout = useCallback(async () => {
    cancelScheduledProfileLoad();
    authGuardRef.current.setScope(null);
    setIsGuest(false);
    setUser(null);
    setProfile(null);
    setProfileError(null);
    setIsAdmin(false);
    setPasswordRecovery(false);
    setProfileLoading(false);
    try {
      sessionStorage.removeItem('chowkart_guest_mode');
    } catch {
      // ignore
    }
    // Always end the session, even when the app's user state is already empty
    // (it can be, mid-onboarding), and even when the server call fails: a
    // stored token must never survive a sign-out on a shared device.
    try {
      const { error } = await supabase.auth.signOut();
      if (error) await supabase.auth.signOut({ scope: 'local' });
    } catch {
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // fall through to the manual clean-up below
      }
    }
    clearSignedInStorage();
    await clearAllOfflineData();
  }, [cancelScheduledProfileLoad]);

  const saveUserProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      const ticket = authGuardRef.current.captureAccount();
      applyTheme({
        themePreference: patch.themePreference as ThemeId,
        customThemeColor: patch.customThemeColor,
      });

      if (isGuest || !user) {
        if (!authGuardRef.current.isSameAccount(ticket)) return;
        const { theme: t, customColor: c } = themeRef.current;
        setProfile((prev) => {
          const next = {
            ...(prev || buildDefaultProfile('guest', 'Guest Preview', '', t, c)),
            ...patch,
          };
          try {
            localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
        return;
      }

      if (ticket.scope !== user.uid) return;
      if (profileLoading || !profile || profile.uid !== user.uid) {
        throw new Error('Your profile is still loading. Please wait a moment and try again.');
      }
      const clean = cleanProfilePatch(patch);
      // Show the change straight away; roll back only if still on the same account.
      let previous: UserProfile | null = null;
      setProfile((prev) => {
        previous = prev;
        return prev && prev.uid === user.uid ? { ...prev, ...clean } : prev;
      });
      let res = await supabase.from('profiles').update(toRow(clean)).eq('id', user.uid).select('id');
      // Until the child-ages column exists, save everything else rather than failing the whole form.
      if (res.error && clean.householdChildAges !== undefined && isMissingChildAgesColumn(res.error)) {
        const rest: Partial<UserProfile> = { ...clean };
        delete rest.householdChildAges;
        res = await supabase.from('profiles').update(toRow(rest)).eq('id', user.uid).select('id');
      }
      try {
        assertDbMutation(res, 'update', 'profiles', { exactRows: 1 });
      } catch (err) {
        if (authGuardRef.current.isSameAccount(ticket)) {
          setProfile(previous);
        }
        throw err;
      }
    },
    [applyTheme, isGuest, profile, profileLoading, user]
  );

  const getIdToken = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  }, []);

  const deleteAccount = useCallback(async () => {
    if (!user || isGuest) {
      throw new Error('Sign in with an email account to delete it.');
    }
    const token = await getIdToken();
    if (!token) {
      throw new Error('Your session expired. Sign in again and retry deleting your account.');
    }
    const res = await fetch(apiUrl('/api/account/delete'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const payload = (await res.json().catch(() => ({}))) as { message?: string };
    if (!res.ok) {
      throw new Error(payload.message || 'Could not delete your account right now.');
    }
    await clearAllOfflineData();
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith('chowkart_')) localStorage.removeItem(k);
      }
      sessionStorage.removeItem('chowkart_guest_mode');
    } catch {
      // ignore storage errors
    }
    await logout();
  }, [getIdToken, isGuest, logout, user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isGuest,
        isAdmin,
        authReady,
        profileLoading,
        profileError,
        reloadProfile,
        enterGuestMode,
        exitGuestMode,
        registerWithEmail,
        loginWithEmail,
        loginWithGoogle,
        sendResetEmail,
        updatePassword,
        passwordRecovery,
        resendVerificationEmail,
        resendConfirmationForEmail,
        logout,
        deleteAccount,
        saveUserProfile,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
