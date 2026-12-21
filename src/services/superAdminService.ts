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
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  SuperAdminInviteRecord,
  SuperAdminInviteStatus,
  SuperAdminRecord,
  SuperAdminRoleStatus,
} from '../types/ecu';
import {
  SUPER_ADMIN_EMAIL,
  hashEmailForInviteId,
  isValidAdminEmail,
  normalizeEmail,
} from '../utils/accessControl';
import { OperationType, auth, db, handleFirestoreError } from './firebase';

const VALID_UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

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

export function mapSuperAdminDoc(data: DocumentData): SuperAdminRecord {
  const statusRaw = String(data.status ?? 'active');
  const status: SuperAdminRoleStatus = statusRaw === 'suspended' ? 'suspended' : 'active';
  return {
    ownerId: String(data.ownerId ?? ''),
    email: String(data.email ?? ''),
    displayName: String(data.displayName ?? 'Super Admin'),
    workshopName: String(data.workshopName ?? ''),
    role: 'super-admin',
    status,
    canCreateSuperAdmins: Boolean(data.canCreateSuperAdmins),
    grantedBy: String(data.grantedBy ?? ''),
    grantedByUid: String(data.grantedByUid ?? ''),
    inviteId: typeof data.inviteId === 'string' ? data.inviteId : undefined,
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export function mapSuperAdminInviteDoc(data: DocumentData): SuperAdminInviteRecord {
  const statusRaw = String(data.status ?? 'pending');
  const status: SuperAdminInviteStatus =
    statusRaw === 'claimed' || statusRaw === 'revoked' ? statusRaw : 'pending';
  return {
    inviteId: String(data.inviteId ?? ''),
    email: String(data.email ?? ''),
    displayName: String(data.displayName ?? 'Super Admin'),
    workshopName: String(data.workshopName ?? ''),
    status,
    canCreateSuperAdmins: Boolean(data.canCreateSuperAdmins),
    invitedBy: String(data.invitedBy ?? ''),
    invitedByUid: String(data.invitedByUid ?? ''),
    claimedUid: typeof data.claimedUid === 'string' ? data.claimedUid : undefined,
    claimedAtMs: toMillis(data.claimedAt),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export async function fetchOwnSuperAdminRecord(userId: string): Promise<SuperAdminRecord | null> {
  const path = `superAdmins/${userId}`;
  try {
    const snap = await getDoc(doc(db, path));
    return snap.exists() ? mapSuperAdminDoc(snap.data()) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeToOwnSuperAdminRecord(
  userId: string,
  onData: (record: SuperAdminRecord | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = `superAdmins/${userId}`;
  return onSnapshot(
    doc(db, path),
    (snap) => {
      onData(snap.exists() ? mapSuperAdminDoc(snap.data()) : null);
    },
    (error) => {
      onError(error);
    }
  );
}

/**
 * Checks whether the signed-in, verified user has an active SuperAdmin doc
 * or a pending SuperAdminInvite matching their exact email, atomically claiming it.
 */
export async function syncOrClaimSuperAdminOnSignIn(user: User): Promise<SuperAdminRecord | null> {
  if (!user.uid || !user.email || !user.emailVerified) return null;

  const existingAdmin = await fetchOwnSuperAdminRecord(user.uid);
  if (existingAdmin) return existingAdmin;

  const cleanEmail = normalizeEmail(user.email);
  if (cleanEmail === SUPER_ADMIN_EMAIL) {
    return null;
  }

  let inviteId = '';
  try {
    inviteId = await hashEmailForInviteId(cleanEmail);
  } catch {
    return null;
  }

  const invitePath = `superAdminInvites/${inviteId}`;
  const inviteRef = doc(db, invitePath);
  let inviteSnap;
  try {
    inviteSnap = await getDoc(inviteRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, invitePath);
  }

  if (!inviteSnap.exists()) return null;

  const invite = mapSuperAdminInviteDoc(inviteSnap.data());
  if (invite.status !== 'pending' || normalizeEmail(invite.email) !== cleanEmail) {
    return null;
  }

  const adminPath = `superAdmins/${user.uid}`;
  const adminRef = doc(db, adminPath);
  const safeDisplayName = clamp(
    user.displayName || invite.displayName || cleanEmail.split('@')[0],
    120,
    'Super Admin'
  );

  try {
    const batch = writeBatch(db);
    batch.update(inviteRef, {
      status: 'claimed',
      claimedUid: user.uid,
      claimedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(adminRef, {
      ownerId: user.uid,
      email: cleanEmail,
      displayName: safeDisplayName,
      workshopName: clamp(invite.workshopName, 120),
      role: 'super-admin',
      status: 'active',
      canCreateSuperAdmins: invite.canCreateSuperAdmins,
      grantedBy: invite.invitedBy,
      grantedByUid: invite.invitedByUid,
      inviteId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return await fetchOwnSuperAdminRecord(user.uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, adminPath);
  }
}

export async function listSuperAdminsForAdmin(): Promise<SuperAdminRecord[]> {
  const path = 'superAdmins';
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapSuperAdminDoc(d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listSuperAdminInvitesForAdmin(): Promise<SuperAdminInviteRecord[]> {
  const path = 'superAdminInvites';
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapSuperAdminInviteDoc(d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createOrGrantSuperAdminAccount(params: {
  email: string;
  displayName: string;
  workshopName: string;
  canCreateSuperAdmins: boolean;
  targetUid?: string;
  actorEmail: string;
}): Promise<{ mode: 'direct-uid' | 'email-invite'; email: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser?.uid || !currentUser.email || !currentUser.emailVerified) {
    throw new Error('Verified Super Admin sign-in is required to create Super Admin accounts.');
  }

  const cleanEmail = normalizeEmail(params.email);
  if (!isValidAdminEmail(cleanEmail)) {
    throw new Error('Please enter a valid Google email address.');
  }
  if (cleanEmail === SUPER_ADMIN_EMAIL) {
    throw new Error(`${SUPER_ADMIN_EMAIL} is already the permanent root Super Admin.`);
  }

  const safeName = clamp(params.displayName, 120);
  if (!safeName) {
    throw new Error('Display name is required.');
  }
  const safeWorkshop = clamp(params.workshopName, 120);
  const actorEmail = normalizeEmail(currentUser.email || params.actorEmail);
  const trimmedUid = (params.targetUid ?? '').trim();

  if (trimmedUid) {
    if (!VALID_UID_REGEX.test(trimmedUid)) {
      throw new Error('Target UID may only contain letters, numbers, underscores, and hyphens.');
    }
    const adminPath = `superAdmins/${trimmedUid}`;
    const adminRef = doc(db, adminPath);
    try {
      const snap = await getDoc(adminRef);
      if (snap.exists()) {
        await updateDoc(adminRef, {
          displayName: safeName,
          workshopName: safeWorkshop,
          status: 'active',
          canCreateSuperAdmins: params.canCreateSuperAdmins,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(adminRef, {
          ownerId: trimmedUid,
          email: cleanEmail,
          displayName: safeName,
          workshopName: safeWorkshop,
          role: 'super-admin',
          status: 'active',
          canCreateSuperAdmins: params.canCreateSuperAdmins,
          grantedBy: actorEmail,
          grantedByUid: currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return { mode: 'direct-uid', email: cleanEmail };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, adminPath);
    }
  }

  // Authorize by verified Google email (claimed automatically on first verified sign-in)
  const inviteId = await hashEmailForInviteId(cleanEmail);
  const invitePath = `superAdminInvites/${inviteId}`;
  const inviteRef = doc(db, invitePath);
  try {
    const existingInvite = await getDoc(inviteRef);
    if (existingInvite.exists()) {
      const parsed = mapSuperAdminInviteDoc(existingInvite.data());
      if (parsed.status === 'claimed' && parsed.claimedUid) {
        const claimedPath = `superAdmins/${parsed.claimedUid}`;
        await updateDoc(doc(db, claimedPath), {
          displayName: safeName,
          workshopName: safeWorkshop,
          status: 'active',
          canCreateSuperAdmins: params.canCreateSuperAdmins,
          updatedAt: serverTimestamp(),
        });
        return { mode: 'direct-uid', email: cleanEmail };
      }

      await updateDoc(inviteRef, {
        displayName: safeName,
        workshopName: safeWorkshop,
        status: 'pending',
        canCreateSuperAdmins: params.canCreateSuperAdmins,
        updatedAt: serverTimestamp(),
      });
      return { mode: 'email-invite', email: cleanEmail };
    }

    await setDoc(inviteRef, {
      inviteId,
      email: cleanEmail,
      displayName: safeName,
      workshopName: safeWorkshop,
      status: 'pending',
      canCreateSuperAdmins: params.canCreateSuperAdmins,
      invitedBy: actorEmail,
      invitedByUid: currentUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { mode: 'email-invite', email: cleanEmail };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, invitePath);
  }
}

export async function updateSuperAdminAccount(params: {
  target: SuperAdminRecord;
  status: SuperAdminRoleStatus;
  canCreateSuperAdmins: boolean;
}): Promise<void> {
  const { target, status, canCreateSuperAdmins } = params;
  if (normalizeEmail(target.email) === SUPER_ADMIN_EMAIL) {
    throw new Error('The root Super Admin account cannot be modified or suspended.');
  }
  const path = `superAdmins/${target.ownerId}`;
  try {
    await updateDoc(doc(db, path), {
      displayName: clamp(target.displayName, 120, 'Super Admin'),
      workshopName: clamp(target.workshopName, 120),
      status,
      canCreateSuperAdmins,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSuperAdminInviteStatus(params: {
  invite: SuperAdminInviteRecord;
  status: 'pending' | 'revoked';
  canCreateSuperAdmins?: boolean;
}): Promise<void> {
  const { invite, status, canCreateSuperAdmins } = params;
  if (invite.status === 'claimed') {
    throw new Error('Claimed invitations must be managed directly in the Active Super Admins list.');
  }
  const path = `superAdminInvites/${invite.inviteId}`;
  try {
    await updateDoc(doc(db, path), {
      displayName: clamp(invite.displayName, 120, 'Super Admin'),
      workshopName: clamp(invite.workshopName, 120),
      status,
      canCreateSuperAdmins: canCreateSuperAdmins ?? invite.canCreateSuperAdmins,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
