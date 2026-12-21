import React, { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Lock, X } from 'lucide-react';
import {
  isValidRegistrationPin,
  sanitizePinInput,
} from '../utils/accessControl';

interface TrialPinModalProps {
  open: boolean;
  onClose: () => void;
  defaultName: string;
  defaultWorkshop?: string;
  existingPinLast4?: string;
  onSubmitPinRegistration: (params: {
    displayName: string;
    workshopName: string;
    pin: string;
  }) => Promise<void>;
}

export const TrialPinModal: React.FC<TrialPinModalProps> = ({
  open,
  onClose,
  defaultName,
  defaultWorkshop = '',
  existingPinLast4,
  onSubmitPinRegistration,
}) => {
  const [displayName, setDisplayName] = useState(defaultName);
  const [workshopName, setWorkshopName] = useState(defaultWorkshop);
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!open) return null;

  const pinValid = isValidRegistrationPin(pin);
  const pinsMatch = pin.length === 8 && pin === confirmPin;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!pinValid) {
      setError('Enter an exact 8-digit numeric PIN (00000000–99999999).');
      return;
    }
    if (!pinsMatch) {
      setError('The two 8-digit PIN fields do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitPinRegistration({
        displayName: displayName.trim() || defaultName,
        workshopName: workshopName.trim(),
        pin,
      });
      setSuccess(`Submitted PIN ending in •••• ${pin.slice(-4)}. Pending Super Admin approval.`);
      setPin('');
      setConfirmPin('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit registration.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="trial-pin-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="w-full max-w-md rounded-lg border border-white/12 bg-[#131820] p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-[#C83333]" aria-hidden="true" />
            <h2 id="trial-pin-modal-title" className="font-display text-lg font-bold text-white">
              {existingPinLast4 ? 'Update 8-Digit Registration PIN' : 'Complete Registration'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close registration dialog"
            className="p-1 text-[#9BA6B8] hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-[#9BA6B8] leading-relaxed">
          {existingPinLast4
            ? `Your current request is pending with PIN ending in •••• ${existingPinLast4}. Update it below if needed.`
            : 'Choose an 8-digit numeric PIN to keep access after your 1-hour free trial ends. Your PIN is stored as a salted SHA-256 hash.'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="modal-name" className="block text-xs text-[#9BA6B8] mb-1">
              Full Name
            </label>
            <input
              id="modal-name"
              type="text"
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 text-sm text-white focus:border-[#C83333] focus:outline-none min-h-[42px]"
            />
          </div>

          <div>
            <label htmlFor="modal-workshop" className="block text-xs text-[#9BA6B8] mb-1">
              Workshop Name (Optional)
            </label>
            <input
              id="modal-workshop"
              type="text"
              maxLength={120}
              value={workshopName}
              onChange={(e) => setWorkshopName(e.target.value)}
              placeholder="e.g. Precision Diesel Lab"
              className="w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 text-sm text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none min-h-[42px]"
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
                className="w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 pr-9 py-2 font-mono tabular-nums tracking-[0.2em] text-sm text-white placeholder:tracking-normal focus:border-[#C83333] focus:outline-none min-h-[42px]"
              />
              <button
                type="button"
                onClick={() => setShowPin((p) => !p)}
                aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-[#6C788B] hover:text-white"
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
              className="w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 font-mono tabular-nums tracking-[0.2em] text-sm text-white placeholder:tracking-normal focus:border-[#C83333] focus:outline-none min-h-[42px]"
            />
          </div>

          {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
          {success && (
            <p className="flex items-center gap-1.5 text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{success}</span>
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-white/15 bg-[#1A212C] px-4 py-2 text-xs font-medium text-[#E6EBF2] hover:bg-[#232C3A] min-h-[40px]"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-[#C83333] px-5 py-2 text-xs font-semibold text-white hover:bg-[#DC3C3C] disabled:opacity-60 min-h-[40px]"
            >
              {submitting ? 'Submitting...' : 'Submit PIN'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
