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
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-lg border border-white/10 bg-[#131820]">
        <img
          src={DIESEL_HEADER}
          alt="Precision common-rail fuel injector and machined billet turbocharger housing"
          referrerPolicy="no-referrer"
          className="h-44 w-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0C0F14]/95 via-[#0C0F14]/75 to-transparent" />
        <div className="absolute inset-0 flex flex-col justify-between p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-[#E6EBF2]">Performance Analysis</h1>
              <p className="mt-1 text-sm text-[#9BA6B8]">
                Engine parameter visualization distinguishing measured dyno logs, calculated estimates, and simulated reference curves.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-md border border-white/15 bg-[#0C0F14]/90 p-1">
                {(['diesel', 'gasoline'] as FuelType[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setProfile(f)}
                    className={`rounded px-3 py-1 text-xs font-medium capitalize transition-colors ${
                      profile === f ? 'bg-[#C83333] text-white' : 'text-[#9BA6B8] hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#1A212C]/90 px-3 py-1.5 text-xs font-medium text-[#E6EBF2] hover:bg-[#232C3A] whitespace-nowrap"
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
      <div className="grid grid-cols-2 lg:grid-cols-4 border-y border-white/10 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
        <div className="py-4 pr-4">
          <p className="text-xs text-[#9BA6B8]">Peak Torque (Baseline · Sim)</p>
          <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#E6EBF2]">{peakOrigTorque} Nm</p>
        </div>
        <div className="py-4 lg:px-5">
          <p className="text-xs text-[#9BA6B8]">Peak Torque (Comparison · Sim)</p>
          <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#C83333]">{peakCompTorque} Nm</p>
        </div>
        <div className="py-4 pr-4 lg:px-5">
          <p className="text-xs text-[#9BA6B8]">Peak Power (Baseline · Sim)</p>
          <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#E6EBF2]">{peakOrigPower} kW</p>
        </div>
        <div className="py-4 lg:pl-5">
          <p className="text-xs text-[#9BA6B8]">Peak Power (Comparison · Sim)</p>
          <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-[#C83333]">{peakCompPower} kW</p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-white/10 bg-[#131820] p-5">
          <h2 className="text-sm font-semibold text-[#E6EBF2]">Torque (Nm) & Power (kW) — Simulated</h2>
          <p className="mt-0.5 text-xs text-[#6C788B]">Original vs comparison curve across engine speed</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="rpm" stroke="#6C788B" tick={{ fontSize: 11 }} />
                <YAxis stroke="#6C788B" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#131820', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="origTorqueNm" name="Orig Torque (Nm)" stroke="#6C788B" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="compTorqueNm" name="Comp Torque (Nm)" stroke="#C83333" strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="origPowerKw" name="Orig Power (kW)" stroke="#475569" strokeDasharray="4 4" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="compPowerKw" name="Comp Power (kW)" stroke="#E2E8F0" strokeDasharray="4 4" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-white/10 bg-[#131820] p-5">
          <h2 className="text-sm font-semibold text-[#E6EBF2]">Boost Pressure (bar abs) — Simulated</h2>
          <p className="mt-0.5 text-xs text-[#6C788B]">Compressor target envelope comparison</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="rpm" stroke="#6C788B" tick={{ fontSize: 11 }} />
                <YAxis stroke="#6C788B" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#131820', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="origBoostBar" name="Orig Boost (bar)" stroke="#6C788B" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="compBoostBar" name="Comp Boost (bar)" stroke="#D97706" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-white/10 bg-[#131820] p-5">
          <h2 className="text-sm font-semibold text-[#E6EBF2]">
            {profile === 'diesel' ? 'Common-Rail Pressure (bar) — Simulated' : 'Commanded Lambda (λ) — Simulated'}
          </h2>
          <p className="mt-0.5 text-xs text-[#6C788B]">Fuel-system parameter progression</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="rpm" stroke="#6C788B" tick={{ fontSize: 11 }} />
                <YAxis stroke="#6C788B" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#131820', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line
                  type="monotone"
                  dataKey="origFuelMetric"
                  name={profile === 'diesel' ? 'Orig Rail (bar)' : 'Orig Lambda'}
                  stroke="#6C788B"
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

        <div className="rounded-lg border border-white/10 bg-[#131820] p-5">
          <h2 className="text-sm font-semibold text-[#E6EBF2]">Exhaust Gas Temp (°C) & Airflow (g/s) — Simulated</h2>
          <p className="mt-0.5 text-xs text-[#6C788B]">Thermal headroom and mass airflow indicators</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="rpm" stroke="#6C788B" tick={{ fontSize: 11 }} />
                <YAxis stroke="#6C788B" tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#131820', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="origTempC" name="Orig EGT (°C)" stroke="#6C788B" strokeWidth={2} dot={false} />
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
