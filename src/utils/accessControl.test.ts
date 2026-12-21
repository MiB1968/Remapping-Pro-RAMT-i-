import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ONE_HOUR_MS,
  SUPER_ADMIN_EMAIL,
  computeTrialStatus,
  evaluateWorkspaceAccess,
  formatCountdownMmSs,
  getPinLast4,
  hashRegistrationPin,
  isSuperAdminUser,
  isValidRegistrationPin,
  sanitizePinInput,
  verifyRegistrationPin,
} from './accessControl';
import type { RegistrationRecord } from '../types/ecu';

function makeReg(overrides: Partial<RegistrationRecord> = {}): RegistrationRecord {
  return {
    ownerId: 'uid_alice_01',
    email: 'alice@example.com',
    displayName: 'Alice Engineer',
    workshopName: 'Apex Diesel Lab',
    status: 'trial',
    trialStartedAtMs: 1_000_000,
    extraTrialMs: 0,
    updatedAtMs: 1_000_000,
    ...overrides,
  };
}

test('8-digit PIN validation and sanitization', () => {
  assert.equal(isValidRegistrationPin('00123456'), true);
  assert.equal(isValidRegistrationPin('99999999'), true);
  assert.equal(isValidRegistrationPin('1234567'), false);
  assert.equal(isValidRegistrationPin('123456789'), false);
  assert.equal(isValidRegistrationPin('1234abcd'), false);
  assert.equal(isValidRegistrationPin(''), false);
  assert.equal(sanitizePinInput('12a34-56 7890'), '12345678');
  assert.equal(getPinLast4('48291037'), '1037');
});

test('UID-salted SHA-256 PIN hashing and verification', async () => {
  const hashA = await hashRegistrationPin('uid_alice', '48291037');
  const hashB = await hashRegistrationPin('uid_bob', '48291037');
  assert.match(hashA, /^[a-f0-9]{64}$/);
  assert.notEqual(hashA, hashB);

  assert.equal(await verifyRegistrationPin('uid_alice', '48291037', hashA), true);
  assert.equal(await verifyRegistrationPin('uid_alice', '48291038', hashA), false);
  assert.equal(await verifyRegistrationPin('uid_bob', '48291037', hashA), false);
  assert.equal(await verifyRegistrationPin('uid_alice', 'not-a-pin', hashA), false);
});

test('Super Admin email check strictly requires verified rubenllego12@gmail.com', () => {
  assert.equal(isSuperAdminUser(SUPER_ADMIN_EMAIL, true), true);
  assert.equal(isSuperAdminUser('  RubenLlego12@Gmail.com ', true), true);
  assert.equal(isSuperAdminUser(SUPER_ADMIN_EMAIL, false), false);
  assert.equal(isSuperAdminUser('other@gmail.com', true), false);
  assert.equal(isSuperAdminUser(null, true), false);
});

test('1-hour trial countdown math and warning threshold', () => {
  assert.equal(formatCountdownMmSs(ONE_HOUR_MS), '60:00');
  assert.equal(formatCountdownMmSs(3_494_000), '58:14');
  assert.equal(formatCountdownMmSs(5_000), '00:05');
  assert.equal(formatCountdownMmSs(-10_000), '00:00');

  const start = 1_000_000;
  const active = computeTrialStatus(start, 0, start + 10 * 60_000);
  assert.equal(active.isExpired, false);
  assert.equal(active.isWarning, false);
  assert.equal(active.formattedRemaining, '50:00');

  const warning = computeTrialStatus(start, 0, start + 56 * 60_000);
  assert.equal(warning.isExpired, false);
  assert.equal(warning.isWarning, true);
  assert.equal(warning.formattedRemaining, '04:00');

  const expired = computeTrialStatus(start, 0, start + ONE_HOUR_MS);
  assert.equal(expired.isExpired, true);
  assert.equal(expired.formattedRemaining, '00:00');

  const extended = computeTrialStatus(start, ONE_HOUR_MS, start + ONE_HOUR_MS + 10 * 60_000);
  assert.equal(extended.isExpired, false);
  assert.equal(extended.formattedRemaining, '50:00');
});

test('evaluateWorkspaceAccess handles every lifecycle state', () => {
  const start = 1_000_000;

  // Signed out
  assert.equal(
    evaluateWorkspaceAccess({
      isAuthenticated: false,
      emailVerified: false,
      isSuperAdmin: false,
      registration: null,
      nowMs: start,
    }).mode,
    'signed-out'
  );

  // Super Admin always bypasses trial/gate
  const adminAccess = evaluateWorkspaceAccess({
    isAuthenticated: true,
    emailVerified: true,
    isSuperAdmin: true,
    registration: null,
    nowMs: start + 10 * ONE_HOUR_MS,
  });
  assert.equal(adminAccess.mode, 'super-admin');
  assert.equal(adminAccess.canAccessWorkstation, true);

  // Active trial grants access
  const activeTrial = evaluateWorkspaceAccess({
    isAuthenticated: true,
    emailVerified: true,
    isSuperAdmin: false,
    registration: makeReg({ status: 'trial', trialStartedAtMs: start }),
    nowMs: start + 30 * 60_000,
  });
  assert.equal(activeTrial.mode, 'trial-active');
  assert.equal(activeTrial.canAccessWorkstation, true);

  // Expired without PIN locks to gate-expired
  const expiredNoPin = evaluateWorkspaceAccess({
    isAuthenticated: true,
    emailVerified: true,
    isSuperAdmin: false,
    registration: makeReg({ status: 'trial', trialStartedAtMs: start }),
    nowMs: start + ONE_HOUR_MS + 1000,
  });
  assert.equal(expiredNoPin.mode, 'gate-expired');
  assert.equal(expiredNoPin.canAccessWorkstation, false);

  // Expired with pending PIN locks to gate-pending
  const expiredPending = evaluateWorkspaceAccess({
    isAuthenticated: true,
    emailVerified: true,
    isSuperAdmin: false,
    registration: makeReg({ status: 'pending', pinLast4: '4829', trialStartedAtMs: start }),
    nowMs: start + ONE_HOUR_MS + 1000,
  });
  assert.equal(expiredPending.mode, 'gate-pending');
  assert.equal(expiredPending.canAccessWorkstation, false);

  // Approved unlocks regardless of trial expiration
  const approved = evaluateWorkspaceAccess({
    isAuthenticated: true,
    emailVerified: true,
    isSuperAdmin: false,
    registration: makeReg({ status: 'approved', pinLast4: '4829', trialStartedAtMs: start }),
    nowMs: start + 24 * ONE_HOUR_MS,
  });
  assert.equal(approved.mode, 'approved');
  assert.equal(approved.canAccessWorkstation, true);

  // Rejected and revoked lock immediately even during trial window
  const rejected = evaluateWorkspaceAccess({
    isAuthenticated: true,
    emailVerified: true,
    isSuperAdmin: false,
    registration: makeReg({ status: 'rejected', trialStartedAtMs: start }),
    nowMs: start + 1000,
  });
  assert.equal(rejected.mode, 'gate-rejected');
  assert.equal(rejected.canAccessWorkstation, false);

  const revoked = evaluateWorkspaceAccess({
    isAuthenticated: true,
    emailVerified: true,
    isSuperAdmin: false,
    registration: makeReg({ status: 'revoked', trialStartedAtMs: start }),
    nowMs: start + 1000,
  });
  assert.equal(revoked.mode, 'gate-revoked');
  assert.equal(revoked.canAccessWorkstation, false);
});
