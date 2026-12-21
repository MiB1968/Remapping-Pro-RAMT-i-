import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Loader2, Sparkles } from 'lucide-react';
import type { CalibrationMapDefinition, FuelType } from '../types/ecu';
import { computeMapStatistics } from '../utils/binaryAnalyzer';
import { CalibrationSurface3D } from './CalibrationSurface3D';
import { requestCalibrationAnalysisAI } from '../services/aiService';

interface CalibrationWorkbenchViewProps {
  maps: CalibrationMapDefinition[];
  geminiModel: string;
  onLogAction: (action: string, detail: string, engine?: 'gemini' | 'ollama') => void;
}

export const CalibrationWorkbenchView: React.FC<CalibrationWorkbenchViewProps> = ({
  maps,
  geminiModel,
  onLogAction,
}) => {
  const [fuelProfile, setFuelProfile] = useState<FuelType>('diesel');
  const filteredMaps = useMemo(() => maps.filter((m) => m.fuelType === fuelProfile), [maps, fuelProfile]);
  const [selectedMapId, setSelectedMapId] = useState<string>(filteredMaps[0]?.id || maps[0]?.id || '');
  const activeMap =
    filteredMaps.find((m) => m.id === selectedMapId) || filteredMaps[0] || maps[0] || null;

  const [surfaceMode, setSurfaceMode] = useState<'original' | 'comparison' | 'delta'>('comparison');
  const [viewMode, setViewMode] = useState<'both' | '3d' | '2d'>('both');
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<{ message: string; actionHint?: string } | null>(null);
  const [aiResult, setAiResult] = useState<{
    model: string;
    verificationNotice: string;
    analysis: {
      mapAssessment: string;
      fuelTypeConsiderations: string;
      anomalyFindings: string[];
      validationRequirements: string[];
      riskClassification: string;
      deltaSummary: string;
    };
  } | null>(null);

  const stats = useMemo(
    () => (activeMap ? computeMapStatistics(activeMap) : null),
    [activeMap]
  );

  if (!activeMap || !stats) {
    return (
      <div className="instrument-panel flex flex-col items-center justify-center py-16 px-6 text-center">
        <p className="text-base font-semibold text-[#E8EDF4]">No Calibration Maps Loaded</p>
        <p className="mt-1.5 max-w-md text-xs text-[#98A4B8]">
          Import or seed a calibration dataset in IndexedDB to inspect 2D matrices and 3D WebGL surfaces.
        </p>
      </div>
    );
  }

  const handleInterpretWithGemini = async () => {
    setAiLoading(true);
    setAiError(null);
    setAiResult(null);
    try {
      const response = await requestCalibrationAnalysisAI({
        fuelType: activeMap.fuelType,
        category: activeMap.category,
        mapName: activeMap.name,
        definitionStatus: activeMap.definitionStatus,
        xAxisLabel: `${activeMap.xAxisLabel} (${activeMap.xAxisUnit})`,
        yAxisLabel: `${activeMap.yAxisLabel} (${activeMap.yAxisUnit})`,
        zUnit: activeMap.zUnit,
        stats: {
          min: stats.min,
          max: stats.max,
          mean: stats.mean,
          deltaMin: stats.deltaMin,
          deltaMax: stats.deltaMax,
          changedCells: stats.changedCells,
          totalCells: stats.totalCells,
        },
        sampleValues: activeMap.comparisonValues,
        consistencyFlags: stats.consistencyFlags,
        question: aiQuestion.trim() || undefined,
        model: geminiModel,
      });
      setAiResult(response);
      onLogAction(
        'Calibration AI Interpretation',
        `${activeMap.name} · Risk: ${response.analysis.riskClassification}`,
        'gemini'
      );
    } catch (err) {
      const apiErr = err as { message?: string; actionHint?: string };
      setAiError({
        message: apiErr?.message || 'Calibration interpretation request failed.',
        actionHint: apiErr?.actionHint,
      });
    } finally {
      setAiLoading(false);
    }
  };

  const getCellBg = (val: number, isDelta: boolean) => {
    if (isDelta) {
      if (Math.abs(val) < 1e-4) return 'transparent';
      return val > 0 ? 'rgba(200, 51, 51, 0.28)' : 'rgba(59, 130, 246, 0.26)';
    }
    const ratio = (val - stats.min) / Math.max(stats.max - stats.min, 1e-6);
    if (ratio < 0.35) return 'rgba(42, 76, 118, 0.32)';
    if (ratio < 0.72) return 'rgba(180, 126, 44, 0.28)';
    return 'rgba(200, 51, 51, 0.34)';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-3.5">
        <div>
          <div className="text-[11px] font-mono text-[#7C8A9F]">
            ECU &amp; BINARIES <span className="text-white/20 mx-1">/</span> CALIBRATION WORKBENCH
          </div>
          <h1 className="mt-1 font-display text-xl lg:text-2xl font-bold text-white">
            Calibration Workbench
          </h1>
          <p className="mt-1 text-xs text-[#98A4B8]">
            Inspect 2D tables and interactive 3D WebGL surfaces across gasoline and diesel calibration profiles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="instrument-well flex items-center gap-1 p-1">
            {(['diesel', 'gasoline'] as FuelType[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => {
                  setFuelProfile(f);
                  const first = maps.find((m) => m.fuelType === f);
                  if (first) setSelectedMapId(first.id);
                  setAiResult(null);
                  setAiError(null);
                }}
                className={`rounded-[2px] px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  fuelProfile === f ? 'bg-[#C83333] text-white' : 'text-[#98A4B8] hover:text-white'
                }`}
              >
                {f} Profile
              </button>
            ))}
          </div>

          <div className="instrument-well flex items-center gap-1 p-1">
            {(['both', '3d', '2d'] as const).map((vm) => (
              <button
                key={vm}
                type="button"
                onClick={() => setViewMode(vm)}
                className={`rounded-[2px] px-2.5 py-1 text-xs font-mono uppercase transition-colors ${
                  viewMode === vm ? 'bg-[#18202C] text-white' : 'text-[#98A4B8] hover:text-white'
                }`}
              >
                {vm}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Verification Safety Banner */}
      <div className="flex items-start gap-2.5 rounded-[2px] border border-amber-500/35 bg-[#17130C] px-4 py-3 text-xs text-amber-200/95">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          Active map uses <strong className="font-semibold">unverified sandbox reference data</strong> for engineering visualization. Validated A2L/DAMOS definitions matched to the exact software version are required before modifying real ECU binaries.
        </p>
      </div>

      {/* Map Selector + Metadata */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {filteredMaps.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setSelectedMapId(m.id);
                setAiResult(null);
                setAiError(null);
              }}
              className={`rounded-[2px] border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                m.id === activeMap.id
                  ? 'border-[#C83333]/60 bg-[#18202C] text-white'
                  : 'border-white/10 bg-[#121720] text-[#98A4B8] hover:text-white'
              }`}
            >
              {m.category}
            </button>
          ))}
        </div>

        <div className="text-xs font-mono tabular-nums text-[#98A4B8]">
          Offset: {activeMap.dataOffsetHex} · {activeMap.dataType} · Factor {activeMap.factor} · Changed {stats.changedCells}/{stats.totalCells}
        </div>
      </div>

      {/* 3D Surface Viewport */}
      {(viewMode === 'both' || viewMode === '3d') && (
        <CalibrationSurface3D
          map={activeMap}
          mode={surfaceMode}
          onModeChange={setSurfaceMode}
        />
      )}

      {/* 2D Matrix Table */}
      {(viewMode === 'both' || viewMode === '2d') && (
        <div className="instrument-panel p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#E8EDF4]">
                {activeMap.name} — {surfaceMode.charAt(0).toUpperCase() + surfaceMode.slice(1)} View
              </h2>
              <p className="text-xs text-[#647185]">
                Rows: {activeMap.yAxisLabel} ({activeMap.yAxisUnit}) · Columns: {activeMap.xAxisLabel} ({activeMap.xAxisUnit}) · Unit: {activeMap.zUnit}
              </p>
            </div>
            <p className="text-xs font-mono tabular-nums text-[#98A4B8]">
              Min {stats.min} · Mean {stats.mean} · Max {stats.max} · Max Δ {stats.deltaMax > 0 ? `+${stats.deltaMax}` : stats.deltaMax}
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-center font-mono text-[11px] tabular-nums border-collapse">
              <thead>
                <tr className="border-b border-white/12 text-[#98A4B8]">
                  <th className="py-2 px-2 text-left">{activeMap.yAxisUnit} \ {activeMap.xAxisUnit}</th>
                  {activeMap.xAxisValues.map((x) => (
                    <th key={x} className="py-2 px-2 font-medium">{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {activeMap.yAxisValues.map((y, rIdx) => (
                  <tr key={y}>
                    <td className="py-2 px-2 text-left font-medium text-[#98A4B8] border-r border-white/10">{y}</td>
                    {activeMap.xAxisValues.map((x, cIdx) => {
                      const ov = activeMap.originalValues[rIdx]?.[cIdx] ?? 0;
                      const cv = activeMap.comparisonValues[rIdx]?.[cIdx] ?? ov;
                      const displayVal = surfaceMode === 'original' ? ov : surfaceMode === 'comparison' ? cv : Number((cv - ov).toFixed(2));
                      return (
                        <td
                          key={x}
                          style={{ backgroundColor: getCellBg(displayVal, surfaceMode === 'delta') }}
                          className="py-2 px-2 text-[#E8EDF4] border-r border-white/6 last:border-r-0"
                        >
                          {surfaceMode === 'delta' && displayVal > 0 ? `+${displayVal}` : displayVal}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Gemini Calibration Interpretation Panel */}
      <div className="instrument-panel p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#E8EDF4]">Gemini Calibration Interpretation</h2>
            <p className="text-xs text-[#98A4B8]">
              Evaluate map shape, delta consistency, axis sanity, and mandatory validation prerequisites via backend Gemini.
            </p>
          </div>
          <button
            type="button"
            onClick={handleInterpretWithGemini}
            disabled={aiLoading}
            className="instrument-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 whitespace-nowrap"
          >
            {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {aiLoading ? 'Analyzing Map...' : 'Interpret with Gemini'}
          </button>
        </div>

        <input
          type="text"
          value={aiQuestion}
          onChange={(e) => setAiQuestion(e.target.value)}
          placeholder="Optional engineering question (e.g., Check high-load delta progression and thermal validation needs)..."
          className="instrument-well w-full px-3 py-2 text-xs text-[#E8EDF4] placeholder:text-[#647185] focus:border-[#C83333] focus:outline-none"
        />

        {aiError && (
          <div className="flex items-start gap-2.5 rounded-[2px] border border-[#C83333]/50 bg-[#1B1113] p-3.5 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">{aiError.message}</p>
              {aiError.actionHint && <p className="mt-1 text-[#98A4B8]">{aiError.actionHint}</p>}
            </div>
          </div>
        )}

        {aiResult && (
          <div className="space-y-4 border-t border-white/10 pt-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[#98A4B8]">
              <span className="font-mono">Engine: Google Gemini ({aiResult.model})</span>
              <span className="font-mono uppercase font-semibold text-amber-300">
                Classification: {aiResult.analysis.riskClassification.replace('-', ' ')}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[#E8EDF4]">{aiResult.analysis.mapAssessment}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <h3 className="font-mono uppercase text-[11px] text-[#98A4B8]">Fuel-Type Engineering Considerations</h3>
                <p className="mt-1 leading-relaxed text-[#E8EDF4]">{aiResult.analysis.fuelTypeConsiderations}</p>
                <h3 className="mt-3 font-mono uppercase text-[11px] text-[#98A4B8]">Delta Summary</h3>
                <p className="mt-1 leading-relaxed text-[#E8EDF4]">{aiResult.analysis.deltaSummary}</p>
              </div>
              <div>
                <h3 className="font-mono uppercase text-[11px] text-[#98A4B8]">Anomaly Findings</h3>
                <ul className="mt-1 space-y-1 text-[#E8EDF4] list-disc list-inside">
                  {aiResult.analysis.anomalyFindings.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
                <h3 className="mt-3 font-mono uppercase text-[11px] text-amber-300">Validation Prerequisites</h3>
                <ul className="mt-1 space-y-1 text-[#E8EDF4] list-disc list-inside">
                  {aiResult.analysis.validationRequirements.map((v, i) => (
                    <li key={i}>{v}</li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="text-[11px] font-mono text-[#647185]">{aiResult.verificationNotice}</p>
          </div>
        )}
      </div>
    </div>
  );
};
