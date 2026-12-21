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
    <div className="min-h-screen bg-[#0C0F14] text-[#E6EBF2]">
      {/* Strict 3-Zone Top Bar Contract (Opaque sticky background to prevent scroll bleed) */}
      <header className="sticky top-0 z-30 h-16 border-b border-white/8 bg-[#0C0F14]">
        <div className="mx-auto flex h-full max-w-[1240px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            RAMTi
          </a>

          <nav
            aria-label="Primary Landing Navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#9BA6B8]"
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
            className="rounded-md bg-[#C83333] px-4 py-2 text-xs font-semibold text-white hover:bg-[#DC3C3C] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            {signingIn ? 'Signing In...' : 'Start 1-Hour Trial'}
          </button>
        </div>
      </header>

      <main id="top">
        {/* Hero Split Section */}
        <section className="mx-auto max-w-[1240px] px-4 pt-12 pb-10 sm:px-6 lg:px-8 lg:pt-16 lg:pb-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <div className="flex items-center gap-3 mb-5">
                <img
                  src={RAMTI_LOGO}
                  alt="RAMTi Trademark Emblem"
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded object-cover bg-[#131820]"
                />
                <span className="text-xs font-medium text-[#9BA6B8]">
                  ECU Remapping Platform · Standalone PWA
                </span>
              </div>

              <h1
                className="font-display font-bold tracking-tight text-white leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.75rem)' }}
              >
                Precision ECU Analysis, Hybrid AI &amp; Map Pack Engineering
              </h1>

              <p className="mt-5 text-[15px] sm:text-base leading-relaxed text-[#9BA6B8] max-w-[54ch]">
                Inspect original and comparison binary files, parse A2L/JSON/CSV map packs, run
                SHA-256 and CRC32 integrity verification, and visualize gasoline or diesel
                calibration surfaces from one offline-ready workstation.
              </p>

              {hasUnverifiedEmail && (
                <div className="mt-5 rounded-md border border-amber-500/35 bg-[#1A212C] px-4 py-3 text-xs text-amber-200">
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
                <div className="mt-5 rounded-md border border-[#C83333]/50 bg-[#1A1214] px-4 py-3 text-xs text-red-200">
                  {authError}
                </div>
              )}

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => void onStartGoogleTrial()}
                  disabled={signingIn}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-[#C83333] px-6 py-3 text-sm font-semibold text-white hover:bg-[#DC3C3C] disabled:opacity-60 transition-colors min-h-[44px] whitespace-nowrap"
                >
                  <span>{signingIn ? 'Opening Google Sign-In...' : 'Start 1-Hour Free Trial with Google'}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
                <a
                  href="#register"
                  className="text-sm font-medium text-[#9BA6B8] hover:text-white underline underline-offset-4 transition-colors whitespace-nowrap py-2"
                >
                  Register with 8-Digit PIN
                </a>
              </div>

              <p className="mt-4 text-xs text-[#6C788B]">
                60-minute full access starts on first verified Google Sign-In. Ongoing access requires Super Admin approval.
              </p>
            </div>

            <div className="lg:col-span-6 relative overflow-hidden rounded-lg border border-white/10 bg-[#131820] min-h-[280px] lg:min-h-[420px]">
              {!heroImgFailed ? (
                <img
                  src={HERO_PCB_IMAGE}
                  alt="Macro view of automotive ECU circuit board on dark engineering bench"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#131820] to-[#0C0F14] p-8 text-center">
                  <Cpu className="w-12 h-12 text-[#6C788B]" aria-hidden="true" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0C0F14]/90 via-[#0C0F14]/25 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-6 flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[#E6EBF2]">
                    Gasoline &amp; Diesel Reference Coverage
                  </p>
                  <p className="mt-0.5 text-xs text-[#9BA6B8]">
                    Bosch · Denso · Delphi · Continental · Siemens / VDO
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Full-Width Factual Coverage Strip */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 border-y border-white/10 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
            <div className="py-5 pr-4">
              <p className="font-mono tabular-nums text-2xl font-semibold text-white">8</p>
              <p className="mt-1 text-xs text-[#9BA6B8]">ECU Reference Families</p>
            </div>
            <div className="py-5 lg:px-6">
              <p className="font-mono tabular-nums text-2xl font-semibold text-white">20</p>
              <p className="mt-1 text-xs text-[#9BA6B8]">MD1CP004 Taxonomy Categories</p>
            </div>
            <div className="py-5 pr-4 lg:px-6">
              <p className="font-mono tabular-nums text-2xl font-semibold text-white">60 min</p>
              <p className="mt-1 text-xs text-[#9BA6B8]">Server-Tracked Free Trial</p>
            </div>
            <div className="py-5 lg:pl-6">
              <p className="font-display text-xl font-semibold text-white">Offline-First</p>
              <p className="mt-1 text-xs text-[#9BA6B8]">Local IndexedDB &amp; Cloud Sync</p>
            </div>
          </div>
        </section>

        {/* Asymmetric Capabilities Bento */}
        <section id="capabilities" className="scroll-mt-20 mx-auto max-w-[1240px] px-4 py-14 sm:px-6 lg:px-8 border-t border-white/8">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Engineering tools built for traceable verification
            </h2>
            <p className="mt-3 text-sm sm:text-[15px] text-[#9BA6B8] leading-relaxed">
              Every module separates measured logs, calculated estimates, and unverified sandbox models so calibration decisions stay grounded in traceable files.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-lg border border-white/10 bg-[#131820] overflow-hidden flex flex-col justify-between">
              <div className="p-6 sm:p-8">
                <p className="text-xs font-mono text-[#9BA6B8]">01. Map Packs &amp; Checksum Safety</p>
                <h3 className="mt-2 text-xl font-semibold text-white">
                  A2L, JSON &amp; CSV parser with proprietary safety gating
                </h3>
                <p className="mt-2 text-sm text-[#9BA6B8] leading-relaxed max-w-[60ch]">
                  Import licensed definition files into a searchable folder browser, compute real SHA-256 and IEEE 802.3 CRC32 hashes, and block unsupported Bosch, Delphi, and Siemens checksum writes without external plugins.
                </p>
              </div>
              <div className="relative h-48 sm:h-56 border-t border-white/8 bg-[#0C0F14]">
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
                    <FolderTree className="w-10 h-10 text-[#6C788B]" aria-hidden="true" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#131820] via-transparent to-transparent" />
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#131820] p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <p className="text-xs font-mono text-[#9BA6B8]">02. 2D &amp; 3D Surfaces</p>
                <h3 className="mt-2 text-xl font-semibold text-white">
                  Interactive calibration inspection
                </h3>
                <p className="mt-2 text-sm text-[#9BA6B8] leading-relaxed">
                  Compare original versus comparison tables across diesel boost, rail pressure, gasoline spark advance, and lambda maps in 2D heatmaps and WebGL 3D surfaces.
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-white/8 text-xs text-[#6C788B] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#C83333] shrink-0" aria-hidden="true" />
                <span>Explicit original vs. comparison deltas</span>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#131820] p-6 sm:p-8">
              <p className="text-xs font-mono text-[#9BA6B8]">03. Hybrid AI Router</p>
              <h3 className="mt-2 text-lg font-semibold text-white">
                Google Gemini &amp; local Ollama orchestration
              </h3>
              <p className="mt-2 text-sm text-[#9BA6B8] leading-relaxed">
                Routes advanced technical reasoning to Gemini through the backend proxy and keeps private document Q&amp;A local on Ollama—never substituting silently when offline.
              </p>
            </div>

            <div className="lg:col-span-2 rounded-lg border border-white/10 bg-[#131820] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <p className="text-xs font-mono text-[#9BA6B8]">04. File Integrity &amp; Hardware Boundaries</p>
                <h3 className="mt-2 text-lg font-semibold text-white">
                  Binary comparison without speculative flashing claims
                </h3>
                <p className="mt-2 text-sm text-[#9BA6B8] leading-relaxed max-w-[58ch]">
                  Original BIN/FULL FLASH/EEPROM uploads stay preserved in IndexedDB with cryptographic digests. RAMTi clearly separates diagnostic OBD-II tools from validated bench programmers.
                </p>
              </div>
              <div className="shrink-0 flex items-center gap-2 text-xs text-[#E6EBF2]">
                <ShieldCheck className="w-5 h-5 text-emerald-500" aria-hidden="true" />
                <span className="whitespace-nowrap">SHA-256 Preserved</span>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow & 1-Hour Free Trial Section */}
        <section id="workflow" className="scroll-mt-20 mx-auto max-w-[1240px] px-4 py-14 sm:px-6 lg:px-8 border-t border-white/8">
          <div id="trial" className="scroll-mt-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                How the 1-hour free trial and PIN approval work
              </h2>
              <p className="mt-3 text-sm text-[#9BA6B8] leading-relaxed">
                Evaluate the full RAMTi workstation immediately after Google sign-in. To keep access active after 60 minutes, submit your chosen 8-digit numeric PIN for Super Admin review.
              </p>

              <div className="mt-8 space-y-6">
                <div className="border-b border-white/8 pb-5">
                  <p className="font-mono text-xs text-[#C83333]">01. Start Your 60-Minute Trial</p>
                  <p className="mt-1 text-sm text-[#E6EBF2] font-medium">Sign in with a verified Google account</p>
                  <p className="mt-1 text-xs text-[#9BA6B8]">
                    Your trial window begins automatically using a server-recorded timestamp that cannot be reset from device settings.
                  </p>
                </div>

                <div className="border-b border-white/8 pb-5">
                  <p className="font-mono text-xs text-[#C83333]">02. Choose Your 8-Digit Registration PIN</p>
                  <p className="mt-1 text-sm text-[#E6EBF2] font-medium">Submit your numeric verification code</p>
                  <p className="mt-1 text-xs text-[#9BA6B8]">
                    RAMTi hashes your 8-digit PIN with SHA-256 and stores only the digest plus the last 4 digits for identification.
                  </p>
                </div>

                <div>
                  <p className="font-mono text-xs text-[#C83333]">03. Super Admin Approval</p>
                  <p className="mt-1 text-sm text-[#E6EBF2] font-medium">Instant live unlock once approved</p>
                  <p className="mt-1 text-xs text-[#9BA6B8]">
                    Share your 8-digit PIN directly with the RAMTi Super Admin. Once confirmed and approved, your workstation stays unlocked in real time.
                  </p>
                </div>
              </div>
            </div>

            {/* Interactive 8-Digit PIN Registration Card */}
            <div id="register" className="scroll-mt-20 lg:col-span-7 rounded-lg border border-white/10 bg-[#131820] p-6 sm:p-8">
              <div className="flex items-start justify-between gap-4 border-b border-white/8 pb-5">
                <div>
                  <h3 className="font-display text-xl font-bold text-white">
                    8-Digit PIN Registration
                  </h3>
                  <p className="mt-1 text-xs text-[#9BA6B8]">
                    Choose a personal 8-digit numeric PIN to request ongoing RAMTi workstation access.
                  </p>
                </div>
                <Lock className="w-5 h-5 text-[#6C788B] shrink-0 mt-0.5" aria-hidden="true" />
              </div>

              <form onSubmit={handlePinFormSubmit} className="mt-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="reg-display-name" className="block text-xs font-medium text-[#9BA6B8] mb-1.5">
                      Full Name
                    </label>
                    <input
                      id="reg-display-name"
                      type="text"
                      maxLength={120}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Marco Santos"
                      className="w-full rounded-md border border-white/12 bg-[#0C0F14] px-3.5 py-2.5 text-sm text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none min-h-[44px]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-workshop" className="block text-xs font-medium text-[#9BA6B8] mb-1.5">
                      Workshop / Lab Name (Optional)
                    </label>
                    <input
                      id="reg-workshop"
                      type="text"
                      maxLength={120}
                      value={workshopName}
                      onChange={(e) => setWorkshopName(e.target.value)}
                      placeholder="e.g. Precision Diesel Lab"
                      className="w-full rounded-md border border-white/12 bg-[#0C0F14] px-3.5 py-2.5 text-sm text-white placeholder:text-[#4F5A6B] focus:border-[#C83333] focus:outline-none min-h-[44px]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="reg-pin" className="text-xs font-medium text-[#9BA6B8]">
                        8-Digit Numeric PIN
                      </label>
                      <span className={`font-mono tabular-nums text-[11px] ${pinValid ? 'text-emerald-400' : 'text-[#6C788B]'}`}>
                        {pin.length} / 8 digits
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
                        className="w-full rounded-md border border-white/12 bg-[#0C0F14] px-3.5 pr-11 py-2.5 font-mono tabular-nums tracking-[0.22em] text-sm text-white placeholder:text-[#4F5A6B] placeholder:tracking-[0.22em] focus:border-[#C83333] focus:outline-none min-h-[44px]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((prev) => !prev)}
                        aria-label={showPin ? 'Hide 8-digit PIN' : 'Show 8-digit PIN'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#6C788B] hover:text-white"
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="reg-pin-confirm" className="text-xs font-medium text-[#9BA6B8]">
                        Confirm 8-Digit PIN
                      </label>
                      {confirmPin.length > 0 && (
                        <span className={`text-[11px] ${pinsMatch ? 'text-emerald-400' : 'text-red-400'}`}>
                          {pinsMatch ? 'PINs match' : 'Mismatch'}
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
                      className="w-full rounded-md border border-white/12 bg-[#0C0F14] px-3.5 py-2.5 font-mono tabular-nums tracking-[0.22em] text-sm text-white placeholder:text-[#4F5A6B] placeholder:tracking-[0.22em] focus:border-[#C83333] focus:outline-none min-h-[44px]"
                    />
                  </div>
                </div>

                {formError && (
                  <p role="alert" className="text-xs text-red-300 bg-[#1A1214] border border-[#C83333]/40 rounded-md px-3.5 py-2.5">
                    {formError}
                  </p>
                )}

                {formSuccess && (
                  <p className="flex items-center gap-2 text-xs text-emerald-300 bg-[#0F1B15] border border-emerald-600/35 rounded-md px-3.5 py-2.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{formSuccess}</span>
                  </p>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={submitting || signingIn}
                    className="rounded-md bg-[#C83333] px-6 py-3 text-sm font-semibold text-white hover:bg-[#DC3C3C] disabled:opacity-60 transition-colors min-h-[44px] whitespace-nowrap"
                  >
                    {submitting ? 'Submitting Registration...' : 'Submit Registration Request'}
                  </button>
                  {!signedInEmail && (
                    <button
                      type="button"
                      onClick={() => void onStartGoogleTrial()}
                      disabled={signingIn}
                      className="rounded-md border border-white/15 bg-[#1A212C] px-5 py-3 text-sm font-medium text-[#E6EBF2] hover:bg-[#232C3A] disabled:opacity-60 transition-colors min-h-[44px] whitespace-nowrap"
                    >
                      Sign In with Google First
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-[#6C788B]">
                  Security note: Your 8-digit PIN is hashed with a unique per-account salt (SHA-256) in your browser before storage. Only the hash and last 4 digits are saved to Firestore.
                </p>
              </form>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-white/8 bg-[#0A0D12]">
        <div className="mx-auto flex max-w-[1240px] flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-4 py-8 sm:px-6 lg:px-8 text-xs text-[#6C788B]">
          <div className="flex items-center gap-3">
            <img
              src={RAMTI_LOGO}
              alt="RAMTi Emblem"
              referrerPolicy="no-referrer"
              className="w-6 h-6 rounded object-cover"
            />
            <span className="font-display font-semibold text-[#E6EBF2]">RAMTi</span>
            <span aria-hidden="true">·</span>
            <span>Automotive ECU Remapping Platform</span>
          </div>
          <p className="max-w-md sm:text-right">
            All AI interpretations and calibration views require independent engineering verification before any physical ECU operation.
          </p>
        </div>
      </footer>
    </div>
  );
};
