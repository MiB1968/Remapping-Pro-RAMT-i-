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

  const handleSelectRow = (rec: RegistrationRecord) => {
    setSelectedUid(rec.ownerId === selectedUid ? null : rec.ownerId);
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/8 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Super Admin Approvals
          </h1>
          <p className="mt-1 text-sm text-[#9BA6B8]">
            Verify incoming 8-digit registration PINs and manage 1-hour free trial access. Locked exclusively to{' '}
            <span className="font-mono text-[#E6EBF2]">{SUPER_ADMIN_EMAIL}</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadQueue()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#1A212C] px-4 py-2 text-xs font-medium text-[#E6EBF2] hover:bg-[#232C3A] disabled:opacity-60 min-h-[40px]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh Queue
        </button>
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-white/10 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
        <div className="py-4 pr-4">
          <p className="text-xs text-[#9BA6B8]">Pending Approval</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-amber-400">
            {counts.pending}
          </p>
        </div>
        <div className="py-4 lg:px-5">
          <p className="text-xs text-[#9BA6B8]">Active Trials</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#E6EBF2]">
            {counts.trial}
          </p>
        </div>
        <div className="py-4 pr-4 lg:px-5">
          <p className="text-xs text-[#9BA6B8]">Approved Accounts</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-emerald-400">
            {counts.approved}
          </p>
        </div>
        <div className="py-4 lg:pl-5">
          <p className="text-xs text-[#9BA6B8]">Rejected / Revoked</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-[#C83333]">
            {counts.rejected}
          </p>
        </div>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto rounded-md border border-white/10 bg-[#131820] p-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[34px] ${
                activeTab === tab.id
                  ? 'bg-[#C83333] text-white'
                  : 'text-[#9BA6B8] hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono tabular-nums opacity-80">{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            className="w-4 h-4 text-[#6C788B] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search email, name, or last 4..."
            aria-label="Search registration requests"
            className="w-full rounded-md border border-white/12 bg-[#131820] pl-9 pr-3 py-2 text-xs text-white placeholder:text-[#6C788B] focus:border-[#C83333] focus:outline-none min-h-[40px]"
          />
        </div>
      </div>

      {statusMessage && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-600/35 bg-[#0F1B15] px-4 py-3 text-xs text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-md border border-[#C83333]/50 bg-[#1A1214] px-4 py-3 text-xs text-red-200">
          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Registrations Table / Cards */}
      <div className="rounded-lg border border-white/10 bg-[#131820] overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-[#6C788B]">
            Loading registrations from Firestore (max 50)...
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#6C788B]">
            No registration records match this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/8 bg-[#0F131A] text-[#6C788B]">
                  <th className="py-3 px-4 font-medium">Engineer / Email</th>
                  <th className="py-3 px-4 font-medium">Workshop</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">PIN</th>
                  <th className="py-3 px-4 font-medium">Trial Time</th>
                  <th className="py-3 px-4 font-medium">Updated</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {filteredRecords.map((rec) => {
                  const trial = computeTrialStatus(rec.trialStartedAtMs, rec.extraTrialMs, nowMs);
                  const isSelected = selectedUid === rec.ownerId;
                  const statusTone =
                    rec.status === 'approved'
                      ? 'text-emerald-400'
                      : rec.status === 'pending' || rec.status === 'trial'
                      ? 'text-amber-400'
                      : 'text-red-400';

                  return (
                    <tr
                      key={rec.ownerId}
                      className={`transition-colors ${
                        isSelected ? 'bg-[#1A212C]' : 'hover:bg-[#171D27]'
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-[#E6EBF2]">{rec.displayName}</p>
                        <p className="font-mono text-[11px] text-[#9BA6B8]">{rec.email}</p>
                      </td>
                      <td className="py-3.5 px-4 text-[#9BA6B8]">
                        {rec.workshopName || '—'}
                      </td>
                      <td className={`py-3.5 px-4 font-medium capitalize ${statusTone}`}>
                        {rec.status}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-[#E6EBF2]">
                        {rec.pinLast4 ? `•••• ${rec.pinLast4}` : 'Unset'}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-[#9BA6B8]">
                        {rec.status === 'approved'
                          ? 'Unlocked'
                          : trial.isExpired
                          ? 'Expired'
                          : `${trial.formattedRemaining} left`}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-[#6C788B] whitespace-nowrap">
                        {formatDateTime(rec.updatedAtMs)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSelectRow(rec)}
                          className="rounded-md border border-white/15 bg-[#0C0F14] px-3 py-1.5 text-[11px] font-medium text-[#E6EBF2] hover:border-[#C83333] hover:text-white transition-colors"
                        >
                          {isSelected ? 'Close' : 'Review / Verify PIN'}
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

      {/* Inline Review & 8-Digit PIN Verification Panel */}
      {selectedRecord && (
        <div className="rounded-lg border border-white/12 bg-[#131820] p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/8 pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Review: {selectedRecord.displayName}
              </h2>
              <p className="text-xs text-[#9BA6B8] font-mono mt-0.5">
                {selectedRecord.email} · UID: {selectedRecord.ownerId.slice(0, 14)}…
              </p>
            </div>
            <div className="text-xs text-[#9BA6B8] font-mono tabular-nums">
              Status: <span className="text-white uppercase">{selectedRecord.status}</span>
            </div>
          </div>

          {/* 8-Digit PIN Hash Matcher */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#E6EBF2]">
                <KeyRound className="w-4 h-4 text-[#C83333]" aria-hidden="true" />
                <span>Verify 8-Digit Registration PIN</span>
              </div>
              {selectedRecord.pinHash ? (
                <>
                  <p className="text-xs text-[#9BA6B8]">
                    Registered PIN ends in{' '}
                    <span className="font-mono tabular-nums text-white">
                      •••• {selectedRecord.pinLast4}
                    </span>
                    . Enter the full 8-digit PIN supplied by the user to verify an exact salted SHA-256 hash match.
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
                      placeholder="Enter 8-digit PIN"
                      aria-label="Enter 8-digit PIN to verify"
                      className="flex-1 rounded-md border border-white/15 bg-[#0C0F14] px-3 py-2 font-mono tabular-nums tracking-[0.2em] text-sm text-white focus:border-[#C83333] focus:outline-none min-h-[42px]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleVerifyPin()}
                      disabled={verifyPinInput.length !== 8}
                      className="rounded-md border border-white/15 bg-[#1A212C] px-4 py-2 text-xs font-medium text-white hover:bg-[#232C3A] disabled:opacity-50 min-h-[42px] whitespace-nowrap"
                    >
                      Verify PIN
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
                <p className="text-xs text-[#6C788B]">
                  This user has started their 1-hour free trial but has not submitted an 8-digit registration PIN yet.
                </p>
              )}
            </div>

            <div className="space-y-3">
              <label htmlFor="admin-review-note" className="block text-xs font-medium text-[#E6EBF2]">
                Admin Review Note (Visible to User)
              </label>
              <textarea
                id="admin-review-note"
                rows={3}
                maxLength={500}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="e.g. Verified 8-digit PIN via phone confirmation."
                className="w-full rounded-md border border-white/15 bg-[#0C0F14] px-3 py-2 text-xs text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-white/8">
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
              className="inline-flex items-center gap-2 rounded-md bg-[#C83333] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#DC3C3C] disabled:opacity-60 min-h-[42px]"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              Approve Access
            </button>

            <button
              type="button"
              disabled={busyUid === selectedRecord.ownerId}
              onClick={() => void handleExtendTrial(selectedRecord)}
              className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#1A212C] px-4 py-2.5 text-xs font-medium text-[#E6EBF2] hover:bg-[#232C3A] disabled:opacity-60 min-h-[42px]"
            >
              <Clock className="w-4 h-4 text-amber-400" aria-hidden="true" />
              Grant +1h Trial
            </button>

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
              className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#0C0F14] px-4 py-2.5 text-xs font-medium text-red-300 hover:border-red-500/50 disabled:opacity-60 min-h-[42px]"
            >
              <XCircle className="w-4 h-4" aria-hidden="true" />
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
                className="inline-flex items-center gap-2 rounded-md border border-red-600/40 bg-[#1A1214] px-4 py-2.5 text-xs font-medium text-red-200 hover:bg-[#26161A] disabled:opacity-60 min-h-[42px]"
              >
                <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                Revoke Access
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
