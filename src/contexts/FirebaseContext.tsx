import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  type User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import type { AccessState, RegistrationRecord, SuperAdminRecord } from '../types/ecu';
import {
  canCreateSuperAdminAccounts,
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
import {
  subscribeToOwnSuperAdminRecord,
  syncOrClaimSuperAdminOnSignIn,
} from '../services/superAdminService';

interface FirebaseContextValue {
  authReady: boolean;
  user: User | null;
  authError: string | null;
  signingIn: boolean;
  isSuperAdmin: boolean;
  canCreateSuperAdmins: boolean;
  superAdminRecord: SuperAdminRecord | null;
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

  const [superAdminRecord, setSuperAdminRecord] = useState<SuperAdminRecord | null>(null);
  const [registration, setRegistration] = useState<RegistrationRecord | null>(null);
  const [registrationReady, setRegistrationReady] = useState(false);
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const isSuperAdmin = useMemo(
    () => Boolean(user && isSuperAdminUser(user.email, user.emailVerified, superAdminRecord)),
    [user, superAdminRecord]
  );

  const canCreateSuperAdmins = useMemo(
    () =>
      Boolean(
        user && canCreateSuperAdminAccounts(user.email, user.emailVerified, superAdminRecord)
      ),
    [user, superAdminRecord]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setRegistrationError(null);

      if (!nextUser || !nextUser.emailVerified) {
        setSuperAdminRecord(null);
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
        const adminRec = await syncOrClaimSuperAdminOnSignIn(nextUser);
        setSuperAdminRecord(adminRec);
      } catch (err) {
        console.error('Super Admin claim/check error:', err);
        setSuperAdminRecord(null);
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

  // Single lightweight real-time listeners on the signed-in user's registration & superAdmin docs
  useEffect(() => {
    const uid = user?.uid;
    if (!authReady || !uid || !user?.emailVerified) return;

    const unsubReg = subscribeToOwnRegistration(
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

    const unsubAdmin = subscribeToOwnSuperAdminRecord(
      uid,
      (record) => {
        setSuperAdminRecord(record);
      },
      (err) => {
        console.error('Super Admin role listener error:', err);
      }
    );

    return () => {
      unsubReg();
      unsubAdmin();
    };
  }, [authReady, user?.uid, user?.emailVerified]);

  const accessState = useMemo(
    () =>
      evaluateWorkspaceAccess({
        isAuthenticated: Boolean(user),
        emailVerified: Boolean(user?.emailVerified),
        isSuperAdmin,
        canCreateSuperAdmins,
        registration,
        nowMs,
      }),
    [user, isSuperAdmin, canCreateSuperAdmins, registration, nowMs]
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
      setSuperAdminRecord(null);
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
      const [nextReg, nextAdmin] = await Promise.all([
        fetchOwnRegistration(user.uid),
        syncOrClaimSuperAdminOnSignIn(user),
      ]);
      setRegistration(nextReg);
      setSuperAdminRecord(nextAdmin);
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
        canCreateSuperAdmins,
        superAdminRecord,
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
