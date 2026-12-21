import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type { AccessState, RegistrationRecord } from '../types/ecu';
import {
  isValidRegistrationPin,
  sanitizePinInput,
} from '../utils/accessControl';

const RAMTI_LOGO = '/src/assets/images/ramti_emblem_mark_1797851310784.jpg';

interface AccessGateViewProps {
  userEmail: string;
  userDisplayName: string;
  accessState: AccessState;
  registration: RegistrationRecord | null;
  registrationError: string | null;
  onRefresh: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSubmitPinRegistration: (params: {
    displayName: string;
    workshopName: string;
    pin: string;
  }) => Promise<void>;
}

export const AccessGateView: React.FC<AccessGateViewProps> = ({
  userEmail,
  userDisplayName,
  accessState,
  registration,
  registrationError,
  onRefresh,
  onSignOut,
  onSubmitPinRegistration,
}) => {
  const [displayName, setDisplayName] = useState(registration?.displayName || userDisplayName);
  const [workshopName, setWorkshopName] = useState(registration?.workshopName || '');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const canSubmitPin = accessState.mode === 'gate-expired' || accessState.mode === 'gate-pending';
  const pinValid = isValidRegistrationPin(pin);
  const pinsMatch = pin.length === 8 && pin === confirmPin;

  let heading = 'Free Trial Ended';
  let statusText = 'Your 1-hour trial window has expired. Submit your 8-digit registration PIN to request full access.';
  let badgeTone = 'text-amber-300';

  if (accessState.mode === 'gate-pending') {
    heading = 'Pending Super Admin Approval';
    statusText = 'Your registration request is in the Super Admin queue. This page unlocks automatically the moment your account is approved.';
    badgeTone = 'text-amber-300';
  } else if (accessState.mode === 'gate-rejected') {
    heading = 'Registration Declined';
    statusText = 'The RAMTi Super Admin declined this registration request. Contact the administrator if you believe this was an error.';
    badgeTone = 'text-red-300';
  } else if (accessState.mode === 'gate-revoked') {
    heading = 'Workspace Access Revoked';
    statusText = 'Access for this account has been revoked by the RAMTi Super Admin.';
    badgeTone = 'text-red-300';
  }

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!pinValid) {
      setFormError('Enter an exact 8-digit numeric PIN (00000000–99999999).');
      return;
    }
    if (!pinsMatch) {
      setFormError('The two 8-digit PIN fields do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitPinRegistration({
        displayName: displayName.trim() || userDisplayName,
        workshopName: workshopName.trim(),
        pin,
      });
      setFormSuccess(`Saved PIN ending in •••• ${pin.slice(-4)}. Waiting for Super Admin approval.`);
      setPin('');
      setConfirmPin('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save registration PIN.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0C0F14] text-[#E6EBF2] flex flex-col">
      <header className="h-16 border-b border-white/8 bg-[#0C0F14] px-4 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <img
            src={RAMTI_LOGO}
            alt="RAMTi Emblem"
            referrerPolicy="no-referrer"
            className="w-8 h-8 rounded object-cover"
          />
          <span className="font-display text-lg font-bold text-white">RAMTi</span>
        </div>
        <button
          type="button"
          onClick={() => void onSignOut()}
          className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#1A212C] px-3.5 py-2 text-xs font-medium text-[#E6EBF2] hover:bg-[#232C3A] min-h-[40px]"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          Sign Out
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-xl rounded-lg border border-white/10 bg-[#131820] p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="rounded-md bg-[#1A212C] p-3 border border-white/10 shrink-0">
              {accessState.mode === 'gate-rejected' || accessState.mode === 'gate-revoked' ? (
                <ShieldAlert className="w-6 h-6 text-[#C83333]" aria-hidden="true" />
              ) : (
                <Clock className="w-6 h-6 text-amber-400" aria-hidden="true" />
              )}
            </div>
            <div>
              <p className={`text-xs font-medium ${badgeTone}`}>
                Account Status · {accessState.mode === 'gate-pending' ? 'Pending Review' : accessState.mode === 'gate-expired' ? 'Trial Expired' : accessState.mode === 'gate-rejected' ? 'Declined' : 'Revoked'}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-white">{heading}</h1>
              <p className="mt-2 text-sm text-[#9BA6B8] leading-relaxed">{statusText}</p>
            </div>
          </div>

          <div className="border-y border-white/8 py-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-[#6C788B]">Verified Google Account</p>
              <p className="mt-0.5 font-mono text-[#E6EBF2] truncate">{userEmail}</p>
            </div>
            <div>
              <p className="text-[#6C788B]">Registered 8-Digit PIN</p>
              <p className="mt-0.5 font-mono tabular-nums text-[#E6EBF2]">
                {registration?.pinLast4 ? `•••• ${registration.pinLast4}` : 'Not yet submitted'}
              </p>
            </div>
          </div>

          {registration?.reviewNote && (
            <div className="rounded-md border border-white/10 bg-[#0C0F14] px-4 py-3 text-xs text-[#9BA6B8]">
              <span className="font-medium text-[#E6EBF2]">Admin note: </span>
              {registration.reviewNote}
            </div>
          )}

          {registrationError && (
            <div className="rounded-md border border-[#C83333]/40 bg-[#1A1214] px-4 py-3 text-xs text-red-200">
              {registrationError}
            </div>
          )}

          {canSubmitPin && (
            <form onSubmit={handleSubmit} className="space-y-4 pt-1">
              <div className="flex items-center gap-2 text-xs font-medium text-[#E6EBF2]">
                <Lock className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
                <span>{registration?.pinLast4 ? 'Update your 8-digit registration PIN' : 'Submit your 8-digit registration PIN'}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  maxLength={120}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Full Name"
                  aria-label="Full Name"
                  className="rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2.5 text-sm text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none min-h-[44px]"
                />
                <input
                  type="text"
                  maxLength={120}
                  value={workshopName}
                  onChange={(e) => setWorkshopName(e.target.value)}
                  placeholder="Workshop Name (Optional)"
                  aria-label="Workshop Name"
                  className="rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2.5 text-sm text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none min-h-[44px]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="relative">
                  <input
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={8}
                    value={pin}
                    onChange={(e) => setPin(sanitizePinInput(e.target.value))}
                    placeholder="8-digit PIN"
                    aria-label="8-digit numeric PIN"
                    className="w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 pr-10 py-2.5 font-mono tabular-nums tracking-[0.2em] text-sm text-white placeholder:text-[#4F5A6B] placeholder:tracking-normal focus:border-[#C83333] focus:outline-none min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((prev) => !prev)}
                    aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#6C788B] hover:text-white"
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={8}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(sanitizePinInput(e.target.value))}
                  placeholder="Confirm PIN"
                  aria-label="Confirm 8-digit PIN"
                  className="w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2.5 font-mono tabular-nums tracking-[0.2em] text-sm text-white placeholder:text-[#4F5A6B] placeholder:tracking-normal focus:border-[#C83333] focus:outline-none min-h-[44px]"
                />
              </div>

              {formError && (
                <p role="alert" className="text-xs text-red-300">{formError}</p>
              )}
              {formSuccess && (
                <p className="flex items-center gap-1.5 text-xs text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{formSuccess}</span>
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-[#C83333] px-5 py-3 text-sm font-semibold text-white hover:bg-[#DC3C3C] disabled:opacity-60 min-h-[44px]"
              >
                {submitting ? 'Submitting...' : registration?.pinLast4 ? 'Update 8-Digit PIN Request' : 'Submit 8-Digit PIN Request'}
              </button>
            </form>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/8">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#1A212C] px-4 py-2 text-xs font-medium text-[#E6EBF2] hover:bg-[#232C3A] disabled:opacity-60 min-h-[40px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh Status
            </button>
            <span className="text-[11px] text-[#6C788B]">
              Super Admin approval updates live automatically.
            </span>
          </div>
        </div>
      </main>
    </div>
  );
};
