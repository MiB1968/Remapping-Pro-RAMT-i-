import React, { useState } from 'react';
import { CheckCircle2, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);

  const handleClick = async () => {
    if (isInstalled) {
      setShowModal(true);
      return;
    }
    if (isInstallable) {
      const success = await install();
      if (!success) {
        setShowModal(true);
      }
    } else {
      setShowModal(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`instrument-btn-secondary inline-flex items-center justify-center gap-2 text-[#E8EDF4] hover:text-white hover:border-[#C83333]/70 whitespace-nowrap shrink-0 w-full ${
          compact ? 'px-3 py-2 text-xs font-medium min-h-[36px]' : 'px-4 py-2.5 text-xs font-semibold min-h-[40px]'
        }`}
        title="RAMTi PWA Status & Installation"
      >
        {isInstalled ? (
          <>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span className="text-emerald-300">RAMTi Installed PWA</span>
          </>
        ) : (
          <>
            <Download className="w-4 h-4 text-[#C83333]" aria-hidden="true" />
            <span>Install RAMTi App</span>
          </>
        )}
      </button>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040608]/85 backdrop-blur-[2px] p-4">
          <div className="instrument-panel w-full max-w-md p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-[2px] bg-[#C83333]/15 border border-[#C83333]/40 text-[#C83333]">
                  {isInstalled ? <CheckCircle2 className="w-5 h-5 text-emerald-400" /> : isIOS ? <Smartphone className="w-5 h-5" /> : <Download className="w-5 h-5" />}
                </div>
                <h3 className="font-display text-base font-bold text-white">
                  {isInstalled ? 'RAMTi PWA Active' : 'Install RAMTi Workstation'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close installation guide"
                className="text-[#98A4B8] hover:text-white p-1 rounded-[2px] hover:bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-[#98A4B8] leading-relaxed">
              {isInstalled ? (
                <p className="text-emerald-200">
                  RAMTi is successfully running as an installed Progressive Web Application (PWA) with offline IndexedDB persistence and standalone app window integration.
                </p>
              ) : (
                <>
                  <p className="text-[#E8EDF4]">
                    RAMTi is a fully installable Progressive Web Application (PWA) with offline IndexedDB capabilities, local caching, and desktop/tablet integration.
                  </p>

                  {isIOS ? (
                    <div className="rounded-[2px] bg-[#121720] border border-white/10 p-3 space-y-2">
                      <p className="font-semibold text-white">iOS / Safari Installation Steps:</p>
                      <ol className="list-decimal list-inside space-y-1 text-[#98A4B8]">
                        <li>Tap the <strong>Share</strong> icon in the Safari toolbar at the bottom of your screen.</li>
                        <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                        <li>Tap <strong>Add</strong> in the top right corner to launch RAMTi instantly.</li>
                      </ol>
                    </div>
                  ) : (
                    <div className="rounded-[2px] bg-[#121720] border border-white/10 p-3 space-y-2">
                      <p className="font-semibold text-white">Chrome / Edge / Desktop Installation Steps:</p>
                      <ol className="list-decimal list-inside space-y-1 text-[#98A4B8]">
                        <li>Click your browser&apos;s menu icon (three dots or menu bar in the upper right).</li>
                        <li>Select <strong>Install RAMTi...</strong> or <strong>Save and share &gt; Install page as app</strong>.</li>
                        <li>Confirm the installation to pin RAMTi to your taskbar or applications menu.</li>
                      </ol>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              {!isInstalled && isInstallable && (
                <button
                  type="button"
                  onClick={async () => {
                    setShowModal(false);
                    await install();
                  }}
                  className="instrument-btn-primary px-4 py-2 text-xs font-semibold text-white"
                >
                  Prompt Browser Install
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="instrument-btn-secondary px-4 py-2 text-xs text-[#E8EDF4]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
