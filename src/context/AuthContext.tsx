import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { DEFAULT_MARKET_ID } from '../data/nigerianCatalog';
import { useTheme } from './ThemeContext';
import type { ThemeId, UserProfile } from '../types/chowkart';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  isGuest: boolean;
  isAdmin: boolean;
  authReady: boolean;
  profileLoading: boolean;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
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

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { theme, customColor, setTheme, setCustomTheme } = useTheme();
  const [user, setUser] = useState<User | null>(null);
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

  useEffect(() => {
    if (isGuest && !user) {
      try {
        const raw = localStorage.getItem(GUEST_PROFILE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as UserProfile;
          setProfile(parsed);
          if (parsed.themePreference === 'custom' && parsed.customThemeColor) {
            setCustomTheme(parsed.customThemeColor);
          } else if (parsed.themePreference) {
            setTheme(parsed.themePreference);
          }
        } else {
          setProfile(buildDefaultProfile('guest', 'Guest Preview', '', theme, customColor));
        }
      } catch {
        setProfile(buildDefaultProfile('guest', 'Guest Preview', '', theme, customColor));
      }
      setProfileLoading(false);
    }
  }, [isGuest, user, setTheme, setCustomTheme, theme, customColor]);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setUser(firebaseUser);

      if (!firebaseUser) {
        setIsAdmin(false);
        if (!isGuest) {
          setProfile(null);
        }
        setAuthReady(true);
        setProfileLoading(false);
        return;
      }

      setIsGuest(false);
      try {
        sessionStorage.removeItem('chowkart_guest_mode');
      } catch {
        // ignore
      }

      let adminFlag =
        firebaseUser.email?.toLowerCase() === ADMIN_EMAIL && Boolean(firebaseUser.emailVerified);
      if (!adminFlag) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
          adminFlag = adminSnap.exists();
        } catch {
          adminFlag = false;
        }
      }
      setIsAdmin(adminFlag);

      setProfileLoading(true);
      const userPath = `users/${firebaseUser.uid}`;
      const userRef = doc(db, 'users', firebaseUser.uid);

      unsubProfile = onSnapshot(
        userRef,
        async (snap) => {
          if (snap.exists()) {
            const data = snap.data() as UserProfile;
            setProfile(data);
            if (data.themePreference === 'custom' && data.customThemeColor) {
              setCustomTheme(data.customThemeColor);
            } else if (data.themePreference) {
              setTheme(data.themePreference);
            }
            setProfileLoading(false);
            setAuthReady(true);
          } else {
            const initial = buildDefaultProfile(
              firebaseUser.uid,
              firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'ChowKart Shopper',
              firebaseUser.email || '',
              theme,
              customColor
            );
            try {
              await setDoc(userRef, {
                ...initial,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              setProfile(initial);
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, userPath);
            } finally {
              setProfileLoading(false);
              setAuthReady(true);
            }
          }
        },
        (error) => {
          setProfileLoading(false);
          setAuthReady(true);
          handleFirestoreError(error, OperationType.GET, userPath);
        }
      );
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, [isGuest, setTheme, setCustomTheme, theme, customColor]);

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
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: fullName.trim() });
      const userRef = doc(db, 'users', cred.user.uid);
      const initial = buildDefaultProfile(cred.user.uid, fullName, email, theme, customColor);
      try {
        await setDoc(userRef, {
          ...initial,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${cred.user.uid}`);
      }
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // non-blocking verification email send
      }
    },
    [theme, customColor]
  );

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const loginWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const sendResetEmail = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const logout = useCallback(async () => {
    setIsGuest(false);
    try {
      sessionStorage.removeItem('chowkart_guest_mode');
    } catch {
      // ignore
    }
    if (auth.currentUser) {
      await signOut(auth);
    }
    setProfile(null);
  }, []);

  const saveUserProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      if (patch.themePreference === 'custom' && patch.customThemeColor) {
        setCustomTheme(patch.customThemeColor);
      } else if (patch.themePreference) {
        setTheme(patch.themePreference);
      }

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

      const cleanPatch: Record<string, unknown> = {};
      const allowedKeys: Array<keyof UserProfile> = [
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
      for (const k of allowedKeys) {
        if (patch[k] !== undefined) {
          cleanPatch[k] = patch[k];
        }
      }

      const userPath = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          ...cleanPatch,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, userPath);
      }
    },
    [isGuest, setTheme, setCustomTheme, theme, customColor, user]
  );

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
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
