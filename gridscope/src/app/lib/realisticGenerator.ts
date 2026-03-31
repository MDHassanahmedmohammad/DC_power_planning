// src/app/lib/realisticGenerator.ts
// ═══════════════════════════════════════════════════════════════════════
// TypeScript port of data/realistic_dc_generator.py
// Generates DcComponent[] compatible with VoltSight's existing type system
// ═══════════════════════════════════════════════════════════════════════

import type { DcComponent } from './types';

// ── Constants ────────────────────────────────────────────────────────
const VOLTAGE_LL = 208;
const SQRT3 = Math.sqrt(3);
const NEC_CONT_FACTOR = 0.80;

// ── Seeded PRNG (mulberry32) ─────────────────────────────────────────
function createRng(seed: number) {
    let s = seed | 0;
    return {
        next(): number {               // returns [0, 1)
            s |= 0; s = s + 0x6D2B79F5 | 0;
            let t = Math.imul(s ^ s >>> 15, 1 | s);
            t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        },
        gauss(mean: number, std: number): number {
            // Box-Muller
            const u1 = this.next();
            const u2 = this.next();
            const z = Math.sqrt(-2 * Math.log(u1 || 1e-10)) * Math.cos(2 * Math.PI * u2);
            return mean + z * std;
        },
        choice<T>(arr: T[]): T {
            return arr[Math.floor(this.next() * arr.length)];
        },
    };
}

// ── Workload Classes ─────────────────────────────────────────────────
export type WorkloadClass =
    | 'gpu_training' | 'gpu_inference' | 'hpc_burst'
    | 'general_compute' | 'storage' | 'network' | 'legacy_it';

interface WorkloadProfile {
    kwMean: number; kwStd: number; kwMin: number; kwMax: number;
    pfRated: number; pfLight: number;
    thdPct: number;
    typicalImbalancePct: number;
    label: string;
}

const PROFILES: Record<WorkloadClass, WorkloadProfile> = {
    gpu_training: { kwMean: 40, kwStd: 8, kwMin: 25, kwMax: 60, pfRated: 0.97, pfLight: 0.88, thdPct: 8, typicalImbalancePct: 0.05, label: 'GPU Training' },
    gpu_inference: { kwMean: 22, kwStd: 5, kwMin: 10, kwMax: 35, pfRated: 0.96, pfLight: 0.87, thdPct: 9, typicalImbalancePct: 0.06, label: 'GPU Inference' },
    hpc_burst: { kwMean: 18, kwStd: 6, kwMin: 8, kwMax: 30, pfRated: 0.96, pfLight: 0.85, thdPct: 10, typicalImbalancePct: 0.07, label: 'HPC Burst' },
    general_compute: { kwMean: 8, kwStd: 2.5, kwMin: 3, kwMax: 15, pfRated: 0.95, pfLight: 0.82, thdPct: 12, typicalImbalancePct: 0.10, label: 'General Compute' },
    storage: { kwMean: 6, kwStd: 1.5, kwMin: 3, kwMax: 12, pfRated: 0.90, pfLight: 0.82, thdPct: 18, typicalImbalancePct: 0.08, label: 'Storage' },
    network: { kwMean: 4, kwStd: 0.8, kwMin: 2, kwMax: 7, pfRated: 0.92, pfLight: 0.80, thdPct: 20, typicalImbalancePct: 0.06, label: 'Network' },
    legacy_it: { kwMean: 4.5, kwStd: 1.5, kwMin: 1, kwMax: 8, pfRated: 0.88, pfLight: 0.75, thdPct: 25, typicalImbalancePct: 0.15, label: 'Legacy IT' },
};

// ── Cable Table (NEC Table 9 / 310.15) ───────────────────────────────
interface CableSpec { gaugeLabel: string; mm2: number; ampacity: number; }
const CABLE_TABLE: CableSpec[] = [
    { gaugeLabel: '14 AWG', mm2: 2.08, ampacity: 15 },
    { gaugeLabel: '12 AWG', mm2: 3.31, ampacity: 20 },
    { gaugeLabel: '10 AWG', mm2: 5.26, ampacity: 30 },
    { gaugeLabel: '8 AWG', mm2: 8.37, ampacity: 50 },
    { gaugeLabel: '6 AWG', mm2: 13.3, ampacity: 65 },
    { gaugeLabel: '4 AWG', mm2: 21.1, ampacity: 85 },
    { gaugeLabel: '2 AWG', mm2: 33.6, ampacity: 115 },
    { gaugeLabel: '1/0', mm2: 53.5, ampacity: 150 },
    { gaugeLabel: '2/0', mm2: 67.4, ampacity: 175 },
    { gaugeLabel: '3/0', mm2: 85.0, ampacity: 200 },
    { gaugeLabel: '4/0', mm2: 107.2, ampacity: 230 },
    { gaugeLabel: '350MCM', mm2: 177.3, ampacity: 310 },
    { gaugeLabel: '500MCM', mm2: 253.4, ampacity: 380 },
];

function pickCable(currentA: number): CableSpec {
    const needed = currentA / NEC_CONT_FACTOR;
    return CABLE_TABLE.find(c => c.ampacity >= needed) ?? CABLE_TABLE[CABLE_TABLE.length - 1];
}

// ── Standard Breaker Sizes ───────────────────────────────────────────
const STD_BREAKERS = [20, 30, 40, 50, 60, 70, 80, 100, 125, 150, 175, 200, 225, 250, 300, 350, 400, 500, 600, 800, 1000, 1200, 1600, 2000, 2500, 3000];
function nextBreaker(minAmps: number): number {
    return STD_BREAKERS.find(s => s >= minAmps) ?? 3000;
}

// ── Topology Presets ─────────────────────────────────────────────────
export type TopologyPreset = 'ai_heavy' | 'mixed_modern' | 'legacy_colo' | 'hyperscale' | 'edge_dc';

interface PresetConfig {
    label: string;
    description: string;
    nUps: number;
    nPdusPerUps: number;
    nRppsPerPdu: number;
    nRacksPerRpp: number;
    upsKw: number;
    upsModules: number;
    upsConfig: 'N' | 'N+1' | '2N';
    feederLengthM: number;
    branchLengthM: number;
    workloadMix: Partial<Record<WorkloadClass, number>>;
}

const PRESETS: Record<TopologyPreset, PresetConfig> = {
    ai_heavy: {
        label: 'AI / GPU Heavy',
        description: '60% GPU racks, high density, N+1 UPS',
        nUps: 2, nPdusPerUps: 2, nRppsPerPdu: 3, nRacksPerRpp: 6,
        upsKw: 750, upsModules: 4, upsConfig: 'N+1',
        feederLengthM: 24, branchLengthM: 8,
        workloadMix: { gpu_training: 0.40, gpu_inference: 0.25, hpc_burst: 0.15, general_compute: 0.10, network: 0.05, storage: 0.05 },
    },
    mixed_modern: {
        label: 'Mixed Modern',
        description: 'Balanced AI + HPC + enterprise workloads',
        nUps: 2, nPdusPerUps: 2, nRppsPerPdu: 3, nRacksPerRpp: 8,
        upsKw: 500, upsModules: 4, upsConfig: 'N+1',
        feederLengthM: 18, branchLengthM: 6,
        workloadMix: { gpu_training: 0.20, gpu_inference: 0.15, hpc_burst: 0.15, general_compute: 0.30, storage: 0.10, network: 0.05, legacy_it: 0.05 },
    },
    legacy_colo: {
        label: 'Legacy Colocation',
        description: 'Traditional low-density facility',
        nUps: 2, nPdusPerUps: 3, nRppsPerPdu: 4, nRacksPerRpp: 10,
        upsKw: 250, upsModules: 2, upsConfig: 'N',
        feederLengthM: 15, branchLengthM: 5,
        workloadMix: { legacy_it: 0.50, general_compute: 0.30, storage: 0.15, network: 0.05 },
    },
    hyperscale: {
        label: 'Hyperscale',
        description: 'Large-scale uniform compute, 2N redundancy',
        nUps: 4, nPdusPerUps: 3, nRppsPerPdu: 4, nRacksPerRpp: 12,
        upsKw: 1000, upsModules: 6, upsConfig: '2N',
        feederLengthM: 30, branchLengthM: 9,
        workloadMix: { general_compute: 0.60, storage: 0.20, network: 0.10, gpu_inference: 0.10 },
    },
    edge_dc: {
        label: 'Edge / Micro DC',
        description: 'Small edge deployment, 10 racks',
        nUps: 1, nPdusPerUps: 1, nRppsPerPdu: 2, nRacksPerRpp: 5,
        upsKw: 100, upsModules: 2, upsConfig: 'N+1',
        feederLengthM: 9, branchLengthM: 3,
        workloadMix: { gpu_inference: 0.30, general_compute: 0.40, network: 0.20, storage: 0.10 },
    },
};

export function getPresetInfo(): { id: TopologyPreset; label: string; description: string; rackCount: number }[] {
    return (Object.keys(PRESETS) as TopologyPreset[]).map(id => {
        const p = PRESETS[id];
        const totalRacks = p.nUps * p.nPdusPerUps * p.nRppsPerPdu * p.nRacksPerRpp;
        return { id, label: p.label, description: p.description, rackCount: totalRacks };
    });
}

// ═══════════════════════════════════════════════════════════════════════
// MAIN GENERATOR
// ═══════════════════════════════════════════════════════════════════════

export function generateTopology(preset: TopologyPreset, seed = 42): DcComponent[] {
    const cfg = PRESETS[preset];
    const rng = createRng(seed);
    const components: DcComponent[] = [];

    // Pick workload for a rack based on mix weights
    function pickWorkload(): WorkloadClass {
        const entries = Object.entries(cfg.workloadMix) as [WorkloadClass, number][];
        const total = entries.reduce((s, [, w]) => s + w, 0);
        let r = rng.next() * total;
        for (const [wl, w] of entries) {
            r -= w;
            if (r <= 0) return wl;
        }
        return entries[entries.length - 1][0];
    }

    // Sample rack kW from workload profile
    function sampleKw(wl: WorkloadClass): number {
        const p = PROFILES[wl];
        const kw = rng.gauss(p.kwMean, p.kwStd);
        return Math.round(Math.max(p.kwMin, Math.min(p.kwMax, kw)) * 100) / 100;
    }

    // ── Utility Feed ────────────────────────────────────────────────
    const totalUpsKw = cfg.nUps * cfg.upsKw;
    const utilityId = 'utility-feed-a';
    components.push({
        id: utilityId,
        name: 'Utility Feed A',
        type: 'utility',
        ratedCapacityKW: totalUpsKw * 1.3,
        currentLoadKW: 0,  // filled later
        utilizationPct: 0,
        breakerRatingA: nextBreaker((totalUpsKw * 1.3 * 1000) / (SQRT3 * 11000)),
        voltageV: 11000,
        phases: 3,
        location: 'Main Switchgear Room',
        childIds: [],
        efficiency: 0.998,
        cableLengthM: 50,
        cableGaugeMM2: 253.4,
        cableMaterial: 'Cu',
    });

    // ── Transformer(s) ─────────────────────────────────────────────
    const nXfmr = cfg.nUps <= 2 ? 1 : 2;
    const xfmrIds: string[] = [];
    for (let xi = 0; xi < nXfmr; xi++) {
        const xId = `xfmr-${xi + 1}`;
        xfmrIds.push(xId);
        components.push({
            id: xId,
            name: `Transformer T${xi + 1}`,
            type: 'transformer',
            ratedCapacityKW: totalUpsKw / nXfmr,
            currentLoadKW: 0,
            utilizationPct: 0,
            breakerRatingA: nextBreaker((totalUpsKw / nXfmr * 1000) / (SQRT3 * VOLTAGE_LL)),
            voltageV: VOLTAGE_LL,
            phases: 3,
            location: 'Electrical Room',
            parentId: utilityId,
            childIds: [],
            efficiency: 0.985,
            cableLengthM: 30,
            cableGaugeMM2: 177.3,
            cableMaterial: 'Cu',
        });
        components[0].childIds!.push(xId);
    }

    // ── UPS Units ──────────────────────────────────────────────────
    let rackCounter = 0;
    const allRackKws: number[] = [];
    const upsIds: string[] = [];

    for (let u = 0; u < cfg.nUps; u++) {
        const path = u === 0 ? 'A' : u === 1 ? 'B' : `P${u}`;
        const upsId = `ups-${path.toLowerCase()}`;
        upsIds.push(upsId);
        const parentXfmr = xfmrIds[u % nXfmr];

        const effectiveKw = cfg.upsConfig === 'N+1'
            ? cfg.upsKw * (1 - 1 / cfg.upsModules)
            : cfg.upsKw;

        components.push({
            id: upsId,
            name: `UPS-${path} (${cfg.upsConfig})`,
            type: 'ups',
            ratedCapacityKW: cfg.upsKw,
            currentLoadKW: 0,
            utilizationPct: 0,
            breakerRatingA: nextBreaker((cfg.upsKw * 1000) / (SQRT3 * VOLTAGE_LL)),
            voltageV: VOLTAGE_LL,
            phases: 3,
            location: `UPS Room ${path}`,
            parentId: parentXfmr,
            childIds: [],
            efficiency: 0.95,
            redundancyMode: cfg.upsConfig,
            moduleCount: cfg.upsModules,
            moduleRatingKW: Math.round(cfg.upsKw / cfg.upsModules),
            preferredSource: path === 'A' || path === 'P0' ? 'A' : 'B',
            cableLengthM: 25,
            cableGaugeMM2: 177.3,
            cableMaterial: 'Cu',
        });
        // Link parent
        const xfmrComp = components.find(c => c.id === parentXfmr)!;
        xfmrComp.childIds = xfmrComp.childIds || [];
        xfmrComp.childIds.push(upsId);

        // ── PDUs per UPS ──────────────────────────────────────────
        for (let p = 0; p < cfg.nPdusPerUps; p++) {
            const pduId = `pdu-${path.toLowerCase()}${p + 1}`;
            components.push({
                id: pduId,
                name: `PDU-${path}${p + 1}`,
                type: 'pdu',
                ratedCapacityKW: Math.round(effectiveKw / cfg.nPdusPerUps),
                currentLoadKW: 0,
                utilizationPct: 0,
                breakerRatingA: nextBreaker((effectiveKw / cfg.nPdusPerUps * 1000) / (SQRT3 * VOLTAGE_LL)),
                voltageV: VOLTAGE_LL,
                phases: 3,
                location: `Hall ${path} Bay ${p + 1}`,
                parentId: upsId,
                childIds: [],
                efficiency: 0.992,
                preferredSource: path === 'A' || path === 'P0' ? 'A' : 'B',
                cableLengthM: cfg.feederLengthM,
                cableGaugeMM2: 107.2,
                cableMaterial: 'Cu',
            });
            const upsComp = components.find(c => c.id === upsId)!;
            upsComp.childIds = upsComp.childIds || [];
            upsComp.childIds.push(pduId);

            // ── RPPs per PDU ────────────────────────────────────────
            for (let r = 0; r < cfg.nRppsPerPdu; r++) {
                const rppId = `rpp-${path.toLowerCase()}${p + 1}-${r + 1}`;
                const rppRackIds: string[] = [];
                let rppTotalKw = 0;

                // ── Racks per RPP ──────────────────────────────────
                for (let rk = 0; rk < cfg.nRacksPerRpp; rk++) {
                    rackCounter++;
                    const wl = pickWorkload();
                    const prof = PROFILES[wl];
                    const kw = sampleKw(wl);
                    const pf = prof.pfRated;
                    const kva = kw / pf;
                    const iPhase = (kva * 1000) / (SQRT3 * VOLTAGE_LL);

                    // Imbalance model
                    const imbFrac = rng.next() * prof.typicalImbalancePct;
                    const phases: ['A', 'B', 'C'] = ['A', 'B', 'C'];
                    const hotPhase = rng.choice(phases);
                    const iHot = iPhase * (1 + imbFrac * 2);
                    const iOther = iPhase * (1 - imbFrac);

                    const cable = pickCable(iHot * 1.25);

                    const rackId = `rack-${path.toLowerCase()}${p + 1}-${r + 1}-${String(rk + 1).padStart(2, '0')}`;
                    rppRackIds.push(rackId);
                    rppTotalKw += kw;
                    allRackKws.push(kw);

                    // Phase allocation fractions
                    const allocA = hotPhase === 'A' ? (1 + imbFrac * 2) / 3 : (1 - imbFrac) / 3;
                    const allocB = hotPhase === 'B' ? (1 + imbFrac * 2) / 3 : (1 - imbFrac) / 3;
                    const allocC = 1 - allocA - allocB;

                    components.push({
                        id: rackId,
                        name: `${prof.label} Rack ${String(rackCounter).padStart(3, '0')}`,
                        type: 'rack',
                        ratedCapacityKW: Math.round(prof.kwMax * 1.2),
                        currentLoadKW: kw,
                        utilizationPct: Math.round((kw / (prof.kwMax * 1.2)) * 1000) / 10,
                        breakerRatingA: nextBreaker(iHot / NEC_CONT_FACTOR),
                        voltageV: VOLTAGE_LL,
                        phases: 3,
                        location: `Hall ${path} Row ${p + 1} Col ${rk + 1}`,
                        parentId: rppId,
                        powerFactor: pf,
                        phaseAllocation: [
                            Math.round(allocA * 1000) / 1000,
                            Math.round(allocB * 1000) / 1000,
                            Math.round(allocC * 1000) / 1000,
                        ],
                        phaseImbalance: imbFrac > 0.05,
                        preferredSource: path === 'A' || path === 'P0' ? 'A' : 'B',
                        cableLengthM: cfg.branchLengthM,
                        cableGaugeMM2: cable.mm2,
                        cableMaterial: 'Cu',
                        efficiency: 1.0,
                        model: `${prof.label} (THD ${prof.thdPct}%)`,
                    });
                }

                // RPP component
                const rppBreakerA = nextBreaker((rppTotalKw * 1000) / (SQRT3 * VOLTAGE_LL) / NEC_CONT_FACTOR);
                const rppCable = pickCable((rppTotalKw * 1000) / (SQRT3 * VOLTAGE_LL));

                components.push({
                    id: rppId,
                    name: `RPP-${path}${p + 1}-${r + 1}`,
                    type: 'rpp',
                    ratedCapacityKW: Math.round(rppBreakerA * NEC_CONT_FACTOR * SQRT3 * VOLTAGE_LL / 1000),
                    currentLoadKW: Math.round(rppTotalKw * 100) / 100,
                    utilizationPct: 0, // recalculated below
                    breakerRatingA: rppBreakerA,
                    voltageV: VOLTAGE_LL,
                    phases: 3,
                    location: `Hall ${path} Row ${p + 1} Panel ${r + 1}`,
                    parentId: pduId,
                    childIds: rppRackIds,
                    preferredSource: path === 'A' || path === 'P0' ? 'A' : 'B',
                    cableLengthM: cfg.feederLengthM * 0.6,
                    cableGaugeMM2: rppCable.mm2,
                    cableMaterial: 'Cu',
                    efficiency: 0.998,
                });

                // Update PDU child list
                const pduComp = components.find(c => c.id === pduId)!;
                pduComp.childIds = pduComp.childIds || [];
                pduComp.childIds.push(rppId);
            }
        }
    }

    // ── Bottom-up aggregation ──────────────────────────────────────
    // Aggregate loads upward: RPP → PDU → UPS → XFMR → Utility
    function sumChildLoad(parentId: string): number {
        const children = components.filter(c => c.parentId === parentId);
        if (children.length === 0) return 0;
        return children.reduce((sum, child) => {
            if (child.type === 'rack') return sum + child.currentLoadKW;
            const childLoad = sumChildLoad(child.id);
            child.currentLoadKW = Math.round(childLoad * 100) / 100;
            return sum + childLoad;
        }, 0);
    }

    // Process from top
    const utilComp = components.find(c => c.id === utilityId)!;
    utilComp.currentLoadKW = Math.round(sumChildLoad(utilityId) * 100) / 100;

    // Recalculate utilization for everything
    for (const c of components) {
        if (c.ratedCapacityKW > 0) {
            c.utilizationPct = Math.round((c.currentLoadKW / c.ratedCapacityKW) * 1000) / 10;
        }
    }

    return components;
}
