import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  FolderTree,
  Layers,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import {
  isValidRegistrationPin,
  sanitizePinInput,
} from '../utils/accessControl';

const HERO_PCB_IMAGE = '/src/assets/images/ecu_workbench_banner_1797851311320.jpg';
const TURBO_IMAGE = '/src/assets/images/diesel_turbo_header_1797851311710.jpg';
const RAMTI_LOGO = '/src/assets/images/ramti_emblem_mark_1797851310784.jpg';

interface LandingPageViewProps {
  onStartGoogleTrial: () => Promise<void>;
  signingIn: boolean;
  authError: string | null;
  signedInEmail?: string | null;
  signedInName?: string | null;
  hasUnverifiedEmail?: boolean;
  onSignOut?: () => Promise<void>;
  onSubmitPinRegistration?: (params: {
    displayName: string;
    workshopName: string;
    pin: string;
  }) => Promise<void>;
}

export const LandingPageView: React.FC<LandingPageViewProps> = ({
  onStartGoogleTrial,
  signingIn,
  authError,
  signedInEmail,
  signedInName,
  hasUnverifiedEmail,
  onSignOut,
  onSubmitPinRegistration,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [turboImgFailed, setTurboImgFailed] = useState(false);

  const [displayName, setDisplayName] = useState(signedInName || '');
  const [workshopName, setWorkshopName] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const pinValid = isValidRegistrationPin(pin);
  const pinsMatch = pin.length === 8 && pin === confirmPin;

  const handlePinFormSubmit = async (e: React.FormEvent) => {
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

    if (!signedInEmail || !onSubmitPinRegistration) {
      setFormError('Sign in with Google first to link your 8-digit PIN to a verified account and begin your 1-hour free trial.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitPinRegistration({
        displayName: displayName.trim() || signedInName || signedInEmail.split('@')[0],
        workshopName: workshopName.trim(),
        pin,
      });
      setFormSuccess(`Registration submitted with PIN ending in •••• ${pin.slice(-4)}. Awaiting Super Admin approval.`);
      setPin('');
      setConfirmPin('');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to submit registration right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen console-grid-bg text-[#E8EDF4]">
      {/* Strict 3-Zone Opaque Console Header */}
      <header className="sticky top-0 z-30 h-14 border-b border-white/10 bg-[#0D1117] shadow-[inset_0_-1px_0_rgba(255,255,255,0.03)]">
        <div className="mx-auto flex h-full max-w-[1240px] items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            className="flex items-center gap-2.5 font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            <img
              src={RAMTI_LOGO}
              alt="RAMTi Trademark Emblem"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-[2px] object-cover border border-white/15 bg-[#080B0F]"
            />
            <span>RAMTi</span>
          </a>

          <nav
            aria-label="Primary Landing Navigation"
            className="hidden md:flex items-center gap-6 text-xs font-medium text-[#98A4B8]"
          >
            <a href="#capabilities" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#trial" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Free Trial
            </a>
            <a href="#register" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Register
            </a>
          </nav>

          <button
            type="button"
            onClick={() => void onStartGoogleTrial()}
            disabled={signingIn}
            className="instrument-btn-primary px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {signingIn ? 'Signing In...' : 'Start 1-Hour Trial'}
          </button>
        </div>
      </header>

      <main id="top">
        {/* Hero Split Section */}
        <section className="mx-auto max-w-[1240px] px-4 pt-10 pb-10 sm:px-6 lg:px-8 lg:pt-14 lg:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <div className="flex items-center gap-2 text-[11px] font-mono text-[#7C8A9F] mb-4">
                <span className="text-[#C83333] font-semibold">RAMTi</span>
                <span className="text-white/20">/</span>
                <span>ECU REMAPPING PLATFORM</span>
                <span className="text-white/20">/</span>
                <span>PWA</span>
              </div>

              <h1
                className="font-display font-bold tracking-tight text-white leading-[1.08]"
                style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.5rem)' }}
              >
                Precision ECU Analysis, Hybrid AI &amp; Map Pack Engineering
              </h1>

              <p className="mt-4 text-[15px] leading-relaxed text-[#98A4B8] max-w-[54ch]">
                Inspect original and comparison binary files, parse A2L/JSON/CSV map packs, run
                SHA-256 and CRC32 integrity verification, and visualize gasoline or diesel
                calibration surfaces from one offline-ready instrument console.
              </p>

              {hasUnverifiedEmail && (
                <div className="mt-5 rounded-[2px] border border-amber-500/40 bg-[#1A1610] px-4 py-3 text-xs text-amber-200">
                  Your Google email ({signedInEmail}) is not yet verified. Verify your address or
                  sign in with a verified Google account to start your trial.
                  {onSignOut && (
                    <button
                      type="button"
                      onClick={() => void onSignOut()}
                      className="ml-3 underline text-white hover:text-amber-100"
                    >
                      Sign Out
                    </button>
                  )}
                </div>
              )}

              {authError && (
                <div className="mt-5 rounded-[2px] border border-[#C83333]/50 bg-[#1B1113] px-4 py-3 text-xs text-red-200">
                  {authError}
                </div>
              )}

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void onStartGoogleTrial()}
                  disabled={signingIn}
                  className="instrument-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 min-h-[42px] whitespace-nowrap"
                >
                  <span>{signingIn ? 'Opening Google Sign-In...' : 'Start 1-Hour Free Trial with Google'}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
                <a
                  href="#register"
                  className="instrument-btn-secondary inline-flex items-center justify-center px-4 py-2.5 text-xs font-semibold text-[#E8EDF4] min-h-[42px] whitespace-nowrap"
                >
                  Register with 8-Digit PIN
                </a>
              </div>

              <p className="mt-3.5 text-[11px] font-mono text-[#647185]">
                60-minute access begins on first verified Google Sign-In. Continued access requires Super Admin approval.
              </p>
            </div>

            <div className="lg:col-span-6 instrument-panel relative overflow-hidden min-h-[280px] lg:min-h-[400px]">
              {!heroImgFailed ? (
                <img
                  src={HERO_PCB_IMAGE}
                  alt="Macro view of automotive ECU circuit board on dark engineering bench"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover opacity-90"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-[#0D1117] p-8 text-center">
                  <Cpu className="w-12 h-12 text-[#647185]" aria-hidden="true" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#080B0F]/92 via-[#080B0F]/20 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 border-t border-white/10 bg-[#080B0F]/85 backdrop-blur-[2px] px-5 py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#E8EDF4]">
                    Gasoline &amp; Diesel Reference Coverage
                  </p>
                  <p className="mt-0.5 text-[11px] font-mono text-[#98A4B8]">
                    Bosch · Denso · Delphi · Continental · Siemens / VDO
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Ruled Technical Coverage Strip */}
          <div className="mt-8 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="instrument-well px-4 py-3.5">
              <p className="font-mono tabular-nums text-2xl font-bold text-white">8</p>
              <p className="mt-1 text-[11px] font-mono text-[#7C8A9F]">ECU REFERENCE FAMILIES</p>
            </div>
            <div className="instrument-well px-4 py-3.5">
              <p className="font-mono tabular-nums text-2xl font-bold text-white">20</p>
              <p className="mt-1 text-[11px] font-mono text-[#7C8A9F]">MD1CP004 CATEGORIES</p>
            </div>
            <div className="instrument-well px-4 py-3.5">
              <p className="font-mono tabular-nums text-2xl font-bold text-white">60 min</p>
              <p className="mt-1 text-[11px] font-mono text-[#7C8A9F]">SERVER-TRACKED TRIAL</p>
            </div>
            <div className="instrument-well px-4 py-3.5">
              <p className="font-display text-lg font-bold text-white">Offline-First</p>
              <p className="mt-1 text-[11px] font-mono text-[#7C8A9F]">INDEXEDDB &amp; CLOUD SYNC</p>
            </div>
          </div>
        </section>

        {/* Capabilities Bento */}
        <section id="capabilities" className="scroll-mt-20 mx-auto max-w-[1240px] px-4 py-12 sm:px-6 lg:px-8 border-t border-white/10">
          <div className="max-w-2xl">
            <p className="text-[11px] font-mono text-[#C83333] uppercase">System Architecture</p>
            <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-white">
              Engineering tools built for traceable verification
            </h2>
            <p className="mt-2.5 text-sm text-[#98A4B8] leading-relaxed">
              Every module separates measured logs, calculated estimates, and unverified sandbox models so calibration decisions remain anchored to verifiable files.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 instrument-panel overflow-hidden flex flex-col justify-between">
              <div className="p-6">
                <p className="text-[11px] font-mono text-[#7C8A9F]">01 // MAP PACKS &amp; CHECKSUM SAFETY</p>
                <h3 className="mt-2 text-lg font-bold text-white">
                  A2L, JSON &amp; CSV parser with proprietary safety gating
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-[#98A4B8] leading-relaxed max-w-[60ch]">
                  Import licensed definition files into a searchable folder tree, compute real SHA-256 and IEEE 802.3 CRC32 hashes, and block unsupported Bosch, Delphi, and Siemens checksum writes without external plugins.
                </p>
              </div>
              <div className="relative h-48 border-t border-white/10 bg-[#080B0F]">
                {!turboImgFailed ? (
                  <img
                    src={TURBO_IMAGE}
                    alt="Machined billet turbocharger housing and common-rail fuel injector"
                    referrerPolicy="no-referrer"
                    onError={() => setTurboImgFailed(true)}
                    className="w-full h-full object-cover opacity-70"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <FolderTree className="w-10 h-10 text-[#647185]" aria-hidden="true" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#121720] via-transparent to-transparent" />
              </div>
            </div>

            <div className="instrument-panel p-6 flex flex-col justify-between">
              <div>
                <p className="text-[11px] font-mono text-[#7C8A9F]">02 // 2D &amp; 3D SURFACES</p>
                <h3 className="mt-2 text-lg font-bold text-white">
                  Interactive calibration inspection
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-[#98A4B8] leading-relaxed">
                  Compare original versus comparison tables across diesel boost, rail pressure, gasoline spark advance, and lambda maps in 2D heatmaps and WebGL 3D surfaces.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-white/8 text-[11px] font-mono text-[#7C8A9F] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#C83333] shrink-0" aria-hidden="true" />
                <span>Original vs. comparison deltas</span>
              </div>
            </div>

            <div className="instrument-panel p-6">
              <p className="text-[11px] font-mono text-[#7C8A9F]">03 // HYBRID AI ROUTER</p>
              <h3 className="mt-2 text-base font-bold text-white">
                Google Gemini &amp; local Ollama orchestration
              </h3>
              <p className="mt-2 text-xs sm:text-sm text-[#98A4B8] leading-relaxed">
                Routes advanced technical reasoning to Gemini through the backend proxy and keeps private document Q&amp;A local on Ollama—never substituting silently when offline.
              </p>
            </div>

            <div className="lg:col-span-2 instrument-panel p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <p className="text-[11px] font-mono text-[#7C8A9F]">04 // FILE INTEGRITY &amp; HARDWARE BOUNDARIES</p>
                <h3 className="mt-2 text-base font-bold text-white">
                  Binary comparison without speculative flashing claims
                </h3>
                <p className="mt-2 text-xs sm:text-sm text-[#98A4B8] leading-relaxed max-w-[58ch]">
                  Original BIN/FULL FLASH/EEPROM uploads stay preserved in IndexedDB with cryptographic digests. RAMTi clearly separates diagnostic OBD-II tools from validated bench programmers.
                </p>
              </div>
              <div className="instrument-well shrink-0 px-3 py-2 flex items-center gap-2 text-xs font-mono text-[#E8EDF4]">
                <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span className="whitespace-nowrap">SHA-256 PRESERVED</span>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow & 1-Hour Free Trial + 8-Digit PIN Registration */}
        <section id="workflow" className="scroll-mt-20 mx-auto max-w-[1240px] px-4 py-12 sm:px-6 lg:px-8 border-t border-white/10">
          <div id="trial" className="scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5">
              <p className="text-[11px] font-mono text-[#C83333] uppercase">Access Control</p>
              <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-white">
                1-hour free trial &amp; 8&#8209;digit PIN approval
              </h2>
              <p className="mt-2.5 text-sm text-[#98A4B8] leading-relaxed">
                Evaluate the full RAMTi console immediately after Google sign-in. To keep access active after 60 minutes, submit your chosen 8-digit numeric PIN for Super Admin verification.
              </p>

              <div className="mt-6 divide-y divide-white/8 border-y border-white/10">
                <div className="py-4">
                  <p className="font-mono text-[11px] text-[#C83333]">STEP 01</p>
                  <p className="mt-1 text-sm text-white font-semibold">Start your 60-minute trial</p>
                  <p className="mt-1 text-xs text-[#98A4B8]">
                    Your trial window begins automatically using a server-recorded timestamp that cannot be reset from device settings.
                  </p>
                </div>

                <div className="py-4">
                  <p className="font-mono text-[11px] text-[#C83333]">STEP 02</p>
                  <p className="mt-1 text-sm text-white font-semibold">Choose your 8-digit registration PIN</p>
                  <p className="mt-1 text-xs text-[#98A4B8]">
                    RAMTi hashes your 8-digit PIN with a per-account salt (SHA-256) and stores only the digest plus the last 4 digits.
                  </p>
                </div>

                <div className="py-4">
                  <p className="font-mono text-[11px] text-[#C83333]">STEP 03</p>
                  <p className="mt-1 text-sm text-white font-semibold">Super Admin approval</p>
                  <p className="mt-1 text-xs text-[#98A4B8]">
                    Share your 8-digit PIN directly with the RAMTi Super Admin. Once verified and approved, your console unlocks automatically.
                  </p>
                </div>
              </div>
            </div>

            {/* Interactive 8-Digit PIN Registration Panel */}
            <div id="register" className="scroll-mt-20 lg:col-span-7 instrument-panel overflow-hidden">
              <div className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#151B25] px-6 py-4">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    8-Digit PIN Registration
                  </h3>
                  <p className="mt-0.5 text-xs text-[#98A4B8]">
                    Request ongoing RAMTi workstation access linked to your verified Google account.
                  </p>
                </div>
                <Lock className="w-4 h-4 text-[#C83333] shrink-0" aria-hidden="true" />
              </div>

              <form onSubmit={handlePinFormSubmit} className="p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-display-name" className="block text-[11px] font-mono uppercase text-[#98A4B8] mb-1.5">
                      Full Name
                    </label>
                    <input
                      id="reg-display-name"
                      type="text"
                      maxLength={120}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Marco Santos"
                      className="instrument-well w-full px-3.5 py-2.5 text-sm text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none min-h-[42px]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-workshop" className="block text-[11px] font-mono uppercase text-[#98A4B8] mb-1.5">
                      Workshop / Lab Name
                    </label>
                    <input
                      id="reg-workshop"
                      type="text"
                      maxLength={120}
                      value={workshopName}
                      onChange={(e) => setWorkshopName(e.target.value)}
                      placeholder="e.g. Precision Diesel Lab"
                      className="instrument-well w-full px-3.5 py-2.5 text-sm text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none min-h-[42px]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="reg-pin" className="text-[11px] font-mono uppercase text-[#98A4B8]">
                        8-Digit Numeric PIN
                      </label>
                      <span className={`font-mono tabular-nums text-[11px] ${pinValid ? 'text-emerald-400' : 'text-[#647185]'}`}>
                        {pin.length} / 8
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        id="reg-pin"
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        autoComplete="new-password"
                        maxLength={8}
                        value={pin}
                        onChange={(e) => setPin(sanitizePinInput(e.target.value))}
                        placeholder="00000000"
                        className="instrument-well w-full px-3.5 pr-11 py-2.5 font-mono tabular-nums tracking-[0.22em] text-sm text-white placeholder:text-[#4F5A6B] placeholder:tracking-[0.22em] focus:border-[#C83333] focus:outline-none min-h-[42px]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((prev) => !prev)}
                        aria-label={showPin ? 'Hide 8-digit PIN' : 'Show 8-digit PIN'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#647185] hover:text-white"
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="reg-pin-confirm" className="text-[11px] font-mono uppercase text-[#98A4B8]">
                        Confirm 8-Digit PIN
                      </label>
                      {confirmPin.length > 0 && (
                        <span className={`text-[11px] font-mono ${pinsMatch ? 'text-emerald-400' : 'text-red-400'}`}>
                          {pinsMatch ? 'MATCH' : 'MISMATCH'}
                        </span>
                      )}
                    </div>
                    <input
                      id="reg-pin-confirm"
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete="new-password"
                      maxLength={8}
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(sanitizePinInput(e.target.value))}
                      placeholder="00000000"
                      className="instrument-well w-full px-3.5 py-2.5 font-mono tabular-nums tracking-[0.22em] text-sm text-white placeholder:text-[#4F5A6B] placeholder:tracking-[0.22em] focus:border-[#C83333] focus:outline-none min-h-[42px]"
                    />
                  </div>
                </div>

                {formError && (
                  <p role="alert" className="text-xs text-red-200 bg-[#1B1113] border border-[#C83333]/45 rounded-[2px] px-3.5 py-2.5">
                    {formError}
                  </p>
                )}

                {formSuccess && (
                  <p className="flex items-center gap-2 text-xs text-emerald-300 bg-[#0A130F] border border-emerald-600/40 rounded-[2px] px-3.5 py-2.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{formSuccess}</span>
                  </p>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting || signingIn}
                    className="instrument-btn-primary px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 min-h-[42px] whitespace-nowrap"
                  >
                    {submitting ? 'Submitting Registration...' : 'Submit Registration Request'}
                  </button>
                  {!signedInEmail && (
                    <button
                      type="button"
                      onClick={() => void onStartGoogleTrial()}
                      disabled={signingIn}
                      className="instrument-btn-secondary px-4 py-2.5 text-xs font-semibold text-[#E8EDF4] disabled:opacity-60 min-h-[42px] whitespace-nowrap"
                    >
                      Sign In with Google First
                    </button>
                  )}
                </div>

                <p className="text-[11px] font-mono text-[#647185]">
                  Your 8-digit PIN is hashed with a unique per-account salt (SHA-256) in your browser before storage. Only the hash and last 4 digits are saved to Firestore.
                </p>
              </form>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Console Footer */}
      <footer className="border-t border-white/10 bg-[#0A0E14]">
        <div className="mx-auto flex max-w-[1240px] flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-4 py-7 sm:px-6 lg:px-8 text-xs text-[#647185]">
          <div className="flex items-center gap-2.5">
            <img
              src={RAMTI_LOGO}
              alt="RAMTi Emblem"
              referrerPolicy="no-referrer"
              className="w-6 h-6 rounded-[2px] object-cover border border-white/10"
            />
            <span className="font-display font-bold text-[#E8EDF4]">RAMTi</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[11px]">Automotive ECU Remapping Platform</span>
          </div>
          <p className="max-w-md sm:text-right text-[11px]">
            All AI interpretations and calibration views require independent engineering verification before any physical ECU operation.
          </p>
        </div>
      </footer>
    </div>
  );
};
