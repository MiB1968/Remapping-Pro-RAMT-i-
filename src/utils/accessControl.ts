import type {
  AccessState,
  RegistrationRecord,
  RegistrationStatus,
  SuperAdminRecord,
  TrialStatus,
} from '../types/ecu';

export const SUPER_ADMIN_EMAIL = 'rubenllego12@gmail.com';
export const ONE_HOUR_MS = 60 * 60 * 1000;
export const TRIAL_WARNING_THRESHOLD_MS = 5 * 60 * 1000;

export const PIN_REGEX = /^[0-9]{8}$/;
export const PIN_LAST4_REGEX = /^[0-9]{4}$/;
export const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;
export const ADMIN_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

export function isValidAdminEmail(email: string | null | undefined): boolean {
  const clean = normalizeEmail(email);
  return clean.length >= 3 && clean.length <= 254 && ADMIN_EMAIL_REGEX.test(clean);
}

export function isRootSuperAdminEmail(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined
): boolean {
  return Boolean(emailVerified) && normalizeEmail(email) === SUPER_ADMIN_EMAIL;
}

export function isActiveSuperAdminRecord(
  record: SuperAdminRecord | null | undefined,
  email: string | null | undefined,
  emailVerified: boolean | null | undefined
): boolean {
  if (!Boolean(emailVerified) || !record) return false;
  return (
    record.status === 'active' &&
    record.role === 'super-admin' &&
    normalizeEmail(record.email) === normalizeEmail(email)
  );
}

export function isSuperAdminUser(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined,
  superAdminRecord?: SuperAdminRecord | null
): boolean {
  return (
    isRootSuperAdminEmail(email, emailVerified) ||
    isActiveSuperAdminRecord(superAdminRecord, email, emailVerified)
  );
}

export function canCreateSuperAdminAccounts(
  email: string | null | undefined,
  emailVerified: boolean | null | undefined,
  superAdminRecord?: SuperAdminRecord | null
): boolean {
  if (isRootSuperAdminEmail(email, emailVerified)) return true;
  return (
    isActiveSuperAdminRecord(superAdminRecord, email, emailVerified) &&
    Boolean(superAdminRecord?.canCreateSuperAdmins)
  );
}

export async function hashEmailForInviteId(email: string): Promise<string> {
  const clean = normalizeEmail(email);
  if (!isValidAdminEmail(clean)) {
    throw new Error('Enter a valid email address for the Super Admin account.');
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(clean));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isValidRegistrationPin(pin: string): boolean {
  return PIN_REGEX.test(pin);
}

export function sanitizePinInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 8);
}

export function getPinLast4(pin: string): string {
  if (!isValidRegistrationPin(pin)) {
    throw new Error('Registration PIN must be exactly 8 digits.');
  }
  return pin.slice(-4);
}

/**
 * Hashes an 8-digit registration PIN using WebCrypto SHA-256 salted with the user's UID
 * so identical PINs produce distinct digests and plaintext PINs are never persisted to Firestore.
 */
export async function hashRegistrationPin(uid: string, pin: string): Promise<string> {
  const cleanUid = uid.trim();
  if (!cleanUid) {
    throw new Error('User UID is required to hash registration PIN.');
  }
  if (!isValidRegistrationPin(pin)) {
    throw new Error('Registration PIN must be exactly 8 numeric digits (00000000-99999999).');
  }
  const encoder = new TextEncoder();
  const payload = encoder.encode(`ramti-pin-v1:${cleanUid}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', payload);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyRegistrationPin(
  uid: string,
  candidatePin: string,
  expectedHash: string
): Promise<boolean> {
  if (!isValidRegistrationPin(candidatePin)) return false;
  const normalizedExpected = expectedHash.trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(normalizedExpected)) return false;
  const computed = await hashRegistrationPin(uid, candidatePin);
  return timingSafeHexEqual(computed, normalizedExpected);
}

export function formatCountdownMmSs(remainingMs: number): string {
  const clamped = Math.max(0, Math.floor(remainingMs / 1000));
  const totalMinutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  const mm = String(totalMinutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function computeTrialStatus(
  trialStartedAtMs: number | null,
  extraTrialMs: number,
  nowMs: number
): TrialStatus {
  const safeExtra = Number.isFinite(extraTrialMs) && extraTrialMs > 0 ? extraTrialMs : 0;
  const totalDurationMs = ONE_HOUR_MS + safeExtra;

  if (trialStartedAtMs === null || !Number.isFinite(trialStartedAtMs)) {
    return {
      totalDurationMs,
      expiresAtMs: null,
      remainingMs: totalDurationMs,
      isExpired: false,
      isWarning: false,
      formattedRemaining: formatCountdownMmSs(totalDurationMs),
    };
  }

  const expiresAtMs = trialStartedAtMs + totalDurationMs;
  const remainingMs = Math.max(0, expiresAtMs - nowMs);
  const isExpired = nowMs >= expiresAtMs;
  const isWarning = !isExpired && remainingMs <= TRIAL_WARNING_THRESHOLD_MS;

  return {
    totalDurationMs,
    expiresAtMs,
    remainingMs,
    isExpired,
    isWarning,
    formattedRemaining: formatCountdownMmSs(remainingMs),
  };
}

export function evaluateWorkspaceAccess(params: {
  isAuthenticated: boolean;
  emailVerified: boolean;
  isSuperAdmin: boolean;
  canCreateSuperAdmins?: boolean;
  registration: RegistrationRecord | null;
  nowMs: number;
}): AccessState {
  const {
    isAuthenticated,
    emailVerified,
    isSuperAdmin,
    canCreateSuperAdmins = false,
    registration,
    nowMs,
  } = params;

  if (!isAuthenticated || !emailVerified) {
    return {
      mode: 'signed-out',
      canAccessWorkstation: false,
      isSuperAdmin: false,
      canCreateSuperAdmins: false,
      reason: 'unauthenticated',
      trial: computeTrialStatus(null, 0, nowMs),
    };
  }

  if (isSuperAdmin) {
    return {
      mode: 'super-admin',
      canAccessWorkstation: true,
      isSuperAdmin: true,
      canCreateSuperAdmins: Boolean(canCreateSuperAdmins),
      reason: 'super-admin-bypass',
      trial: computeTrialStatus(null, 0, nowMs),
    };
  }

  if (!registration) {
    return {
      mode: 'loading-registration',
      canAccessWorkstation: false,
      isSuperAdmin: false,
      canCreateSuperAdmins: false,
      reason: 'awaiting-registration-record',
      trial: computeTrialStatus(null, 0, nowMs),
    };
  }

  const trial = computeTrialStatus(
    registration.trialStartedAtMs,
    registration.extraTrialMs,
    nowMs
  );

  const status: RegistrationStatus = registration.status;

  if (status === 'approved') {
    return {
      mode: 'approved',
      canAccessWorkstation: true,
      isSuperAdmin: false,
      canCreateSuperAdmins: false,
      reason: 'approved-by-admin',
      trial,
    };
  }

  if (status === 'rejected') {
    return {
      mode: 'gate-rejected',
      canAccessWorkstation: false,
      isSuperAdmin: false,
      canCreateSuperAdmins: false,
      reason: 'registration-rejected',
      trial,
    };
  }

  if (status === 'revoked') {
    return {
      mode: 'gate-revoked',
      canAccessWorkstation: false,
      isSuperAdmin: false,
      canCreateSuperAdmins: false,
      reason: 'access-revoked',
      trial,
    };
  }

  if (!trial.isExpired) {
    return {
      mode: 'trial-active',
      canAccessWorkstation: true,
      isSuperAdmin: false,
      canCreateSuperAdmins: false,
      reason: status === 'pending' ? 'trial-active-pending-review' : 'trial-active-no-pin',
      trial,
    };
  }

  return {
    mode: status === 'pending' ? 'gate-pending' : 'gate-expired',
    canAccessWorkstation: false,
    isSuperAdmin: false,
    canCreateSuperAdmins: false,
    reason: status === 'pending' ? 'trial-expired-pending-review' : 'trial-expired-needs-pin',
    trial,
  };
}
