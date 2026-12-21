import React, { useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Download } from 'lucide-react';
import type { FuelType } from '../types/ecu';
import { PERFORMANCE_CURVES_DIESEL, PERFORMANCE_CURVES_GASOLINE } from '../db/seedData';

const DIESEL_HEADER = '/src/assets/images/diesel_turbo_header_1797851311710.jpg';

export const PerformanceAnalysisView: React.FC = () => {
  const [profile, setProfile] = useState<FuelType>('diesel');
  const data = profile === 'diesel' ? PERFORMANCE_CURVES_DIESEL : PERFORMANCE_CURVES_GASOLINE;

  const peakOrigTorque = Math.max(...data.map((d) => d.origTorqueNm));
  const peakCompTorque = Math.max(...data.map((d) => d.compTorqueNm));
  const peakOrigPower = Math.max(...data.map((d) => d.origPowerKw));
  const peakCompPower = Math.max(...data.map((d) => d.compPowerKw));

  const exportCsv = () => {
    const header =
      profile === 'diesel'
        ? 'RPM,Orig_Torque_Nm,Comp_Torque_Nm,Orig_Power_kW,Comp_Power_kW,Orig_Boost_bar,Comp_Boost_bar,Orig_Airflow_gps,Comp_Airflow_gps,Orig_EGT_C,Comp_EGT_C,Orig_Rail_bar,Comp_Rail_bar,Provenance'
        : 'RPM,Orig_Torque_Nm,Comp_Torque_Nm,Orig_Power_kW,Comp_Power_kW,Orig_Boost_bar,Comp_Boost_bar,Orig_Airflow_gps,Comp_Airflow_gps,Orig_EGT_C,Comp_EGT_C,Orig_Lambda,Comp_Lambda,Provenance';
    const rows = data.map(
      (d) =>
        `${d.rpm},${d.origTorqueNm},${d.compTorqueNm},${d.origPowerKw},${d.compPowerKw},${d.origBoostBar},${d.compBoostBar},${d.origAirflowGps},${d.compAirflowGps},${d.origTempC},${d.compTempC},${d.origFuelMetric},${d.compFuelMetric},${d.provenance}`
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `RAMTi_${profile}_simulated_performance_profile.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="instrument-panel relative overflow-hidden">
        <img
          src={DIESEL_HEADER}
          alt="Precision common-rail fuel injector and machined billet turbocharger housing"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#080B0F]/95 via-[#0D1117]/82 to-[#0D1117]/70" />
        <div className="relative z-10 flex flex-col justify-between gap-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[11px] font-mono text-[#7C8A9F]">
                ANALYSIS &amp; AI <span className="text-white/20 mx-1">/</span> PERFORMANCE
              </div>
              <h1 className="mt-1 font-display text-xl lg:text-2xl font-bold text-white">
                Performance Analysis
              </h1>
              <p className="mt-1 text-xs text-[#98A4B8] max-w-2xl">
                Engine parameter visualization distinguishing measured dyno logs, calculated estimates, and simulated reference curves.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="instrument-well flex items-center gap-1 p-1">
                {(['diesel', 'gasoline'] as FuelType[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setProfile(f)}
                    className={`rounded-[2px] px-3 py-1 text-xs font-medium capitalize transition-colors ${
                      profile === f ? 'bg-[#C83333] text-white' : 'text-[#98A4B8] hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={exportCsv}
                className="instrument-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E8EDF4] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Provenance: <strong>Simulated Reference Data</strong> (NOT physical chassis dyno measurements).</span>
          </div>
        </div>
      </div>

      {/* Peak Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="instrument-well px-3.5 py-3">
          <p className="text-[10px] font-mono text-[#7C8A9F]">PEAK TORQUE (BASE · SIM)</p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-[#E8EDF4]">{peakOrigTorque} Nm</p>
        </div>
        <div className="instrument-well px-3.5 py-3">
          <p className="text-[10px] font-mono text-[#7C8A9F]">PEAK TORQUE (COMP · SIM)</p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-[#C83333]">{peakCompTorque} Nm</p>
        </div>
        <div className="instrument-well px-3.5 py-3">
          <p className="text-[10px] font-mono text-[#7C8A9F]">PEAK POWER (BASE · SIM)</p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-[#E8EDF4]">{peakOrigPower} kW</p>
        </div>
        <div className="instrument-well px-3.5 py-3">
          <p className="text-[10px] font-mono text-[#7C8A9F]">PEAK POWER (COMP · SIM)</p>
          <p className="mt-1 font-mono tabular-nums text-lg font-bold text-[#C83333]">{peakCompPower} kW</p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="instrument-panel p-5">
          <h2 className="text-sm font-semibold text-[#E8EDF4]">Torque (Nm) &amp; Power (kW) — Simulated</h2>
          <p className="mt-0.5 text-xs text-[#647185]">Original vs comparison curve across engine speed</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="rpm" stroke="#647185" tick={{ fontSize: 11 }} />
                <YAxis stroke="#647185" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#121720', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="origTorqueNm" name="Orig Torque (Nm)" stroke="#647185" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="compTorqueNm" name="Comp Torque (Nm)" stroke="#C83333" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="origPowerKw" name="Orig Power (kW)" stroke="#475569" strokeDasharray="4 4" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="compPowerKw" name="Comp Power (kW)" stroke="#E2E8F0" strokeDasharray="4 4" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="instrument-panel p-5">
          <h2 className="text-sm font-semibold text-[#E8EDF4]">Boost Pressure (bar abs) — Simulated</h2>
          <p className="mt-0.5 text-xs text-[#647185]">Compressor target envelope comparison</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="rpm" stroke="#647185" tick={{ fontSize: 11 }} />
                <YAxis stroke="#647185" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#121720', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="origBoostBar" name="Orig Boost (bar)" stroke="#647185" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="compBoostBar" name="Comp Boost (bar)" stroke="#D97706" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="instrument-panel p-5">
          <h2 className="text-sm font-semibold text-[#E8EDF4]">
            {profile === 'diesel' ? 'Common-Rail Pressure (bar) — Simulated' : 'Commanded Lambda (λ) — Simulated'}
          </h2>
          <p className="mt-0.5 text-xs text-[#647185]">Fuel-system parameter progression</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="rpm" stroke="#647185" tick={{ fontSize: 11 }} />
                <YAxis stroke="#647185" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#121720', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line
                  type="monotone"
                  dataKey="origFuelMetric"
                  name={profile === 'diesel' ? 'Orig Rail (bar)' : 'Orig Lambda'}
                  stroke="#647185"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="compFuelMetric"
                  name={profile === 'diesel' ? 'Comp Rail (bar)' : 'Comp Lambda'}
                  stroke="#38BDF8"
                  strokeWidth={2.5}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="instrument-panel p-5">
          <h2 className="text-sm font-semibold text-[#E8EDF4]">Exhaust Gas Temp (°C) &amp; Airflow (g/s) — Simulated</h2>
          <p className="mt-0.5 text-xs text-[#647185]">Thermal headroom and mass airflow indicators</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="rpm" stroke="#647185" tick={{ fontSize: 11 }} />
                <YAxis stroke="#647185" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#121720', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="origTempC" name="Orig EGT (°C)" stroke="#647185" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="compTempC" name="Comp EGT (°C)" stroke="#C83333" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="compAirflowGps" name="Comp Airflow (g/s)" stroke="#E2E8F0" strokeDasharray="3 3" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
