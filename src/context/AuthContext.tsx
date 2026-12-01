import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase, supabaseConfigured, throwDbError, toAppUser, toRow, fromRow, type AppUser } from '../lib/supabase';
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
  logout: () => Promise<void>;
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
    pantryItems: ['Seasoning Cubes & Salt Pack'],
    allergies: [],
    dislikes: [],
    dietType: 'none',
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
  'defaultBudgetNgn',
  'defaultDurationDays',
  'pantryItems',
  'allergies',
  'dislikes',
  'dietType',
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
  const [passwordRecovery, setPasswordRecovery] = useState(false);

  // Keep the latest theme in a ref so loading a profile doesn't re-run auth effects.
  const themeRef = useRef({ theme, customColor });
  themeRef.current = { theme, customColor };

  const applyTheme = useCallback(
    (p: Pick<UserProfile, 'themePreference' | 'customThemeColor'>) => {
      if (p.themePreference === 'custom' && p.customThemeColor) setCustomTheme(p.customThemeColor);
      else if (p.themePreference && p.themePreference !== 'custom') setTheme(p.themePreference);
    },
    [setTheme, setCustomTheme]
  );

  useEffect(() => {
    if (isGuest && !user) {
      try {
        const raw = localStorage.getItem(GUEST_PROFILE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as UserProfile;
          setProfile(parsed);
          applyTheme(parsed);
        } else {
          setProfile(buildDefaultProfile('guest', 'Guest Preview', '', theme, customColor));
        }
      } catch {
        setProfile(buildDefaultProfile('guest', 'Guest Preview', '', theme, customColor));
      }
      setProfileLoading(false);
    }
  }, [isGuest, user, applyTheme, theme, customColor]);

  /** Load (or, if the sign-up trigger hasn't run yet, create) the user's profile. */
  const loadProfile = useCallback(
    async (appUser: AppUser) => {
      setProfileLoading(true);
      try {
        const [{ data: row, error }, { data: adminRow }] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', appUser.uid).maybeSingle(),
          supabase.from('admins').select('user_id').eq('user_id', appUser.uid).maybeSingle(),
        ]);
        setIsAdmin(Boolean(adminRow));
        throwDbError(error, 'read', 'profiles');

        if (row) {
          const loaded = profileFromRow(row);
          setProfile(loaded);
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
        throwDbError(insertError, 'create', 'profiles');
        setProfile(initial);
      } catch (err) {
        console.error(err);
      } finally {
        setProfileLoading(false);
        setAuthReady(true);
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

    let currentUid: string | null = null;

    const handleSession = (sessionUser: import('@supabase/supabase-js').User | null) => {
      if (!sessionUser) {
        currentUid = null;
        setUser(null);
        setIsAdmin(false);
        let guest = false;
        try {
          guest = sessionStorage.getItem('chowkart_guest_mode') === 'true';
        } catch {
          // ignore
        }
        if (!guest) setProfile(null);
        setAuthReady(true);
        setProfileLoading(false);
        return;
      }

      const appUser = toAppUser(sessionUser);
      setUser(appUser);
      setIsGuest(false);
      try {
        sessionStorage.removeItem('chowkart_guest_mode');
      } catch {
        // ignore
      }
      // Token refreshes fire this too; only reload the profile for a new user.
      if (currentUid !== appUser.uid) {
        currentUid = appUser.uid;
        // Run outside the auth callback (Supabase advises against awaiting in it).
        setTimeout(() => void loadProfile(appUser), 0);
      }
    };

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      handleSession(session?.user ?? null);
    });

    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const enterGuestMode = useCallback(() => {
    setIsGuest(true);
    try {
      sessionStorage.setItem('chowkart_guest_mode', 'true');
    } catch {
      // ignore
    }
    const initial = buildDefaultProfile('guest', 'Guest Preview', '', theme, customColor);
    setProfile(initial);
    try {
      localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(initial));
    } catch {
      // ignore
    }
  }, [theme, customColor]);

  const exitGuestMode = useCallback(() => {
    setIsGuest(false);
    setProfile(null);
    try {
      sessionStorage.removeItem('chowkart_guest_mode');
    } catch {
      // ignore
    }
  }, []);

  const registerWithEmail = useCallback(
    async (fullName: string, email: string, password: string) => {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/`,
          data: {
            full_name: fullName.trim().slice(0, 100),
            theme_preference: theme,
            custom_theme_color: theme === 'custom' ? customColor : null,
          },
        },
      });
      if (error) throw error;
      // No session means Supabase is waiting for the user to confirm their email.
      return { needsEmailConfirmation: !data.session };
    },
    [theme, customColor]
  );

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw error;
  }, []);

  const loginWithGoogle = useCallback(async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/` },
    });
    if (error) throw error;
  }, []);

  const sendResetEmail = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    setPasswordRecovery(false);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!user?.email) return;
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: user.email,
      options: { emailRedirectTo: `${window.location.origin}/` },
    });
    if (error) throw error;
  }, [user]);

  const logout = useCallback(async () => {
    setIsGuest(false);
    try {
      sessionStorage.removeItem('chowkart_guest_mode');
    } catch {
      // ignore
    }
    if (user) await supabase.auth.signOut();
    setProfile(null);
  }, [user]);

  const saveUserProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      applyTheme({
        themePreference: patch.themePreference as ThemeId,
        customThemeColor: patch.customThemeColor,
      });

      if (isGuest || !user) {
        setProfile((prev) => {
          const next = {
            ...(prev || buildDefaultProfile('guest', 'Guest Preview', '', theme, customColor)),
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

      const clean = cleanProfilePatch(patch);
      // Show the change straight away; roll back if the save fails.
      let previous: UserProfile | null = null;
      setProfile((prev) => {
        previous = prev;
        return prev ? { ...prev, ...clean } : prev;
      });
      const { error } = await supabase.from('profiles').update(toRow(clean)).eq('id', user.uid);
      if (error) {
        setProfile(previous);
        throwDbError(error, 'update', 'profiles');
      }
    },
    [applyTheme, isGuest, theme, customColor, user]
  );

  const getIdToken = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isGuest,
        isAdmin,
        authReady,
        profileLoading,
        enterGuestMode,
        exitGuestMode,
        registerWithEmail,
        loginWithEmail,
        loginWithGoogle,
        sendResetEmail,
        updatePassword,
        passwordRecovery,
        resendVerificationEmail,
        logout,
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
