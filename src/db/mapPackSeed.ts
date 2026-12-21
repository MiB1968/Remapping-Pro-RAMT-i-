import type { MapPackRecord } from '../types/ecu';

export const SUPPORTED_ECU_FAMILIES = [
  'MD1CP004',
  'EDC17C46',
  'MED17.5',
  'SID208',
  'DCM3.7',
  'MG1CS001',
  'NEC76F00xx',
] as const;

export type SupportedEcuFamily = (typeof SUPPORTED_ECU_FAMILIES)[number];

/**
 * Reference taxonomy previews ONLY.
 * Zero fabricated hex addresses or calibration values are included.
 * For MD1CP004, the 20 folder categories reflect the visible taxonomy summing dynamically to 406 entries.
 */
export const REFERENCE_TAXONOMY_PACKS: MapPackRecord[] = [
  {
    id: 'tax-md1cp004',
    name: 'MD1CP004 Reference Taxonomy (Preview)',
    ecuFamily: 'MD1CP004',
    sourceKind: 'taxonomy-preview',
    importedAt: '2026-01-01T00:00:00.000Z',
    notes:
      'Folder-level taxonomy preview only. No addresses or calibration definitions are fabricated — import a licensed A2L, JSON, or CSV pack to inspect real offsets.',
    folders: [
      { id: 'md1-01', name: 'Torque monitoring', previewCount: 4, entries: [] },
      { id: 'md1-02', name: 'Engine torque request', previewCount: 16, entries: [] },
      { id: 'md1-03', name: 'Start of injection SOI', previewCount: 99, entries: [] },
      { id: 'md1-04', name: 'Injection system', previewCount: 29, entries: [] },
      { id: 'md1-05', name: 'Exhaust gas temperature EGT', previewCount: 18, entries: [] },
      { id: 'md1-06', name: 'Turbo boost pressure control', previewCount: 28, entries: [] },
      { id: 'md1-07', name: 'Turbo boost pressure', previewCount: 36, entries: [] },
      { id: 'md1-08', name: 'Maximum RPM limiter', previewCount: 3, entries: [] },
      { id: 'md1-09', name: 'Engine torque limiters', previewCount: 26, entries: [] },
      { id: 'md1-10', name: 'SCR Dosing & Catalyst Management', previewCount: 6, entries: [] },
      { id: 'md1-11', name: 'Gearbox torque limiter', previewCount: 3, entries: [] },
      { id: 'md1-12', name: 'Vehicle speed limiters', previewCount: 9, entries: [] },
      { id: 'md1-13', name: 'Air Mass Management', previewCount: 14, entries: [] },
      { id: 'md1-14', name: 'Air control', previewCount: 53, entries: [] },
      { id: 'md1-15', name: 'Diesel Particulate Filter Management', previewCount: 8, entries: [] },
      { id: 'md1-16', name: 'MAP Sensor Strategy & Calibration', previewCount: 5, entries: [] },
      { id: 'md1-17', name: 'NOx Sensor Management', previewCount: 5, entries: [] },
      { id: 'md1-18', name: 'Oil Pressure Strategy & Control', previewCount: 4, entries: [] },
      { id: 'md1-19', name: 'Exhaust Gas Recirculation Management', previewCount: 7, entries: [] },
      { id: 'md1-20', name: 'Rail pressure', previewCount: 33, entries: [] },
    ],
  },
  {
    id: 'tax-edc17c46',
    name: 'EDC17C46 Reference Taxonomy (Preview)',
    ecuFamily: 'EDC17C46',
    sourceKind: 'taxonomy-preview',
    importedAt: '2026-01-01T00:00:00.000Z',
    notes: 'Category-level preview for Bosch EDC17C46 common-rail diesel platforms. Import A2L/JSON/CSV for verified offsets.',
    folders: [
      { id: 'edc-01', name: 'Driver wish & torque request', previewCount: 6, entries: [] },
      { id: 'edc-02', name: 'Torque limiters & gearbox limits', previewCount: 9, entries: [] },
      { id: 'edc-03', name: 'Injection duration & SOI', previewCount: 14, entries: [] },
      { id: 'edc-04', name: 'Rail pressure targets & limiters', previewCount: 8, entries: [] },
      { id: 'edc-05', name: 'Turbo boost pressure & N75 control', previewCount: 12, entries: [] },
      { id: 'edc-06', name: 'Air mass & EGR strategy', previewCount: 10, entries: [] },
      { id: 'edc-07', name: 'Smoke / lambda limiter', previewCount: 6, entries: [] },
      { id: 'edc-08', name: 'Thermal & EGT protection', previewCount: 5, entries: [] },
    ],
  },
  {
    id: 'tax-med175',
    name: 'MED17.5 Reference Taxonomy (Preview)',
    ecuFamily: 'MED17.5',
    sourceKind: 'taxonomy-preview',
    importedAt: '2026-01-01T00:00:00.000Z',
    notes: 'Category-level preview for Bosch MED17.5 direct-injection gasoline platforms.',
    folders: [
      { id: 'med-01', name: 'Load & torque structure', previewCount: 8, entries: [] },
      { id: 'med-02', name: 'Ignition timing & knock control', previewCount: 12, entries: [] },
      { id: 'med-03', name: 'Lambda & fuel enrichment', previewCount: 9, entries: [] },
      { id: 'med-04', name: 'Boost target & wastegate PID', previewCount: 11, entries: [] },
      { id: 'med-05', name: 'Throttle & airflow modeling', previewCount: 7, entries: [] },
      { id: 'med-06', name: 'RPM & speed limiters', previewCount: 4, entries: [] },
    ],
  },
  {
    id: 'tax-sid208',
    name: 'SID208 Reference Taxonomy (Preview)',
    ecuFamily: 'SID208',
    sourceKind: 'taxonomy-preview',
    importedAt: '2026-01-01T00:00:00.000Z',
    notes: 'Category-level preview for Continental SID208 diesel platforms.',
    folders: [
      { id: 'sid-01', name: 'Torque request & limiting', previewCount: 8, entries: [] },
      { id: 'sid-02', name: 'Injection timing & quantity', previewCount: 11, entries: [] },
      { id: 'sid-03', name: 'Rail pressure management', previewCount: 7, entries: [] },
      { id: 'sid-04', name: 'Boost control & VGT duty', previewCount: 9, entries: [] },
      { id: 'sid-05', name: 'DPF & EGR strategy', previewCount: 6, entries: [] },
    ],
  },
  {
    id: 'tax-dcm37',
    name: 'DCM3.7 Reference Taxonomy (Preview)',
    ecuFamily: 'DCM3.7',
    sourceKind: 'taxonomy-preview',
    importedAt: '2026-01-01T00:00:00.000Z',
    notes: 'Category-level preview for Delphi DCM3.7AP diesel platforms.',
    folders: [
      { id: 'dcm-01', name: 'Torque & pedal conversion', previewCount: 7, entries: [] },
      { id: 'dcm-02', name: 'Common-rail pressure control', previewCount: 6, entries: [] },
      { id: 'dcm-03', name: 'Boost target & limiter', previewCount: 8, entries: [] },
      { id: 'dcm-04', name: 'Injection timing & pilot', previewCount: 10, entries: [] },
    ],
  },
  {
    id: 'tax-mg1cs001',
    name: 'MG1CS001 Reference Taxonomy (Preview)',
    ecuFamily: 'MG1CS001',
    sourceKind: 'taxonomy-preview',
    importedAt: '2026-01-01T00:00:00.000Z',
    notes: 'Category-level preview for Bosch MG1CS001 gasoline turbo platforms.',
    folders: [
      { id: 'mg1-01', name: 'Torque model & monitoring', previewCount: 10, entries: [] },
      { id: 'mg1-02', name: 'Load & boost control', previewCount: 12, entries: [] },
      { id: 'mg1-03', name: 'Ignition & VANOS phasing', previewCount: 14, entries: [] },
      { id: 'mg1-04', name: 'Fuel rail & lambda control', previewCount: 9, entries: [] },
    ],
  },
  {
    id: 'tax-nec76f00xx',
    name: 'NEC76F00xx Reference Taxonomy (Preview)',
    ecuFamily: 'NEC76F00xx',
    sourceKind: 'taxonomy-preview',
    importedAt: '2026-01-01T00:00:00.000Z',
    notes: 'Category-level preview for Denso Gen1 diesel platforms.',
    folders: [
      { id: 'den-01', name: 'Torque limiters & throttle', previewCount: 6, entries: [] },
      { id: 'den-02', name: 'Injection duration & SOI', previewCount: 9, entries: [] },
      { id: 'den-03', name: 'Rail pressure & SCV duty', previewCount: 5, entries: [] },
      { id: 'den-04', name: 'Boost control & MAP limits', previewCount: 7, entries: [] },
    ],
  },
];
