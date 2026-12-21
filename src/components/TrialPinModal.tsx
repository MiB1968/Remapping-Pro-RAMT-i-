import React, { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Lock } from 'lucide-react';
import {
  isValidRegistrationPin,
  sanitizePinInput,
} from '../utils/accessControl';
import { InstrumentDrawer } from './InstrumentDrawer';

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
    <InstrumentDrawer
      open={open}
      onClose={onClose}
      side="right"
      widthClass="max-w-[440px]"
      title={existingPinLast4 ? 'Update 8-Digit Registration PIN' : 'Complete Registration'}
      subtitle="Salted SHA-256 PIN verification · Super Admin approval"
      headerLeading={
        <div className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/10 bg-[#080B0F] shrink-0">
          <Lock className="w-4 h-4 text-[#C83333]" aria-hidden="true" />
        </div>
      }
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="instrument-btn-secondary px-4 py-2 text-xs font-medium text-[#E8EDF4] min-h-[38px]"
          >
            Close
          </button>
          <button
            type="submit"
            form="drawer-pin-form"
            disabled={submitting}
            className="instrument-btn-primary px-5 py-2 text-xs font-semibold text-white disabled:opacity-60 min-h-[38px]"
          >
            {submitting ? 'Submitting...' : 'Submit PIN'}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="instrument-well px-3.5 py-3 text-xs text-[#98A4B8] leading-relaxed">
          {existingPinLast4
            ? `Current pending request uses PIN ending in •••• ${existingPinLast4}. Enter a new 8-digit code below to update it.`
            : 'Choose an 8-digit numeric PIN to keep access active after your 1-hour free trial ends. Only the salted SHA-256 digest and last 4 digits are saved.'}
        </div>

        <form id="drawer-pin-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="drawer-name" className="block text-[11px] font-medium text-[#98A4B8] mb-1.5">
              Full Name
            </label>
            <input
              id="drawer-name"
              type="text"
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="instrument-well w-full px-3 py-2.5 text-sm text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none min-h-[42px]"
            />
          </div>

          <div>
            <label htmlFor="drawer-workshop" className="block text-[11px] font-medium text-[#98A4B8] mb-1.5">
              Workshop Name (Optional)
            </label>
            <input
              id="drawer-workshop"
              type="text"
              maxLength={120}
              value={workshopName}
              onChange={(e) => setWorkshopName(e.target.value)}
              placeholder="e.g. Precision Diesel Lab"
              className="instrument-well w-full px-3 py-2.5 text-sm text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none min-h-[42px]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="drawer-pin" className="text-[11px] font-medium text-[#98A4B8]">
                8-Digit Numeric PIN
              </label>
              <span className={`font-mono tabular-nums text-[11px] ${pinValid ? 'text-emerald-400' : 'text-[#647185]'}`}>
                {pin.length} / 8 digits
              </span>
            </div>
            <div className="relative">
              <input
                id="drawer-pin"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(sanitizePinInput(e.target.value))}
                placeholder="00000000"
                className="instrument-well w-full px-3 pr-10 py-2.5 font-mono tabular-nums tracking-[0.22em] text-sm text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none min-h-[42px]"
              />
              <button
                type="button"
                onClick={() => setShowPin((p) => !p)}
                aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#647185] hover:text-white"
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="drawer-pin-confirm" className="text-[11px] font-medium text-[#98A4B8]">
                Confirm 8-Digit PIN
              </label>
              {confirmPin.length > 0 && (
                <span className={`text-[11px] ${pinsMatch ? 'text-emerald-400' : 'text-red-400'}`}>
                  {pinsMatch ? 'Match' : 'Mismatch'}
                </span>
              )}
            </div>
            <input
              id="drawer-pin-confirm"
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={8}
              value={confirmPin}
              onChange={(e) => setConfirmPin(sanitizePinInput(e.target.value))}
              placeholder="00000000"
              className="instrument-well w-full px-3 py-2.5 font-mono tabular-nums tracking-[0.22em] text-sm text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none min-h-[42px]"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-[2px] border border-[#C83333]/50 bg-[#1A1012] px-3 py-2 text-xs text-red-200">
              {error}
            </p>
          )}
          {success && (
            <p className="flex items-center gap-2 rounded-[2px] border border-emerald-500/35 bg-[#0D1A13] px-3 py-2 text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{success}</span>
            </p>
          )}
        </form>
      </div>
    </InstrumentDrawer>
  );
};
