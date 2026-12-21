import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  type User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import type { AccessState, RegistrationRecord } from '../types/ecu';
import {
  evaluateWorkspaceAccess,
  isSuperAdminUser,
} from '../utils/accessControl';
import { auth, googleProvider, testConnection } from '../services/firebase';
import { ensureUserProfile } from '../services/cloudSyncService';
import {
  ensureRegistrationTrialRecord,
  fetchOwnRegistration,
  submitRegistrationPin,
  subscribeToOwnRegistration,
} from '../services/registrationService';

interface FirebaseContextValue {
  authReady: boolean;
  user: User | null;
  authError: string | null;
  signingIn: boolean;
  isSuperAdmin: boolean;
  registration: RegistrationRecord | null;
  registrationReady: boolean;
  registrationError: string | null;
  accessState: AccessState;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  refreshRegistration: () => Promise<void>;
  submitPinRegistration: (params: {
    displayName: string;
    workshopName: string;
    pin: string;
  }) => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [registration, setRegistration] = useState<RegistrationRecord | null>(null);
  const [registrationReady, setRegistrationReady] = useState(false);
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isSuperAdmin = useMemo(
    () => Boolean(user && isSuperAdminUser(user.email, user.emailVerified)),
    [user]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setRegistrationError(null);

      if (!nextUser || !nextUser.emailVerified) {
        setRegistration(null);
        setRegistrationReady(true);
        return;
      }

      setRegistrationReady(false);
      void testConnection();
      try {
        await ensureUserProfile(nextUser);
      } catch (err) {
        console.error('Failed to sync user profile:', err);
      }

      try {
        const record = await ensureRegistrationTrialRecord(nextUser);
        if (record) setRegistration(record);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to initialize your registration record.';
        setRegistrationError(msg);
      } finally {
        setRegistrationReady(true);
      }
    });
    return unsubscribe;
  }, []);

  // Single lightweight real-time listener on the signed-in user's registration doc for instant unlock
  useEffect(() => {
    const uid = user?.uid;
    if (!authReady || !uid || !user?.emailVerified) return;

    const unsubscribe = subscribeToOwnRegistration(
      uid,
      (record) => {
        if (record) {
          setRegistration(record);
          setRegistrationError(null);
          setRegistrationReady(true);
        }
      },
      (err) => {
        console.error('Registration listener error:', err);
        setRegistrationError('Live approval check unavailable. Use Refresh Status to retry.');
      }
    );

    return unsubscribe;
  }, [authReady, user?.uid, user?.emailVerified]);

  const accessState = useMemo(
    () =>
      evaluateWorkspaceAccess({
        isAuthenticated: Boolean(user),
        emailVerified: Boolean(user?.emailVerified),
        isSuperAdmin,
        registration,
        nowMs,
      }),
    [user, isSuperAdmin, registration, nowMs]
  );

  // Tick once per second in React memory ONLY while a trial countdown is active
  useEffect(() => {
    if (accessState.mode !== 'trial-active') return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [accessState.mode]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setNowMs(Date.now());
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google Sign-In could not be completed.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    try {
      await signOut(auth);
      setRegistration(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-Out failed.';
      setAuthError(msg);
    }
  }, []);

  const refreshRegistration = useCallback(async () => {
    if (!user?.uid || !user.emailVerified) return;
    setRegistrationError(null);
    try {
      const next = await fetchOwnRegistration(user.uid);
      setRegistration(next);
      setNowMs(Date.now());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not refresh approval status.';
      setRegistrationError(msg);
    }
  }, [user]);

  const submitPinRegistration = useCallback(
    async (params: { displayName: string; workshopName: string; pin: string }) => {
      if (!user || !user.emailVerified) {
        throw new Error('Sign in with a verified Google account before submitting your 8-digit PIN.');
      }
      setRegistrationError(null);
      await submitRegistrationPin({
        user,
        displayName: params.displayName,
        workshopName: params.workshopName,
        pin: params.pin,
      });
      const updated = await fetchOwnRegistration(user.uid);
      if (updated) setRegistration(updated);
      setNowMs(Date.now());
    },
    [user]
  );

  return (
    <FirebaseContext.Provider
      value={{
        authReady,
        user,
        authError,
        signingIn,
        isSuperAdmin,
        registration,
        registrationReady,
        registrationError,
        accessState,
        signInWithGoogle,
        signOutUser,
        refreshRegistration,
        submitPinRegistration,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};

export function useFirebaseAuth(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebaseAuth must be used inside FirebaseProvider.');
  }
  return ctx;
}
