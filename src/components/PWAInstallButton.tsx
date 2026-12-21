import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`instrument-btn-secondary inline-flex items-center justify-center gap-2 text-[#E8EDF4] whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs font-medium min-h-[34px]' : 'px-4 py-2 text-xs font-semibold min-h-[36px]'
        }`}
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`instrument-btn-secondary inline-flex items-center justify-center gap-2 text-[#E8EDF4] whitespace-nowrap shrink-0 ${
            compact ? 'px-3 py-1.5 text-xs font-medium min-h-[34px]' : 'px-4 py-2 text-xs font-semibold min-h-[36px]'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040608]/80 backdrop-blur-[2px] p-4">
            <div className="instrument-panel w-full max-w-sm p-6">
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-display text-base font-bold text-white">Install RAMTi on iPhone or iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close installation instructions"
                  className="text-[#98A4B8] hover:text-white p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2 text-sm text-[#98A4B8] list-decimal list-inside">
                <li>Tap the Share icon in the Safari toolbar.</li>
                <li>Scroll down and select Add to Home Screen.</li>
                <li>Tap Add to run RAMTi as a standalone app.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="instrument-btn-primary mt-5 w-full py-2 text-xs font-semibold text-white"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
