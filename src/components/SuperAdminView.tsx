import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  MailCheck,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  RegistrationRecord,
  SuperAdminInviteRecord,
  SuperAdminRecord,
} from '../types/ecu';
import {
  SUPER_ADMIN_EMAIL,
  computeTrialStatus,
  isValidAdminEmail,
  normalizeEmail,
  sanitizePinInput,
  verifyRegistrationPin,
} from '../utils/accessControl';
import {
  applyAdminDecision,
  extendTrialOneHourByAdmin,
  listRegistrationsForAdmin,
} from '../services/registrationService';
import {
  createOrGrantSuperAdminAccount,
  listSuperAdminInvitesForAdmin,
  listSuperAdminsForAdmin,
  updateSuperAdminAccount,
  updateSuperAdminInviteStatus,
} from '../services/superAdminService';
import { InstrumentDrawer } from './InstrumentDrawer';

type SectionTab = 'queue' | 'admins';
type QueueTab = 'pending' | 'trial' | 'approved' | 'rejected' | 'all';

interface SuperAdminViewProps {
  adminEmail: string;
  canCreateSuperAdmins?: boolean;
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

export const SuperAdminView: React.FC<SuperAdminViewProps> = ({
  adminEmail,
  canCreateSuperAdmins = false,
}) => {
  const isRootAdmin = normalizeEmail(adminEmail) === SUPER_ADMIN_EMAIL;
  const canCreateAdmins = Boolean(canCreateSuperAdmins);

  const [sectionTab, setSectionTab] = useState<SectionTab>('queue');

  const [records, setRecords] = useState<RegistrationRecord[]>([]);
  const [superAdmins, setSuperAdmins] = useState<SuperAdminRecord[]>([]);
  const [invites, setInvites] = useState<SuperAdminInviteRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<QueueTab>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [adminSearchQuery, setAdminSearchQuery] = useState('');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  const [verifyPinInput, setVerifyPinInput] = useState('');
  const [pinCheckResult, setPinCheckResult] = useState<'idle' | 'match' | 'mismatch'>('idle');
  const [reviewNote, setReviewNote] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Create Super Admin drawer state
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminWorkshop, setNewAdminWorkshop] = useState('');
  const [newAdminTargetUid, setNewAdminTargetUid] = useState('');
  const [newAdminGrantCreate, setNewAdminGrantCreate] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const nowMs = Date.now();

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [queueList, adminList, inviteList] = await Promise.all([
        listRegistrationsForAdmin(),
        listSuperAdminsForAdmin(),
        listSuperAdminInvitesForAdmin(),
      ]);
      setRecords(queueList);
      setSuperAdmins(adminList);
      setInvites(inviteList);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load Super Admin data. Confirm you are signed in as an active verified Super Admin.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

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

  const adminStats = useMemo(() => {
    const activeDelegated = superAdmins.filter(
      (a) => a.status === 'active' && normalizeEmail(a.email) !== SUPER_ADMIN_EMAIL
    );
    const activeCanCreate = activeDelegated.filter((a) => a.canCreateSuperAdmins).length;
    const pendingInvites = invites.filter((i) => i.status === 'pending').length;
    const suspendedOrRevoked =
      superAdmins.filter((a) => a.status === 'suspended').length +
      invites.filter((i) => i.status === 'revoked').length;

    return {
      activeTotal: 1 + activeDelegated.length,
      canCreateTotal: 1 + activeCanCreate,
      pendingInvites,
      suspendedOrRevoked,
    };
  }, [superAdmins, invites]);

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

  const filteredSuperAdmins = useMemo(() => {
    const q = adminSearchQuery.trim().toLowerCase();
    const delegated = superAdmins.filter((a) => normalizeEmail(a.email) !== SUPER_ADMIN_EMAIL);
    if (!q) return delegated;
    return delegated.filter(
      (a) =>
        a.email.toLowerCase().includes(q) ||
        a.displayName.toLowerCase().includes(q) ||
        a.workshopName.toLowerCase().includes(q) ||
        a.ownerId.toLowerCase().includes(q)
    );
  }, [superAdmins, adminSearchQuery]);

  const filteredInvites = useMemo(() => {
    const q = adminSearchQuery.trim().toLowerCase();
    if (!q) return invites;
    return invites.filter(
      (i) =>
        i.email.toLowerCase().includes(q) ||
        i.displayName.toLowerCase().includes(q) ||
        i.workshopName.toLowerCase().includes(q)
    );
  }, [invites, adminSearchQuery]);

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

  const handleOpenCreateDrawer = (prefill?: {
    email?: string;
    displayName?: string;
    workshopName?: string;
    targetUid?: string;
  }) => {
    if (!canCreateAdmins) return;
    setNewAdminEmail(prefill?.email ?? '');
    setNewAdminName(prefill?.displayName ?? '');
    setNewAdminWorkshop(prefill?.workshopName ?? '');
    setNewAdminTargetUid(prefill?.targetUid ?? '');
    setNewAdminGrantCreate(false);
    setCreateError(null);
    setSelectedUid(null);
    setCreateDrawerOpen(true);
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
      await loadAll();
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
      await loadAll();
      setStatusMessage(`Extended free trial by +1 hour for ${target.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to extend trial window.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleCreateSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateAdmins) return;

    const cleanEmail = normalizeEmail(newAdminEmail);
    if (!isValidAdminEmail(cleanEmail)) {
      setCreateError('Enter a valid Google email address.');
      return;
    }
    if (cleanEmail === SUPER_ADMIN_EMAIL) {
      setCreateError(`${SUPER_ADMIN_EMAIL} is already the permanent root Super Admin.`);
      return;
    }
    if (!newAdminName.trim()) {
      setCreateError('Display name is required.');
      return;
    }

    setCreateBusy(true);
    setCreateError(null);
    setStatusMessage(null);
    setError(null);
    try {
      const result = await createOrGrantSuperAdminAccount({
        email: cleanEmail,
        displayName: newAdminName.trim(),
        workshopName: newAdminWorkshop.trim(),
        canCreateSuperAdmins: newAdminGrantCreate,
        targetUid: newAdminTargetUid.trim() || undefined,
        actorEmail: adminEmail,
      });
      setCreateDrawerOpen(false);
      setSectionTab('admins');
      await loadAll();
      setStatusMessage(
        result.mode === 'direct-uid'
          ? `Super Admin access granted directly for ${result.email} (${
              newAdminGrantCreate ? 'can create Super Admins' : 'queue review only'
            }).`
          : `Super Admin invite created for ${result.email}. Access activates automatically on their next verified Google sign-in.`
      );
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Failed to create Super Admin account.'
      );
    } finally {
      setCreateBusy(false);
    }
  };

  const handleToggleAdminPermission = async (target: SuperAdminRecord) => {
    if (!canCreateAdmins || normalizeEmail(target.email) === SUPER_ADMIN_EMAIL) return;
    setBusyUid(target.ownerId);
    setStatusMessage(null);
    setError(null);
    const nextGrant = !target.canCreateSuperAdmins;
    try {
      await updateSuperAdminAccount({
        target,
        status: target.status,
        canCreateSuperAdmins: nextGrant,
      });
      await loadAll();
      setStatusMessage(
        `${nextGrant ? 'Granted' : 'Revoked'} Super Admin creation permission for ${target.email}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update Super Admin permission.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleAdminStatus = async (target: SuperAdminRecord) => {
    if (!canCreateAdmins || normalizeEmail(target.email) === SUPER_ADMIN_EMAIL) return;
    setBusyUid(target.ownerId);
    setStatusMessage(null);
    setError(null);
    const nextStatus = target.status === 'active' ? 'suspended' : 'active';
    try {
      await updateSuperAdminAccount({
        target,
        status: nextStatus,
        canCreateSuperAdmins: target.canCreateSuperAdmins,
      });
      await loadAll();
      setStatusMessage(
        `${nextStatus === 'suspended' ? 'Suspended' : 'Reactivated'} Super Admin account ${target.email}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update Super Admin status.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleInviteStatusChange = async (
    invite: SuperAdminInviteRecord,
    nextStatus: 'pending' | 'revoked',
    nextCanCreate?: boolean
  ) => {
    if (!canCreateAdmins || invite.status === 'claimed') return;
    setBusyUid(invite.inviteId);
    setStatusMessage(null);
    setError(null);
    try {
      await updateSuperAdminInviteStatus({
        invite,
        status: nextStatus,
        canCreateSuperAdmins: nextCanCreate,
      });
      await loadAll();
      setStatusMessage(
        nextCanCreate !== undefined
          ? `Updated Super Admin creation permission for pending invite ${invite.email}.`
          : nextStatus === 'revoked'
          ? `Revoked Super Admin invite for ${invite.email}.`
          : `Re-opened Super Admin invite for ${invite.email}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update Super Admin invite.');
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
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#7C8A9F]">
            <span>
              SYSTEM &amp; ACCESS <span className="text-white/20 mx-1">/</span> SUPER ADMIN
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-0.5 text-[10px] font-mono uppercase ${
                canCreateAdmins
                  ? 'border-emerald-500/40 bg-[#0A130F] text-emerald-300'
                  : 'border-white/15 bg-[#121720] text-[#98A4B8]'
              }`}
            >
              <ShieldCheck className="w-3 h-3" aria-hidden="true" />
              {isRootAdmin
                ? 'ROOT SUPER ADMIN · CREATE ACCOUNTS GRANTED'
                : canCreateAdmins
                ? 'SUPER ADMIN · CREATE ACCOUNTS GRANTED'
                : 'SUPER ADMIN · QUEUE REVIEW ONLY'}
            </span>
          </div>
          <h1 className="mt-1.5 font-display text-xl lg:text-2xl font-bold text-white">
            Registration &amp; Super Admin Control
          </h1>
          <p className="mt-1 text-xs text-[#98A4B8]">
            Verify incoming 8-digit registration PINs, manage 1-hour free trials, and govern delegated Super Admin accounts. Root admin:{' '}
            <span className="font-mono text-[#E8EDF4]">{SUPER_ADMIN_EMAIL}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreateAdmins && (
            <button
              type="button"
              onClick={() => handleOpenCreateDrawer()}
              className="instrument-btn-primary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              Create Super Admin
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="instrument-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#E8EDF4] disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {/* Primary Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 instrument-well p-1">
          <button
            type="button"
            onClick={() => setSectionTab('queue')}
            className={`inline-flex items-center gap-2 rounded-[2px] px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              sectionTab === 'queue'
                ? 'bg-[#C83333] text-white border border-white/15'
                : 'text-[#98A4B8] hover:text-white border border-transparent'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Registration Queue</span>
            <span className="font-mono tabular-nums opacity-85">{counts.pending}</span>
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('admins')}
            className={`inline-flex items-center gap-2 rounded-[2px] px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              sectionTab === 'admins'
                ? 'bg-[#C83333] text-white border border-white/15'
                : 'text-[#98A4B8] hover:text-white border border-transparent'
            }`}
          >
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Super Admin Accounts</span>
            <span className="font-mono tabular-nums opacity-85">{adminStats.activeTotal}</span>
          </button>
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

      {sectionTab === 'queue' ? (
        <>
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
        </>
      ) : (
        <>
          {!canCreateAdmins && (
            <div className="flex items-center gap-2 rounded-[2px] border border-amber-500/35 bg-[#19150E] px-3.5 py-2.5 text-xs text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-400" aria-hidden="true" />
              <span>
                Your account has <span className="font-mono">QUEUE REVIEW ONLY</span> permission. Creating or modifying Super Admin accounts requires explicit{' '}
                <span className="font-mono">canCreateSuperAdmins</span> permission from the Root Super Admin.
              </span>
            </div>
          )}

          {/* Super Admin Telemetry Wells */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="instrument-well px-3.5 py-3">
              <p className="text-[10px] font-mono text-[#7C8A9F]">ACTIVE SUPER ADMINS</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-emerald-400">
                {adminStats.activeTotal}
              </p>
            </div>
            <div className="instrument-well px-3.5 py-3">
              <p className="text-[10px] font-mono text-[#7C8A9F]">CAN CREATE ADMINS</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-[#E8EDF4]">
                {adminStats.canCreateTotal}
              </p>
            </div>
            <div className="instrument-well px-3.5 py-3">
              <p className="text-[10px] font-mono text-[#7C8A9F]">PENDING INVITES</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-amber-400">
                {adminStats.pendingInvites}
              </p>
            </div>
            <div className="instrument-well px-3.5 py-3">
              <p className="text-[10px] font-mono text-[#7C8A9F]">SUSPENDED / REVOKED</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-bold text-[#C83333]">
                {adminStats.suspendedOrRevoked}
              </p>
            </div>
          </div>

          {/* Search bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#98A4B8]">
              Active Super Admins sign in via verified Google OAuth. New email invitations claim their role automatically on first verified login.
            </div>
            <div className="relative w-full sm:w-72">
              <Search
                className="w-3.5 h-3.5 text-[#647185] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={adminSearchQuery}
                onChange={(e) => setAdminSearchQuery(e.target.value)}
                placeholder="Search admin email, name, UID..."
                aria-label="Search Super Admin accounts"
                className="instrument-well w-full pl-9 pr-3 py-2 text-xs text-white placeholder:text-[#647185] focus:border-[#C83333] focus:outline-none"
              />
            </div>
          </div>

          {/* Active Super Admin Directory */}
          <div className="instrument-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 bg-[#121720] px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#E8EDF4]">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>Authorized Super Admin Accounts</span>
              </div>
              <span className="font-mono text-[11px] text-[#7C8A9F]">
                {1 + filteredSuperAdmins.length} shown
              </span>
            </div>

            {loading ? (
              <div className="py-10 text-center text-xs font-mono text-[#647185]">
                Loading Super Admin directory...
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 bg-[#151B25] text-[10px] font-mono uppercase text-[#7C8A9F]">
                      <th className="py-2.5 px-4 font-semibold">Admin / Email</th>
                      <th className="py-2.5 px-4 font-semibold">Workshop</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-4 font-semibold">Create Super Admins</th>
                      <th className="py-2.5 px-4 font-semibold">Granted By</th>
                      <th className="py-2.5 px-4 font-semibold">Updated</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6 bg-[#0D1117]">
                    {/* Permanent Root Super Admin Row */}
                    <tr className="bg-[#11161F]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-white">Root Super Admin</p>
                          <span className="rounded-[2px] border border-[#C83333]/50 bg-[#1B1113] px-1.5 py-0.5 font-mono text-[10px] text-red-200">
                            ROOT
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-[#7C8A9F]">{SUPER_ADMIN_EMAIL}</p>
                      </td>
                      <td className="py-3 px-4 text-[#98A4B8]">RAMTi HQ</td>
                      <td className="py-3 px-4 font-mono uppercase text-[11px] font-semibold text-emerald-400">
                        active
                      </td>
                      <td className="py-3 px-4 font-mono uppercase text-[11px] font-semibold text-emerald-300">
                        GRANTED (PERMANENT)
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#7C8A9F]">System Root</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-[#647185]">Locked</td>
                      <td className="py-3 px-4 text-right font-mono text-[11px] text-[#647185]">
                        Protected Root
                      </td>
                    </tr>

                    {filteredSuperAdmins.map((adm) => {
                      const isBusy = busyUid === adm.ownerId;
                      return (
                        <tr key={adm.ownerId} className="hover:bg-[#141B26] transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-medium text-[#E8EDF4]">{adm.displayName}</p>
                            <p className="font-mono text-[11px] text-[#7C8A9F]">{adm.email}</p>
                            <p className="font-mono text-[10px] text-[#647185]">
                              UID {adm.ownerId.slice(0, 14)}…
                            </p>
                          </td>
                          <td className="py-3 px-4 text-[#98A4B8]">{adm.workshopName || '—'}</td>
                          <td
                            className={`py-3 px-4 font-mono uppercase text-[11px] font-semibold ${
                              adm.status === 'active' ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {adm.status}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase ${
                                adm.canCreateSuperAdmins
                                  ? 'border-emerald-500/40 bg-[#0A130F] text-emerald-300'
                                  : 'border-white/12 bg-[#121720] text-[#98A4B8]'
                              }`}
                            >
                              {adm.canCreateSuperAdmins ? 'GRANTED' : 'QUEUE ONLY'}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-[#98A4B8]">
                            {adm.grantedBy || '—'}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-[#647185] whitespace-nowrap">
                            {formatDateTime(adm.updatedAtMs)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {canCreateAdmins ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleToggleAdminPermission(adm)}
                                  className="instrument-btn-secondary px-2.5 py-1 text-[11px] font-medium text-[#E8EDF4] hover:border-[#C83333] disabled:opacity-50"
                                >
                                  {adm.canCreateSuperAdmins ? 'Revoke Create' : 'Grant Create'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleToggleAdminStatus(adm)}
                                  className={`rounded-[2px] border px-2.5 py-1 text-[11px] font-medium disabled:opacity-50 ${
                                    adm.status === 'active'
                                      ? 'border-red-600/45 bg-[#1B1113] text-red-200 hover:bg-[#271519]'
                                      : 'border-emerald-600/45 bg-[#0A130F] text-emerald-300 hover:bg-[#0F1E17]'
                                  }`}
                                >
                                  {adm.status === 'active' ? 'Suspend' : 'Reactivate'}
                                </button>
                              </div>
                            ) : (
                              <span className="font-mono text-[11px] text-[#647185]">Read Only</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pending / Historical Email Invitations */}
          <div className="instrument-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 bg-[#121720] px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#E8EDF4]">
                <MailCheck className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>Pre-Authorized Google Email Invitations</span>
              </div>
              <span className="font-mono text-[11px] text-[#7C8A9F]">
                {filteredInvites.length} record{filteredInvites.length === 1 ? '' : 's'}
              </span>
            </div>

            {filteredInvites.length === 0 ? (
              <div className="py-10 text-center text-xs font-mono text-[#647185]">
                No Super Admin email invitations created yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 bg-[#151B25] text-[10px] font-mono uppercase text-[#7C8A9F]">
                      <th className="py-2.5 px-4 font-semibold">Invited Google Email</th>
                      <th className="py-2.5 px-4 font-semibold">Workshop</th>
                      <th className="py-2.5 px-4 font-semibold">Invite Status</th>
                      <th className="py-2.5 px-4 font-semibold">Create Super Admins</th>
                      <th className="py-2.5 px-4 font-semibold">Invited By</th>
                      <th className="py-2.5 px-4 font-semibold">Updated</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6 bg-[#0D1117]">
                    {filteredInvites.map((inv) => {
                      const isBusy = busyUid === inv.inviteId;
                      const statusTone =
                        inv.status === 'claimed'
                          ? 'text-emerald-400'
                          : inv.status === 'pending'
                          ? 'text-amber-300'
                          : 'text-red-400';

                      return (
                        <tr key={inv.inviteId} className="hover:bg-[#141B26] transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-medium text-[#E8EDF4]">{inv.displayName}</p>
                            <p className="font-mono text-[11px] text-[#7C8A9F]">{inv.email}</p>
                          </td>
                          <td className="py-3 px-4 text-[#98A4B8]">{inv.workshopName || '—'}</td>
                          <td className={`py-3 px-4 font-mono uppercase text-[11px] font-semibold ${statusTone}`}>
                            {inv.status}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase ${
                                inv.canCreateSuperAdmins
                                  ? 'border-emerald-500/40 bg-[#0A130F] text-emerald-300'
                                  : 'border-white/12 bg-[#121720] text-[#98A4B8]'
                              }`}
                            >
                              {inv.canCreateSuperAdmins ? 'GRANTED' : 'QUEUE ONLY'}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-[#98A4B8]">
                            {inv.invitedBy || '—'}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-[#647185] whitespace-nowrap">
                            {formatDateTime(inv.updatedAtMs)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {inv.status === 'claimed' ? (
                              <span className="font-mono text-[11px] text-[#647185]">
                                Claimed ({inv.claimedUid?.slice(0, 8)}…)
                              </span>
                            ) : canCreateAdmins ? (
                              <div className="inline-flex items-center gap-1.5">
                                {inv.status === 'pending' && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleInviteStatusChange(
                                        inv,
                                        'pending',
                                        !inv.canCreateSuperAdmins
                                      )
                                    }
                                    className="instrument-btn-secondary px-2.5 py-1 text-[11px] font-medium text-[#E8EDF4] hover:border-[#C83333] disabled:opacity-50"
                                  >
                                    {inv.canCreateSuperAdmins ? 'Revoke Create' : 'Grant Create'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleInviteStatusChange(
                                      inv,
                                      inv.status === 'pending' ? 'revoked' : 'pending'
                                    )
                                  }
                                  className={`rounded-[2px] border px-2.5 py-1 text-[11px] font-medium disabled:opacity-50 ${
                                    inv.status === 'pending'
                                      ? 'border-red-600/45 bg-[#1B1113] text-red-200 hover:bg-[#271519]'
                                      : 'border-emerald-600/45 bg-[#0A130F] text-emerald-300 hover:bg-[#0F1E17]'
                                  }`}
                                >
                                  {inv.status === 'pending' ? 'Revoke Invite' : 'Re-open'}
                                </button>
                              </div>
                            ) : (
                              <span className="font-mono text-[11px] text-[#647185]">Read Only</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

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
              {canCreateAdmins && normalizeEmail(selectedRecord.email) !== SUPER_ADMIN_EMAIL && (
                <button
                  type="button"
                  onClick={() =>
                    handleOpenCreateDrawer({
                      email: selectedRecord.email,
                      displayName: selectedRecord.displayName,
                      workshopName: selectedRecord.workshopName,
                      targetUid: selectedRecord.ownerId,
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-[2px] border border-white/15 bg-[#121720] px-3 py-2 text-xs font-medium text-[#E8EDF4] hover:border-[#C83333]"
                >
                  <UserPlus className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
                  Promote to Super Admin
                </button>
              )}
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

      {/* Create Super Admin Account Slide-Over Drawer */}
      <InstrumentDrawer
        open={createDrawerOpen && canCreateAdmins}
        onClose={() => setCreateDrawerOpen(false)}
        side="right"
        widthClass="max-w-[480px]"
        title="Create Super Admin Account"
        subtitle="Authorize a verified Google user with Super Admin privileges."
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateDrawerOpen(false)}
              disabled={createBusy}
              className="instrument-btn-secondary px-3.5 py-2 text-xs font-medium text-[#98A4B8] hover:text-white disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-super-admin-form"
              disabled={createBusy}
              className="instrument-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              {createBusy
                ? 'Authorizing...'
                : newAdminTargetUid.trim()
                ? 'Grant Direct Super Admin'
                : 'Create Super Admin Invite'}
            </button>
          </div>
        }
      >
        <form
          id="create-super-admin-form"
          onSubmit={(e) => void handleCreateSuperAdmin(e)}
          className="space-y-4"
        >
          <div className="instrument-well p-3 text-xs leading-relaxed text-[#98A4B8]">
            Specify a Google account email to pre-authorize it. If you include an existing engineer&apos;s Firebase UID (or promote from the Registration Queue), access activates immediately; otherwise, the invite activates atomically upon their next verified Google sign-in.
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="new-admin-email"
              className="block text-xs font-semibold text-[#E8EDF4]"
            >
              Google Account Email <span className="text-[#C83333]">*</span>
            </label>
            <input
              id="new-admin-email"
              type="email"
              required
              maxLength={200}
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              placeholder="lead.calibrator@gmail.com"
              className="instrument-well w-full px-3 py-2 font-mono text-xs text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="new-admin-name"
              className="block text-xs font-semibold text-[#E8EDF4]"
            >
              Display Name <span className="text-[#C83333]">*</span>
            </label>
            <input
              id="new-admin-name"
              type="text"
              required
              maxLength={120}
              value={newAdminName}
              onChange={(e) => setNewAdminName(e.target.value)}
              placeholder="Alex Mercer"
              className="instrument-well w-full px-3 py-2 text-xs text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="new-admin-workshop"
              className="block text-xs font-semibold text-[#E8EDF4]"
            >
              Workshop / Team (Optional)
            </label>
            <input
              id="new-admin-workshop"
              type="text"
              maxLength={120}
              value={newAdminWorkshop}
              onChange={(e) => setNewAdminWorkshop(e.target.value)}
              placeholder="RAMTi Euro Performance Lab"
              className="instrument-well w-full px-3 py-2 text-xs text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="new-admin-uid"
              className="block text-xs font-semibold text-[#E8EDF4]"
            >
              Target Firebase UID (Optional — Immediate Activation)
            </label>
            <input
              id="new-admin-uid"
              type="text"
              maxLength={128}
              value={newAdminTargetUid}
              onChange={(e) => setNewAdminTargetUid(e.target.value)}
              placeholder="Leave blank to issue verified email invite"
              className="instrument-well w-full px-3 py-2 font-mono text-xs text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none"
            />
          </div>

          <div className="border-t border-white/10 pt-3">
            <label className="flex items-start gap-3 cursor-pointer select-none instrument-well p-3">
              <input
                type="checkbox"
                checked={newAdminGrantCreate}
                onChange={(e) => setNewAdminGrantCreate(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#C83333] rounded-[2px] border border-white/20 bg-[#080B0F]"
              />
              <span className="space-y-1">
                <span className="block text-xs font-semibold text-[#E8EDF4]">
                  Grant permission to create other Super Admin accounts
                </span>
                <span className="block text-[11px] leading-relaxed text-[#98A4B8]">
                  When checked, this Super Admin can also authorize new Super Admin accounts, toggle delegation permissions, and suspend non-root Super Admins. Leave unchecked for Queue Review Only access.
                </span>
              </span>
            </label>
          </div>

          {createError && (
            <div className="rounded-[2px] border border-[#C83333]/50 bg-[#1B1113] px-3 py-2 text-xs text-red-200">
              {createError}
            </div>
          )}
        </form>
      </InstrumentDrawer>
    </div>
  );
};
