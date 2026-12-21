import React, { useMemo, useState } from 'react';
import { AlertCircle, Check, Cpu, Loader2, Search, ShieldAlert } from 'lucide-react';
import type { BinaryFileRecord, EcuManufacturer, FuelType, VehicleEcuRecord } from '../types/ecu';
import { requestEcuIdentificationAI } from '../services/aiService';

interface VehicleSelectionViewProps {
  records: VehicleEcuRecord[];
  activeEcuId: string | null;
  onSelectEcu: (record: VehicleEcuRecord) => void;
}

const ECU_MANUFACTURERS: Array<'All' | EcuManufacturer> = [
  'All',
  'Bosch',
  'Denso',
  'Delphi',
  'Continental',
  'Siemens / VDO',
  'Other',
];

export const VehicleSelectionView: React.FC<VehicleSelectionViewProps> = ({
  records,
  activeEcuId,
  onSelectEcu,
}) => {
  const [search, setSearch] = useState('');
  const [fuelFilter, setFuelFilter] = useState<'all' | FuelType>('all');
  const [ecuFilter, setEcuFilter] = useState<'All' | EcuManufacturer>('All');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (fuelFilter !== 'all' && r.fuelType !== fuelFilter) return false;
      if (ecuFilter !== 'All' && r.ecuManufacturer !== ecuFilter) return false;
      if (!q) return true;
      return (
        r.manufacturer.toLowerCase().includes(q) ||
        r.brand.toLowerCase().includes(q) ||
        r.model.toLowerCase().includes(q) ||
        r.engineCode.toLowerCase().includes(q) ||
        r.ecuFamily.toLowerCase().includes(q) ||
        r.hardwareNumber.toLowerCase().includes(q)
      );
    });
  }, [records, search, fuelFilter, ecuFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-[#E6EBF2]">Vehicle Selection</h1>
          <p className="mt-1 text-sm text-[#9BA6B8]">
            Manufacturer → Brand → Model → Production Year → Engine → ECU Manufacturer → Hardware / Software Reference.
          </p>
        </div>
        <p className="text-xs font-mono tabular-nums text-[#6C788B]">
          {filtered.length} of {records.length} reference platforms
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6C788B]" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search brand, model, engine code, ECU family, HW number..."
            className="w-full rounded-md border border-white/12 bg-[#131820] pl-9 pr-3 py-2 text-sm text-[#E6EBF2] placeholder:text-[#6C788B] focus:border-[#C83333] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-md border border-white/10 bg-[#131820] p-1">
          {(['all', 'gasoline', 'diesel'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFuelFilter(f)}
              className={`rounded px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                fuelFilter === f ? 'bg-[#C83333] text-white' : 'text-[#9BA6B8] hover:text-white'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by ECU Manufacturer"
          value={ecuFilter}
          onChange={(e) => setEcuFilter(e.target.value as 'All' | EcuManufacturer)}
          className="rounded-md border border-white/12 bg-[#131820] px-3 py-2 text-xs font-medium text-[#E6EBF2] focus:border-[#C83333] focus:outline-none"
        >
          {ECU_MANUFACTURERS.map((m) => (
            <option key={m} value={m}>
              ECU: {m}
            </option>
          ))}
        </select>
      </div>

      {/* Data Table */}
      <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#131820]">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="border-b border-white/10 text-[#9BA6B8]">
            <tr>
              <th className="py-3 px-4 font-semibold">Vehicle & Engine</th>
              <th className="py-3 px-4 font-semibold">Fuel</th>
              <th className="py-3 px-4 font-semibold">ECU Family</th>
              <th className="py-3 px-4 font-semibold">HW / SW Reference</th>
              <th className="py-3 px-4 font-semibold">Verification</th>
              <th className="py-3 px-4 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/8">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-[#6C788B]">
                  No vehicle/ECU records match the current filter criteria.
                </td>
              </tr>
            ) : (
              filtered.map((rec) => {
                const isSelected = rec.id === activeEcuId;
                return (
                  <tr
                    key={rec.id}
                    className={`transition-colors ${isSelected ? 'bg-[#C83333]/10' : 'hover:bg-[#1A212C]/70'}`}
                  >
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-[#E6EBF2]">
                        {rec.brand} {rec.model}
                      </p>
                      <p className="mt-0.5 text-[#9BA6B8] font-mono tabular-nums">
                        {rec.productionYear} · {rec.engineCode} ({rec.displacement})
                      </p>
                    </td>
                    <td className="py-3.5 px-4 capitalize text-[#E6EBF2]">{rec.fuelType}</td>
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-[#E6EBF2]">{rec.ecuManufacturer}</p>
                      <p className="mt-0.5 font-mono text-[#9BA6B8]">{rec.ecuFamily}</p>
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-[#9BA6B8]">
                      <p>{rec.hardwareNumber}</p>
                      <p className="text-[#6C788B]">{rec.softwareVersion}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={
                          rec.verificationStatus === 'verified'
                            ? 'text-emerald-400 font-medium'
                            : 'text-amber-400 font-medium'
                        }
                      >
                        {rec.verificationStatus === 'verified' ? 'Verified Ref' : 'Partial Ref'}
                      </span>
                      <p className="mt-0.5 text-[11px] text-[#6C788B]">{rec.documentVersion}</p>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectEcu(rec)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          isSelected
                            ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/30'
                            : 'border border-white/15 bg-[#1A212C] text-[#E6EBF2] hover:bg-[#232C3A]'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" aria-hidden="true" />}
                        {isSelected ? 'Active' : 'Select'}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface EcuIdentificationViewProps {
  files: BinaryFileRecord[];
  activeEcu: VehicleEcuRecord | null;
  geminiModel: string;
  onLogAction: (action: string, detail: string, engine?: 'gemini' | 'ollama') => void;
}

export const EcuIdentificationView: React.FC<EcuIdentificationViewProps> = ({
  files,
  activeEcu,
  geminiModel,
  onLogAction,
}) => {
  const [hwNumber, setHwNumber] = useState(activeEcu?.hardwareNumber.includes('(') ? '' : activeEcu?.hardwareNumber || '');
  const [swNumber, setSwNumber] = useState('');
  const [vehicleInfo, setVehicleInfo] = useState(
    activeEcu ? `${activeEcu.brand} ${activeEcu.model} ${activeEcu.productionYear} ${activeEcu.engineCode}` : ''
  );
  const [notes, setNotes] = useState('');
  const [selectedFileId, setSelectedFileId] = useState<string>(files[0]?.id || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; actionHint?: string } | null>(null);
  const [result, setResult] = useState<{
    engine: string;
    model: string;
    verificationNotice: string;
    analysis: {
      likelyManufacturer: string;
      likelyEcuFamily: string;
      confidenceLevel: string;
      matchedIndicators: string[];
      unverifiedFields: string[];
      recommendedVerificationSteps: string[];
      programmingSafetyNotes: string[];
      summary: string;
    };
  } | null>(null);

  const selectedFile = files.find((f) => f.id === selectedFileId);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);

    if (!hwNumber.trim() && !swNumber.trim() && !(selectedFile?.detectedSignatures?.length)) {
      setError({
        message: 'Enter a Hardware Number, Software Version, or select a binary file with extracted ASCII signatures.',
      });
      return;
    }

    setLoading(true);
    try {
      const response = await requestEcuIdentificationAI({
        hardwareNumber: hwNumber.trim() || undefined,
        softwareNumber: swNumber.trim() || undefined,
        vehicleInfo: vehicleInfo.trim() || undefined,
        fileSizeBytes: selectedFile?.sizeBytes,
        asciiStrings: selectedFile?.detectedSignatures,
        notes: notes.trim() || undefined,
        model: geminiModel,
      });
      setResult(response);
      onLogAction(
        'ECU Identification AI Analysis',
        `Identified ${response.analysis.likelyManufacturer} ${response.analysis.likelyEcuFamily} (${response.analysis.confidenceLevel})`,
        'gemini'
      );
    } catch (err) {
      const apiErr = err as { message?: string; actionHint?: string };
      setError({
        message: apiErr?.message || 'Failed to analyze ECU identification via backend Gemini service.',
        actionHint: apiErr?.actionHint,
      });
    } finally {
      setLoading(false);
    }
  };

  const applySampleSignature = () => {
    setHwNumber('0281016456');
    setSwNumber('1037512345');
    setVehicleInfo('Volkswagen Golf VI 2.0 TDI CR CFFB');
    setNotes('Bench read requested for reference identification; verify GPT/TriCore password requirement.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="text-2xl font-bold text-[#E6EBF2]">ECU Identification</h1>
          <p className="mt-1 text-sm text-[#9BA6B8]">
            Submit hardware numbers, software IDs, or imported binary ASCII signatures for structured Google Gemini engineering assessment.
          </p>
        </div>
        <button
          type="button"
          onClick={applySampleSignature}
          className="rounded-md border border-white/15 bg-[#1A212C] px-3 py-1.5 text-xs font-medium text-[#E6EBF2] hover:bg-[#232C3A] whitespace-nowrap"
        >
          Fill Example Bosch ID
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleAnalyze} className="lg:col-span-5 space-y-4 rounded-lg border border-white/10 bg-[#131820] p-5">
          <div>
            <label htmlFor="ecu-hw" className="block text-xs font-medium text-[#9BA6B8]">
              Hardware Number (HW)
            </label>
            <input
              id="ecu-hw"
              type="text"
              value={hwNumber}
              onChange={(e) => setHwNumber(e.target.value)}
              placeholder="e.g. 0281016456 or 03L906018"
              className="mt-1.5 w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 text-sm font-mono text-[#E6EBF2] placeholder:text-[#6C788B] focus:border-[#C83333] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="ecu-sw" className="block text-xs font-medium text-[#9BA6B8]">
              Software Version (SW / Cal ID)
            </label>
            <input
              id="ecu-sw"
              type="text"
              value={swNumber}
              onChange={(e) => setSwNumber(e.target.value)}
              placeholder="e.g. 1037512345 or 89663-0Kxxx"
              className="mt-1.5 w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 text-sm font-mono text-[#E6EBF2] placeholder:text-[#6C788B] focus:border-[#C83333] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="ecu-veh" className="block text-xs font-medium text-[#9BA6B8]">
              Vehicle / Engine Context
            </label>
            <input
              id="ecu-veh"
              type="text"
              value={vehicleInfo}
              onChange={(e) => setVehicleInfo(e.target.value)}
              placeholder="Brand, model, year, engine code"
              className="mt-1.5 w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 text-sm text-[#E6EBF2] placeholder:text-[#6C788B] focus:border-[#C83333] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="ecu-file" className="block text-xs font-medium text-[#9BA6B8]">
              Attach Imported Binary Signatures (Optional)
            </label>
            <select
              id="ecu-file"
              value={selectedFileId}
              onChange={(e) => setSelectedFileId(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 text-xs text-[#E6EBF2] focus:border-[#C83333] focus:outline-none"
            >
              <option value="">None — Manual ID entry only</option>
              {files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.fileName} ({f.detectedSignatures.length} ASCII hits)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ecu-notes" className="block text-xs font-medium text-[#9BA6B8]">
              Technician Observations
            </label>
            <textarea
              id="ecu-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="MCU markings, label details, prior read behavior..."
              className="mt-1.5 w-full rounded-md border border-white/12 bg-[#0C0F14] px-3 py-2 text-sm text-[#E6EBF2] placeholder:text-[#6C788B] focus:border-[#C83333] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#C83333] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#DC3C3C] disabled:opacity-60 transition-colors"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cpu className="w-4 h-4" />}
            {loading ? 'Analyzing via Gemini...' : 'Run Gemini ECU Identification'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          {error && (
            <div className="rounded-lg border border-red-500/35 bg-red-950/30 p-4 text-xs text-red-200">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Identification Request Failed</p>
                  <p className="mt-1 text-red-200/90">{error.message}</p>
                  {error.actionHint && <p className="mt-1.5 text-[#9BA6B8]">{error.actionHint}</p>}
                </div>
              </div>
            </div>
          )}

          {!result && !error && !loading && (
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-lg border border-white/10 bg-[#131820] p-8 text-center">
              <Cpu className="w-8 h-8 text-[#6C788B]" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-[#E6EBF2]">Awaiting Identification Input</p>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#9BA6B8]">
                Gemini analyzes only the identifiers and ASCII signatures you supply, explicitly separating verified indicators from unverified fields requiring physical ECU inspection.
              </p>
            </div>
          )}

          {result && (
            <div className="space-y-5 rounded-lg border border-white/10 bg-[#131820] p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/10 pb-4">
                <div>
                  <h2 className="text-lg font-semibold text-[#E6EBF2]">
                    {result.analysis.likelyManufacturer} — {result.analysis.likelyEcuFamily}
                  </h2>
                  <p className="mt-1 text-xs text-[#9BA6B8]">
                    Engine: Google Gemini ({result.model})
                    <span className="mx-2 text-white/20">·</span>
                    Confidence: <span className="capitalize text-[#E6EBF2]">{result.analysis.confidenceLevel}</span>
                  </p>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-[#E6EBF2]">{result.analysis.summary}</p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                <div>
                  <h3 className="text-xs font-semibold text-[#9BA6B8]">Matched Indicators</h3>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#E6EBF2] list-disc list-inside">
                    {result.analysis.matchedIndicators.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-amber-400">Unverified Fields (Confirm Manually)</h3>
                  <ul className="mt-2 space-y-1.5 text-xs text-[#E6EBF2] list-disc list-inside">
                    {result.analysis.unverifiedFields.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="border-t border-white/10 pt-4">
                <h3 className="text-xs font-semibold text-[#9BA6B8]">Recommended Verification Steps</h3>
                <ol className="mt-2 space-y-1.5 text-xs text-[#E6EBF2] list-decimal list-inside">
                  {result.analysis.recommendedVerificationSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>

              <div className="border-t border-white/10 pt-4">
                <h3 className="text-xs font-semibold text-red-400 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  Programming Safety & Limitations
                </h3>
                <ul className="mt-2 space-y-1.5 text-xs text-[#9BA6B8] list-disc list-inside">
                  {result.analysis.programmingSafetyNotes.map((note, i) => (
                    <li key={i}>{note}</li>
                  ))}
                </ul>
              </div>

              <p className="text-[11px] text-[#6C788B] border-t border-white/8 pt-3">{result.verificationNotice}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
