import React, { useState } from 'react';
import { Check, Copy, Cpu, RefreshCw, Terminal } from 'lucide-react';
import type { AppSettings } from '../types/ecu';
import type { OllamaStatus } from '../services/aiService';
import { buildGeminiCascadeChain } from '../utils/aiCascade';

type SetupOS = 'windows' | 'macos' | 'linux';

interface OllamaSetupGuideProps {
  settings: AppSettings;
  ollamaStatus: OllamaStatus | null;
  onRefreshStatus: () => Promise<void>;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  compact?: boolean;
}

const RECOMMENDED_MODELS = [
  {
    id: 'llama3.1:8b',
    label: 'llama3.1:8b',
    spec: '8–16 GB RAM · General ECU guidance & reasoning',
  },
  {
    id: 'qwen2.5:7b',
    label: 'qwen2.5:7b',
    spec: '8–16 GB RAM · Structured technical documentation',
  },
  {
    id: 'phi3:mini',
    label: 'phi3:mini',
    spec: '8 GB RAM · Lightweight offline laptop fallback',
  },
] as const;

export const OllamaSetupGuide: React.FC<OllamaSetupGuideProps> = ({
  settings,
  ollamaStatus,
  onRefreshStatus,
  onUpdateSettings,
  compact = false,
}) => {
  const [os, setOs] = useState<SetupOS>('windows');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const cascadeChain = buildGeminiCascadeChain(
    settings.preferredGeminiModel,
    settings.enableGeminiCascade !== false
  );

  const copyCommand = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const handleProbe = async () => {
    setChecking(true);
    try {
      await onRefreshStatus();
    } finally {
      setChecking(false);
    }
  };

  const installCmd =
    os === 'windows'
      ? 'winget install Ollama.Ollama'
      : os === 'macos'
      ? 'brew install ollama'
      : 'curl -fsSL https://ollama.com/install.sh | sh';

  const corsCmd =
    os === 'windows'
      ? 'setx OLLAMA_ORIGINS "*"\ntaskkill /F /IM ollama.exe 2>nul & ollama serve'
      : os === 'macos'
      ? 'launchctl setenv OLLAMA_ORIGINS "*"\n# Quit Ollama menu bar app, then run:\nollama serve'
      : 'OLLAMA_ORIGINS="*" ollama serve';

  const renderCmdBlock = (id: string, cmd: string) => (
    <div className="instrument-well mt-2 flex items-start justify-between gap-2 px-3 py-2">
      <pre className="font-mono text-[11px] leading-relaxed text-[#E8EDF4] whitespace-pre-wrap break-all flex-1">
        {cmd}
      </pre>
      <button
        type="button"
        onClick={() => void copyCommand(id, cmd)}
        aria-label={`Copy command ${id}`}
        className="instrument-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[10.5px] text-[#98A4B8] hover:text-white shrink-0"
      >
        {copiedId === id ? (
          <>
            <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
            <span>Copied</span>
          </>
        ) : (
          <>
            <Copy className="w-3 h-3" aria-hidden="true" />
            <span>Copy</span>
          </>
        )}
      </button>
    </div>
  );

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div>
          <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#C83333]" aria-hidden="true" />
            Step-by-Step Local Ollama Setup Guide
          </h3>
          <p className="mt-0.5 text-[11.5px] text-[#98A4B8]">
            Run Ollama locally as your offline engine and automatic quota-exhaustion failover after Gemini pre-models.
          </p>
        </div>

        {/* OS Switcher */}
        <div className="instrument-well flex items-center gap-1 p-1" role="tablist" aria-label="Workstation Operating System">
          {([
            ['windows', 'Windows'],
            ['macos', 'macOS'],
            ['linux', 'Linux'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={os === key}
              onClick={() => setOs(key)}
              className={`rounded-[2px] px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                os === key ? 'bg-[#C83333] text-white' : 'text-[#98A4B8] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Step 1 */}
      <div className="instrument-panel p-3.5 space-y-1">
        <p className="font-semibold text-[#E8EDF4]">01. Install Ollama on Your Workstation</p>
        <p className="text-[11.5px] text-[#98A4B8]">
          {os === 'windows'
            ? 'Install via winget or download the official Windows installer from ollama.com/download.'
            : os === 'macos'
            ? 'Install with Homebrew or download the macOS desktop bundle from ollama.com/download.'
            : 'Run the official Linux install script in your workstation terminal.'}
        </p>
        {renderCmdBlock(`install-${os}`, installCmd)}
      </div>

      {/* Step 2 */}
      <div className="instrument-panel p-3.5 space-y-1">
        <p className="font-semibold text-[#E8EDF4]">02. Enable Local Workstation Origins (OLLAMA_ORIGINS)</p>
        <p className="text-[11.5px] text-[#98A4B8]">
          Allow RAMTi running in your browser to probe and query your local loopback runtime at{' '}
          <span className="font-mono text-[#E8EDF4]">http://127.0.0.1:11434</span>.
        </p>
        {renderCmdBlock(`origins-${os}`, corsCmd)}
      </div>

      {/* Step 3 */}
      <div className="instrument-panel p-3.5 space-y-2">
        <p className="font-semibold text-[#E8EDF4]">03. Pull a Recommended Local Model</p>
        <p className="text-[11.5px] text-[#98A4B8]">
          Choose a model sized to your laptop/workstation RAM or GPU VRAM before testing connectivity:
        </p>
        <div className={`grid grid-cols-1 ${compact ? '' : 'md:grid-cols-3'} gap-2`}>
          {RECOMMENDED_MODELS.map((m) => (
            <div key={m.id} className="instrument-well p-2.5 flex flex-col justify-between gap-2">
              <div>
                <p className="font-mono font-semibold text-[#E8EDF4]">{m.label}</p>
                <p className="mt-0.5 text-[10.5px] text-[#98A4B8]">{m.spec}</p>
              </div>
              <div className="flex items-center justify-between gap-1.5">
                <code className="font-mono text-[10.5px] text-[#7C8A9F] truncate">
                  ollama pull {m.id}
                </code>
                <button
                  type="button"
                  onClick={() => void copyCommand(`pull-${m.id}`, `ollama pull ${m.id}`)}
                  className="instrument-btn-secondary px-2 py-0.5 text-[10px] text-[#E8EDF4] shrink-0"
                >
                  {copiedId === `pull-${m.id}` ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Step 4 */}
      <div className="instrument-panel p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold text-[#E8EDF4]">04. Verify Live Ollama Connection</p>
            <p className="text-[11px] text-[#98A4B8] font-mono mt-0.5">
              Endpoint: {settings.ollamaEndpoint} · Selected: {settings.ollamaModel}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleProbe()}
            disabled={checking}
            className="instrument-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
            {checking ? 'Testing...' : 'Test Ollama Connection'}
          </button>
        </div>

        <div className="instrument-well p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-[#98A4B8]">
              Status:{' '}
              <strong className={ollamaStatus?.reachable ? 'text-emerald-400' : 'text-amber-300'}>
                {ollamaStatus?.reachable
                  ? `Connected (${ollamaStatus.via === 'browser-loopback' ? 'Browser Loopback' : 'Server Proxy'})`
                  : 'Not Reachable'}
              </strong>
            </span>
            {ollamaStatus?.reachable && (
              <span className="font-mono tabular-nums text-[11px] text-[#E8EDF4]">
                {ollamaStatus.models.length} installed model{ollamaStatus.models.length === 1 ? '' : 's'}
              </span>
            )}
          </div>

          {!ollamaStatus?.reachable && ollamaStatus?.error && (
            <p className="text-[11px] text-[#98A4B8]">{ollamaStatus.error}</p>
          )}

          {ollamaStatus?.reachable && ollamaStatus.models.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {ollamaStatus.models.map((mod) => {
                const isSelected = settings.ollamaModel === mod.name;
                return (
                  <button
                    key={mod.name}
                    type="button"
                    onClick={() => void onUpdateSettings({ ...settings, ollamaModel: mod.name })}
                    className={`rounded-[2px] border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                      isSelected
                        ? 'border-[#C83333] bg-[#C83333]/20 text-white'
                        : 'border-white/12 bg-[#121720] text-[#98A4B8] hover:text-white'
                    }`}
                  >
                    {mod.name} {isSelected ? '· Active' : ''}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Step 5 */}
      <div className="instrument-panel p-3.5 space-y-2">
        <p className="font-semibold text-[#E8EDF4] flex items-center gap-1.5">
          <Cpu className="w-3.5 h-3.5 text-[#C83333]" aria-hidden="true" />
          05. Active Cascade &amp; Local Failover Order
        </p>
        <p className="font-mono text-[11px] text-[#E8EDF4] leading-relaxed">
          {cascadeChain.join(' -> ')} -&gt; Ollama Local ({settings.ollamaModel})
        </p>
        <label className="flex items-center gap-2 text-[11.5px] text-[#98A4B8]">
          <input
            type="checkbox"
            checked={settings.allowOfflineFallback}
            onChange={(e) =>
              void onUpdateSettings({ ...settings, allowOfflineFallback: e.target.checked })
            }
            className="accent-[#C83333]"
          />
          Proceed automatically to Local Ollama once all Gemini pre-models exhaust tokens/quota
        </label>
      </div>
    </div>
  );
};
