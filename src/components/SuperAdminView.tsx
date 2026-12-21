import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { RegistrationRecord } from '../types/ecu';
import {
  SUPER_ADMIN_EMAIL,
  computeTrialStatus,
  sanitizePinInput,
  verifyRegistrationPin,
} from '../utils/accessControl';
import {
  applyAdminDecision,
  extendTrialOneHourByAdmin,
  listRegistrationsForAdmin,
} from '../services/registrationService';
import { InstrumentDrawer } from './InstrumentDrawer';

type QueueTab = 'pending' | 'trial' | 'approved' | 'rejected' | 'all';

interface SuperAdminViewProps {
  adminEmail: string;
}

function formatDateTime(ms: number | null | undefined): string {
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SuperAdminView: React.FC<SuperAdminViewProps> = ({ adminEmail }) => {
  const [records, setRecords] = useState<RegistrationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<QueueTab>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  const [verifyPinInput, setVerifyPinInput] = useState('');
  const [pinCheckResult, setPinCheckResult] = useState<'idle' | 'match' | 'mismatch'>('idle');
  const [reviewNote, setReviewNote] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const nowMs = Date.now();

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listRegistrationsForAdmin();
      setRecords(list);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load registration queue. Confirm you are signed in as verified Super Admin.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const counts = useMemo(() => {
    const c = { pending: 0, trial: 0, approved: 0, rejected: 0, all: records.length };
    for (const r of records) {
      if (r.status === 'pending') c.pending++;
      else if (r.status === 'trial') c.trial++;
      else if (r.status === 'approved') c.approved++;
      else if (r.status === 'rejected' || r.status === 'revoked') c.rejected++;
    }
    return c;
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (activeTab === 'pending' && r.status !== 'pending') return false;
      if (activeTab === 'trial' && r.status !== 'trial') return false;
      if (activeTab === 'approved' && r.status !== 'approved') return false;
      if (activeTab === 'rejected' && r.status !== 'rejected' && r.status !== 'revoked') {
        return false;
      }
      if (!q) return true;
      return (
        r.email.toLowerCase().includes(q) ||
        r.displayName.toLowerCase().includes(q) ||
        r.workshopName.toLowerCase().includes(q) ||
        (r.pinLast4 ?? '').includes(q)
      );
    });
  }, [records, activeTab, searchQuery]);

  const selectedRecord = useMemo(
    () => records.find((r) => r.ownerId === selectedUid) || null,
    [records, selectedUid]
  );

  const handleOpenReview = (rec: RegistrationRecord) => {
    setSelectedUid(rec.ownerId);
    setVerifyPinInput('');
    setPinCheckResult('idle');
    setReviewNote(rec.reviewNote || '');
    setStatusMessage(null);
  };

  const handleVerifyPin = async () => {
    if (!selectedRecord?.pinHash || verifyPinInput.length !== 8) return;
    const matched = await verifyRegistrationPin(
      selectedRecord.ownerId,
      verifyPinInput,
      selectedRecord.pinHash
    );
    setPinCheckResult(matched ? 'match' : 'mismatch');
  };

  const handleDecision = async (
    target: RegistrationRecord,
    nextStatus: RegistrationRecord['status'],
    defaultNote: string
  ) => {
    setBusyUid(target.ownerId);
    setStatusMessage(null);
    setError(null);
    try {
      await applyAdminDecision({
        targetUserId: target.ownerId,
        adminEmail,
        nextStatus,
        extraTrialMs: target.extraTrialMs,
        reviewNote: reviewNote.trim() || defaultNote,
      });
      await loadQueue();
      setStatusMessage(`Updated ${target.email} to ${nextStatus.toUpperCase()}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save admin decision.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleExtendTrial = async (target: RegistrationRecord) => {
    setBusyUid(target.ownerId);
    setStatusMessage(null);
    setError(null);
    try {
      await extendTrialOneHourByAdmin({ target, adminEmail });
      await loadQueue();
      setStatusMessage(`Extended free trial by +1 hour for ${target.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to extend trial window.');
    } finally {
      setBusyUid(null);
    }
  };

  const tabs: Array<{ id: QueueTab; label: string; count: number }> = [
    { id: 'pending', label: 'Pending', count: counts.pending },
    { id: 'trial', label: 'Active Trial', count: counts.trial },
    { id: 'approved', label: 'Approved', count: counts.approved },
    { id: 'rejected', label: 'Rejected / Revoked', count: counts.rejected },
    { id: 'all', label: 'All', count: counts.all },
  ];

  const selectedTrial = selectedRecord
    ? computeTrialStatus(selectedRecord.trialStartedAtMs, selectedRecord.extraTrialMs, nowMs)
    : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-3.5">
        <div>
          <div className="text-[11px] font-mono text-[#7C8A9F]">
            SYSTEM &amp; ACCESS <span className="text-white/20 mx-1">/</span> SUPER ADMIN
          </div>
          <h1 className="mt-1 font-display text-xl lg:text-2xl font-bold text-white">
            Registration &amp; PIN Approvals
          </h1>
          <p className="mt-1 text-xs text-[#98A4B8]">
            Verify incoming 8-digit registration PINs and manage 1-hour free trials. Locked to{' '}
            <span className="font-mono text-[#E8EDF4]">{SUPER_ADMIN_EMAIL}</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadQueue()}
          disabled={loading}
          className="instrument-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#E8EDF4] disabled:opacity-60 whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh Queue
        </button>
      </div>

      {/* Ruled Telemetry Wells */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="instrument-well px-3.5 py-3">
          <p className="text-[10px] font-mono text-[#7C8A9F]">PENDING APPROVAL</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-amber-400">
            {counts.pending}
          </p>
        </div>
        <div className="instrument-well px-3.5 py-3">
          <p className="text-[10px] font-mono text-[#7C8A9F]">ACTIVE TRIALS</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-[#E8EDF4]">
            {counts.trial}
          </p>
        </div>
        <div className="instrument-well px-3.5 py-3">
          <p className="text-[10px] font-mono text-[#7C8A9F]">APPROVED</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-emerald-400">
            {counts.approved}
          </p>
        </div>
        <div className="instrument-well px-3.5 py-3">
          <p className="text-[10px] font-mono text-[#7C8A9F]">REJECTED / REVOKED</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-[#C83333]">
            {counts.rejected}
          </p>
        </div>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto instrument-well p-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-[2px] px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-[#C83333] text-white border border-white/15'
                  : 'text-[#98A4B8] hover:text-white border border-transparent'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono tabular-nums opacity-85">{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            className="w-3.5 h-3.5 text-[#647185] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search email, name, or last 4..."
            aria-label="Search registration requests"
            className="instrument-well w-full pl-9 pr-3 py-2 text-xs text-white placeholder:text-[#647185] focus:border-[#C83333] focus:outline-none"
          />
        </div>
      </div>

      {statusMessage && (
        <div className="flex items-center gap-2 rounded-[2px] border border-emerald-600/40 bg-[#0A130F] px-3.5 py-2.5 text-xs text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-[2px] border border-[#C83333]/50 bg-[#1B1113] px-3.5 py-2.5 text-xs text-red-200">
          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Registrations Table */}
      <div className="instrument-panel overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs font-mono text-[#647185]">
            Loading registrations from Firestore...
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="py-12 text-center text-xs font-mono text-[#647185]">
            No registration records match this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 bg-[#151B25] text-[10px] font-mono uppercase text-[#7C8A9F]">
                  <th className="py-2.5 px-4 font-semibold">Engineer / Email</th>
                  <th className="py-2.5 px-4 font-semibold">Workshop</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold">PIN</th>
                  <th className="py-2.5 px-4 font-semibold">Trial</th>
                  <th className="py-2.5 px-4 font-semibold">Updated</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 bg-[#0D1117]">
                {filteredRecords.map((rec) => {
                  const trial = computeTrialStatus(rec.trialStartedAtMs, rec.extraTrialMs, nowMs);
                  const isSelected = selectedUid === rec.ownerId;
                  const statusTone =
                    rec.status === 'approved'
                      ? 'text-emerald-400'
                      : rec.status === 'pending' || rec.status === 'trial'
                      ? 'text-amber-300'
                      : 'text-red-400';

                  return (
                    <tr
                      key={rec.ownerId}
                      className={`transition-colors ${
                        isSelected ? 'bg-[#18202C]' : 'hover:bg-[#141B26]'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#E8EDF4]">{rec.displayName}</p>
                        <p className="font-mono text-[11px] text-[#7C8A9F]">{rec.email}</p>
                      </td>
                      <td className="py-3 px-4 text-[#98A4B8]">{rec.workshopName || '—'}</td>
                      <td className={`py-3 px-4 font-mono uppercase text-[11px] font-semibold ${statusTone}`}>
                        {rec.status}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#E8EDF4]">
                        {rec.pinLast4 ? `•••• ${rec.pinLast4}` : 'Unset'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#98A4B8]">
                        {rec.status === 'approved'
                          ? 'Unlocked'
                          : trial.isExpired
                          ? 'Expired'
                          : `${trial.formattedRemaining} left`}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#647185] whitespace-nowrap">
                        {formatDateTime(rec.updatedAtMs)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleOpenReview(rec)}
                          className="instrument-btn-secondary px-3 py-1.5 text-[11px] font-medium text-[#E8EDF4] hover:border-[#C83333]"
                        >
                          Review / Verify PIN
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Review & 8-Digit PIN Verification Slide-Over Drawer */}
      <InstrumentDrawer
        open={Boolean(selectedRecord)}
        onClose={() => setSelectedUid(null)}
        side="right"
        widthClass="max-w-[480px]"
        title={selectedRecord ? `Review: ${selectedRecord.displayName}` : 'Review Registration'}
        subtitle={
          selectedRecord
            ? `${selectedRecord.email} · UID ${selectedRecord.ownerId.slice(0, 12)}…`
            : undefined
        }
        footer={
          selectedRecord ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busyUid === selectedRecord.ownerId}
                  onClick={() =>
                    void handleDecision(
                      selectedRecord,
                      'approved',
                      'Approved by RAMTi Super Admin.'
                    )
                  }
                  className="instrument-btn-primary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Approve Access
                </button>
                <button
                  type="button"
                  disabled={busyUid === selectedRecord.ownerId}
                  onClick={() => void handleExtendTrial(selectedRecord)}
                  className="instrument-btn-secondary inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E8EDF4] disabled:opacity-50"
                >
                  <Clock className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  Grant +1h Trial
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyUid === selectedRecord.ownerId}
                  onClick={() =>
                    void handleDecision(
                      selectedRecord,
                      'rejected',
                      'Registration declined by Super Admin.'
                    )
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-[2px] border border-white/12 bg-[#080B0F] px-3 py-2 text-xs font-medium text-red-300 hover:border-red-500/50 disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  Reject
                </button>
                {selectedRecord.status === 'approved' && (
                  <button
                    type="button"
                    disabled={busyUid === selectedRecord.ownerId}
                    onClick={() =>
                      void handleDecision(
                        selectedRecord,
                        'revoked',
                        'Access revoked by Super Admin.'
                      )
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-[2px] border border-red-600/45 bg-[#1B1113] px-3 py-2 text-xs font-medium text-red-200 hover:bg-[#271519] disabled:opacity-50"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                    Revoke Access
                  </button>
                )}
              </div>
            </div>
          ) : undefined
        }
      >
        {selectedRecord && (
          <div className="space-y-5">
            {/* Account Summary Wells */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="instrument-well p-2.5">
                <p className="text-[10px] font-mono text-[#647185]">STATUS</p>
                <p className="mt-0.5 font-mono uppercase font-semibold text-white">
                  {selectedRecord.status}
                </p>
              </div>
              <div className="instrument-well p-2.5">
                <p className="text-[10px] font-mono text-[#647185]">TRIAL WINDOW</p>
                <p className="mt-0.5 font-mono tabular-nums text-[#E8EDF4]">
                  {selectedRecord.status === 'approved'
                    ? 'Unlocked'
                    : selectedTrial?.isExpired
                    ? 'Expired'
                    : `${selectedTrial?.formattedRemaining} left`}
                </p>
              </div>
              <div className="instrument-well p-2.5 col-span-2">
                <p className="text-[10px] font-mono text-[#647185]">WORKSHOP / LAB</p>
                <p className="mt-0.5 text-[#E8EDF4]">{selectedRecord.workshopName || 'Not provided'}</p>
              </div>
            </div>

            {/* 8-Digit PIN Hash Matcher */}
            <div className="space-y-3 border-t border-white/10 pt-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#E8EDF4]">
                <KeyRound className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
                <span>Verify 8-Digit Registration PIN</span>
              </div>
              {selectedRecord.pinHash ? (
                <>
                  <p className="text-xs leading-relaxed text-[#98A4B8]">
                    Stored PIN ends in{' '}
                    <span className="font-mono tabular-nums text-white">
                      •••• {selectedRecord.pinLast4}
                    </span>
                    . Enter the full 8-digit PIN provided by the engineer to check the salted SHA-256 digest.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      value={verifyPinInput}
                      onChange={(e) => {
                        setVerifyPinInput(sanitizePinInput(e.target.value));
                        setPinCheckResult('idle');
                      }}
                      placeholder="00000000"
                      aria-label="Enter 8-digit PIN to verify"
                      className="instrument-well flex-1 px-3 py-2 font-mono tabular-nums tracking-[0.22em] text-sm text-white focus:border-[#C83333] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleVerifyPin()}
                      disabled={verifyPinInput.length !== 8}
                      className="instrument-btn-secondary px-3.5 py-2 text-xs font-medium text-white disabled:opacity-45 whitespace-nowrap"
                    >
                      Verify
                    </button>
                  </div>
                  {pinCheckResult === 'match' && (
                    <p className="flex items-center gap-1.5 text-xs text-emerald-400">
                      <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                      Exact SHA-256 hash match confirmed.
                    </p>
                  )}
                  {pinCheckResult === 'mismatch' && (
                    <p className="flex items-center gap-1.5 text-xs text-red-400">
                      <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      PIN does not match this account&apos;s stored hash.
                    </p>
                  )}
                </>
              ) : (
                <p className="instrument-well p-3 text-xs text-[#7C8A9F]">
                  This user started their 1-hour free trial but has not submitted an 8-digit registration PIN yet.
                </p>
              )}
            </div>

            {/* Review Note */}
            <div className="space-y-2 border-t border-white/10 pt-4">
              <label
                htmlFor="admin-review-note"
                className="block text-xs font-semibold text-[#E8EDF4]"
              >
                Admin Review Note (Visible to User)
              </label>
              <textarea
                id="admin-review-note"
                rows={3}
                maxLength={500}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="e.g. Verified 8-digit PIN via phone confirmation."
                className="instrument-well w-full px-3 py-2 text-xs text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none"
              />
            </div>

            {statusMessage && (
              <div className="rounded-[2px] border border-emerald-600/40 bg-[#0A130F] px-3 py-2 text-xs text-emerald-300">
                {statusMessage}
              </div>
            )}
            {error && (
              <div className="rounded-[2px] border border-[#C83333]/50 bg-[#1B1113] px-3 py-2 text-xs text-red-200">
                {error}
              </div>
            )}
          </div>
        )}
      </InstrumentDrawer>
    </div>
  );
};
