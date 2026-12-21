import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import type { RegistrationRecord, RegistrationStatus } from '../types/ecu';
import {
  ONE_HOUR_MS,
  getPinLast4,
  hashRegistrationPin,
  isValidRegistrationPin,
} from '../utils/accessControl';
import { OperationType, auth, db, handleFirestoreError } from './firebase';

const MAX_EXTRA_TRIAL_MS = 7 * 24 * 60 * 60 * 1000;

function clamp(raw: string | undefined, maxLen: number, fallback = ''): string {
  const val = (raw ?? fallback).trim();
  if (!val && fallback) return fallback.slice(0, maxLen);
  return val.slice(0, maxLen);
}

function toMillis(val: unknown): number | null {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof val.toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return null;
}

export function mapRegistrationDoc(data: DocumentData): RegistrationRecord {
  const statusRaw = String(data.status ?? 'trial');
  const status: RegistrationStatus =
    statusRaw === 'pending' ||
    statusRaw === 'approved' ||
    statusRaw === 'rejected' ||
    statusRaw === 'revoked'
      ? statusRaw
      : 'trial';

  return {
    ownerId: String(data.ownerId ?? ''),
    email: String(data.email ?? ''),
    displayName: String(data.displayName ?? 'RAMTi Engineer'),
    workshopName: String(data.workshopName ?? ''),
    status,
    pinHash: typeof data.pinHash === 'string' ? data.pinHash : undefined,
    pinLast4: typeof data.pinLast4 === 'string' ? data.pinLast4 : undefined,
    trialStartedAtMs: toMillis(data.trialStartedAt),
    extraTrialMs:
      typeof data.extraTrialMs === 'number' && Number.isFinite(data.extraTrialMs)
        ? data.extraTrialMs
        : 0,
    updatedAtMs: toMillis(data.updatedAt),
    reviewedAtMs: toMillis(data.reviewedAt),
    reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
    reviewNote: typeof data.reviewNote === 'string' ? data.reviewNote : undefined,
  };
}

export async function ensureRegistrationTrialRecord(user: User): Promise<RegistrationRecord | null> {
  if (!user.uid || !user.email || !user.emailVerified) return null;
  const path = `registrations/${user.uid}`;
  const ref = doc(db, path);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const displayName = clamp(
        user.displayName || user.email.split('@')[0],
        120,
        'RAMTi Engineer'
      );
      await setDoc(ref, {
        ownerId: user.uid,
        email: clamp(user.email, 254),
        displayName,
        workshopName: '',
        status: 'trial',
        trialStartedAt: serverTimestamp(),
        extraTrialMs: 0,
        updatedAt: serverTimestamp(),
      });
      const createdSnap = await getDoc(ref);
      return createdSnap.exists() ? mapRegistrationDoc(createdSnap.data()) : null;
    }
    return mapRegistrationDoc(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchOwnRegistration(userId: string): Promise<RegistrationRecord | null> {
  const path = `registrations/${userId}`;
  const ref = doc(db, path);
  try {
    const snap = await getDoc(ref);
    return snap.exists() ? mapRegistrationDoc(snap.data()) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeToOwnRegistration(
  userId: string,
  onData: (record: RegistrationRecord | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `registrations/${userId}`;
  const ref = doc(db, path);
  return onSnapshot(
    ref,
    (snap) => {
      onData(snap.exists() ? mapRegistrationDoc(snap.data()) : null);
    },
    (error) => {
      onError(error);
    }
  );
}

export async function submitRegistrationPin(params: {
  user: User;
  displayName: string;
  workshopName: string;
  pin: string;
}): Promise<void> {
  const { user, displayName, workshopName, pin } = params;
  if (!user.uid || !user.email || !user.emailVerified) {
    throw new Error('Please sign in with a verified Google account first.');
  }
  if (!isValidRegistrationPin(pin)) {
    throw new Error('Registration PIN must be exactly 8 numeric digits.');
  }

  const path = `registrations/${user.uid}`;
  const ref = doc(db, path);
  const pinHash = await hashRegistrationPin(user.uid, pin);
  const pinLast4 = getPinLast4(pin);
  const safeName = clamp(displayName || user.displayName || user.email.split('@')[0], 120, 'RAMTi Engineer');
  const safeWorkshop = clamp(workshopName, 120);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        email: clamp(user.email, 254),
        displayName: safeName,
        workshopName: safeWorkshop,
        status: 'pending',
        pinHash,
        pinLast4,
        trialStartedAt: serverTimestamp(),
        extraTrialMs: 0,
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = mapRegistrationDoc(snap.data());
      if (existing.status === 'approved') {
        throw new Error('This account is already approved.');
      }
      if (existing.status === 'rejected' || existing.status === 'revoked') {
        throw new Error('Please contact the Super Admin to review your registration status.');
      }
      await updateDoc(ref, {
        displayName: safeName,
        workshopName: safeWorkshop,
        pinHash,
        pinLast4,
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (error instanceof Error && (
      error.message.includes('already approved') ||
      error.message.includes('contact the Super Admin')
    )) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listRegistrationsForAdmin(): Promise<RegistrationRecord[]> {
  const path = 'registrations';
  try {
    const q = query(
      collection(db, path),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapRegistrationDoc(d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function applyAdminDecision(params: {
  targetUserId: string;
  adminEmail: string;
  nextStatus: RegistrationStatus;
  extraTrialMs: number;
  reviewNote?: string;
}): Promise<void> {
  const { targetUserId, adminEmail, nextStatus, extraTrialMs, reviewNote } = params;
  const reviewerEmail = clamp(auth.currentUser?.email || adminEmail, 254);
  if (!reviewerEmail) {
    throw new Error('Verified Super Admin email session is required to review registrations.');
  }
  const path = `registrations/${targetUserId}`;
  const ref = doc(db, path);
  const clampedExtra = Math.max(0, Math.min(MAX_EXTRA_TRIAL_MS, Math.floor(extraTrialMs)));

  try {
    await updateDoc(ref, {
      status: nextStatus,
      extraTrialMs: clampedExtra,
      reviewedAt: serverTimestamp(),
      reviewedBy: reviewerEmail,
      reviewNote: clamp(reviewNote, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function extendTrialOneHourByAdmin(params: {
  target: RegistrationRecord;
  adminEmail: string;
}): Promise<void> {
  const nextExtra = params.target.extraTrialMs + ONE_HOUR_MS;
  await applyAdminDecision({
    targetUserId: params.target.ownerId,
    adminEmail: params.adminEmail,
    nextStatus: params.target.status === 'approved' ? 'approved' : params.target.status,
    extraTrialMs: nextExtra,
    reviewNote: `Extended free trial by +1 hour (${Math.round(nextExtra / ONE_HOUR_MS)}h total extra).`,
  });
}
