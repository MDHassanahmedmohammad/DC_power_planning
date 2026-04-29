// src/app/data/normalOpsData.ts
// ══════════════════════════════════════════════════════════════════════
// Normal Operations Demo Dataset — "Day in the Life" of a healthy DC
// Shows: mostly green, a few yellow warnings, 1-2 orange watch items
// ══════════════════════════════════════════════════════════════════════

import type { DcComponent } from '../lib/types';

// Helper: build a component with calculated utilization
function comp(partial: Omit<DcComponent, 'utilizationPct'> & { utilizationPct?: number }): DcComponent {
    const c = partial as DcComponent;
    c.utilizationPct = c.ratedCapacityKW > 0
        ? Math.round((c.currentLoadKW / c.ratedCapacityKW) * 1000) / 10
        : 0;
    return c;
}

// ═══════════════════════════════════════════════════════════════════
// NORMAL OPS — a well-provisioned enterprise DC with healthy margins
// ═══════════════════════════════════════════════════════════════════
export const normalOpsComponents: DcComponent[] = [
    // ─── Utility Feed ────────────────────────────────────────────
    comp({
        id: 'util-1', name: 'Utility Feed A (11kV)', type: 'utility',
        ratedCapacityKW: 4000, currentLoadKW: 1560,
        breakerRatingA: 200, voltageV: 11000, phases: 3,
        location: 'Main Switchgear Room',
        childIds: ['xfmr-1', 'xfmr-2'],
        efficiency: 0.998,
        cableLengthM: 50, cableGaugeMM2: 95, cableMaterial: 'Cu',
    }),

    // ─── Transformers ────────────────────────────────────────────
    comp({
        id: 'xfmr-1', name: 'TX-MH-01A (2 MVA)', type: 'transformer',
        ratedCapacityKW: 2000, currentLoadKW: 780,
        breakerRatingA: 1600, voltageV: 480, phases: 3,
        location: 'Electrical Room', parentId: 'util-1',
        childIds: ['ups-a', 'ups-b'],
        efficiency: 0.985,
        cableLengthM: 30, cableGaugeMM2: 300, cableMaterial: 'Cu',
    }),
    comp({
        id: 'xfmr-2', name: 'TX-MH-02A (2 MVA)', type: 'transformer',
        ratedCapacityKW: 2000, currentLoadKW: 780,
        breakerRatingA: 1600, voltageV: 480, phases: 3,
        location: 'Electrical Room', parentId: 'util-1',
        childIds: ['ups-c', 'ups-d'],
        efficiency: 0.985,
        cableLengthM: 30, cableGaugeMM2: 300, cableMaterial: 'Cu',
    }),

    // ─── UPS Systems ─────────────────────────────────────────────
    comp({
        id: 'ups-a', name: 'UPS-A (N+1)', type: 'ups',
        ratedCapacityKW: 600, currentLoadKW: 380,
        breakerRatingA: 1000, voltageV: 480, phases: 3,
        location: 'UPS Room A', parentId: 'xfmr-1',
        childIds: ['pdu-a1', 'pdu-a2'],
        thermalMarginPct: 30, efficiency: 0.95,
        redundancyMode: 'N+1', moduleCount: 4, moduleRatingKW: 150,
        preferredSource: 'A',
        cableLengthM: 25, cableGaugeMM2: 300, cableMaterial: 'Cu',
    }),
    comp({
        id: 'ups-b', name: 'UPS-B (N+1)', type: 'ups',
        ratedCapacityKW: 600, currentLoadKW: 380,
        breakerRatingA: 1000, voltageV: 480, phases: 3,
        location: 'UPS Room A', parentId: 'xfmr-1',
        childIds: ['pdu-b1', 'pdu-b2'],
        thermalMarginPct: 33, efficiency: 0.95,
        redundancyMode: 'N+1', moduleCount: 4, moduleRatingKW: 150,
        preferredSource: 'A',
        cableLengthM: 25, cableGaugeMM2: 300, cableMaterial: 'Cu',
    }),
    comp({
        id: 'ups-c', name: 'UPS-C (N+1)', type: 'ups',
        ratedCapacityKW: 600, currentLoadKW: 380,
        breakerRatingA: 1000, voltageV: 480, phases: 3,
        location: 'UPS Room B', parentId: 'xfmr-2',
        childIds: ['pdu-c1', 'pdu-c2'],
        thermalMarginPct: 37, efficiency: 0.95,
        redundancyMode: 'N+1', moduleCount: 4, moduleRatingKW: 150,
        preferredSource: 'B',
        cableLengthM: 25, cableGaugeMM2: 300, cableMaterial: 'Cu',
    }),
    comp({
        id: 'ups-d', name: 'UPS-D (N+1)', type: 'ups',
        ratedCapacityKW: 600, currentLoadKW: 380,
        breakerRatingA: 1000, voltageV: 480, phases: 3,
        location: 'UPS Room B', parentId: 'xfmr-2',
        childIds: ['pdu-d1', 'pdu-d2'],
        thermalMarginPct: 43, efficiency: 0.95,
        redundancyMode: 'N+1', moduleCount: 4, moduleRatingKW: 150,
        preferredSource: 'B',
        cableLengthM: 25, cableGaugeMM2: 300, cableMaterial: 'Cu',
    }),

    // ─── PDUs (8 total) ──────────────────────────────────────────
    // Hall A — GPU / AI zone (slightly higher utilization)
    comp({
        id: 'pdu-a1', name: 'PDU-A1', type: 'pdu',
        ratedCapacityKW: 300, currentLoadKW: 190,
        breakerRatingA: 800, voltageV: 208, phases: 3,
        location: 'Hall A Row 1', parentId: 'ups-a',
        childIds: ['rpp-a1-1', 'rpp-a1-2'],
        efficiency: 0.992, preferredSource: 'A',
        cableLengthM: 18, cableGaugeMM2: 250, cableMaterial: 'Cu',
    }),
    comp({
        id: 'pdu-a2', name: 'PDU-A2', type: 'pdu',
        ratedCapacityKW: 300, currentLoadKW: 190,
        breakerRatingA: 800, voltageV: 208, phases: 3,
        location: 'Hall A Row 2', parentId: 'ups-a',
        childIds: ['rpp-a2-1', 'rpp-a2-2'],
        efficiency: 0.992, preferredSource: 'A',
        cableLengthM: 22, cableGaugeMM2: 250, cableMaterial: 'Cu',
    }),
    // Hall B — enterprise compute (moderate)
    comp({
        id: 'pdu-b1', name: 'PDU-B1', type: 'pdu',
        ratedCapacityKW: 300, currentLoadKW: 190,
        breakerRatingA: 800, voltageV: 208, phases: 3,
        location: 'Hall B Row 1', parentId: 'ups-b',
        childIds: ['rpp-b1-1', 'rpp-b1-2'],
        efficiency: 0.992, preferredSource: 'A',
        cableLengthM: 20, cableGaugeMM2: 250, cableMaterial: 'Cu',
    }),
    comp({
        id: 'pdu-b2', name: 'PDU-B2', type: 'pdu',
        ratedCapacityKW: 300, currentLoadKW: 190,
        breakerRatingA: 800, voltageV: 208, phases: 3,
        location: 'Hall B Row 2', parentId: 'ups-b',
        childIds: ['rpp-b2-1', 'rpp-b2-2'],
        efficiency: 0.992, preferredSource: 'A',
        cableLengthM: 24, cableGaugeMM2: 250, cableMaterial: 'Cu',
    }),
    // Hall C — storage & network (lighter)
    comp({
        id: 'pdu-c1', name: 'PDU-C1', type: 'pdu',
        ratedCapacityKW: 300, currentLoadKW: 190,
        breakerRatingA: 800, voltageV: 208, phases: 3,
        location: 'Hall C Row 1', parentId: 'ups-c',
        childIds: ['rpp-c1-1', 'rpp-c1-2'],
        efficiency: 0.992, preferredSource: 'B',
        cableLengthM: 18, cableGaugeMM2: 250, cableMaterial: 'Cu',
    }),
    comp({
        id: 'pdu-c2', name: 'PDU-C2', type: 'pdu',
        ratedCapacityKW: 300, currentLoadKW: 190,
        breakerRatingA: 800, voltageV: 208, phases: 3,
        location: 'Hall C Row 2', parentId: 'ups-c',
        childIds: ['rpp-c2-1', 'rpp-c2-2'],
        efficiency: 0.992, preferredSource: 'B',
        cableLengthM: 22, cableGaugeMM2: 250, cableMaterial: 'Cu',
    }),
    // Hall D — mixed (moderate load)
    comp({
        id: 'pdu-d1', name: 'PDU-D1', type: 'pdu',
        ratedCapacityKW: 300, currentLoadKW: 190,
        breakerRatingA: 800, voltageV: 208, phases: 3,
        location: 'Hall D Row 1', parentId: 'ups-d',
        childIds: ['rpp-d1-1', 'rpp-d1-2'],
        efficiency: 0.992, preferredSource: 'B',
        cableLengthM: 18, cableGaugeMM2: 250, cableMaterial: 'Cu',
    }),
    comp({
        id: 'pdu-d2', name: 'PDU-D2', type: 'pdu',
        ratedCapacityKW: 300, currentLoadKW: 190,
        breakerRatingA: 800, voltageV: 208, phases: 3,
        location: 'Hall D Row 2', parentId: 'ups-d',
        childIds: ['rpp-d2-1', 'rpp-d2-2'],
        efficiency: 0.992, preferredSource: 'B',
        cableLengthM: 24, cableGaugeMM2: 250, cableMaterial: 'Cu',
    }),

    // ─── RPPs (16 total, 2 per PDU) ──────────────────────────────
    // Hall A RPPs (GPU zone — slightly warmer)
    comp({
        id: 'rpp-a1-1', name: 'RPP-A1-01 (600A/3P)', type: 'rpp',
        ratedCapacityKW: 150, currentLoadKW: 95,
        breakerRatingA: 600, voltageV: 208, phases: 3,
        location: 'Hall A Row 1 Panel 1', parentId: 'pdu-a1',
        childIds: ['rack-a1-01', 'rack-a1-02', 'rack-a1-03'],
        preferredSource: 'A',
        cableLengthM: 12, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    comp({
        id: 'rpp-a1-2', name: 'RPP-A1-02 (600A/3P)', type: 'rpp',
        ratedCapacityKW: 150, currentLoadKW: 95,
        breakerRatingA: 600, voltageV: 208, phases: 3,
        location: 'Hall A Row 1 Panel 2', parentId: 'pdu-a1',
        childIds: ['rack-a1-04', 'rack-a1-05', 'rack-a1-06'],
        preferredSource: 'A',
        cableLengthM: 14, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    comp({
        id: 'rpp-a2-1', name: 'RPP-A2-01 (600A/3P)', type: 'rpp',
        ratedCapacityKW: 150, currentLoadKW: 95,
        breakerRatingA: 600, voltageV: 208, phases: 3,
        location: 'Hall A Row 2 Panel 1', parentId: 'pdu-a2',
        childIds: ['rack-a2-01', 'rack-a2-02', 'rack-a2-03'],
        preferredSource: 'A',
        cableLengthM: 12, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    comp({
        id: 'rpp-a2-2', name: 'RPP-A2-02 (400A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 600, voltageV: 208, phases: 3,
        location: 'Hall A Row 2 Panel 2', parentId: 'pdu-a2',
        childIds: ['rack-a2-04', 'rack-a2-05', 'rack-a2-06'],
        preferredSource: 'A',
        cableLengthM: 16, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    // Hall B RPPs (enterprise — well balanced)
    comp({
        id: 'rpp-b1-1', name: 'RPP-B1-01 (200A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall B Row 1 Panel 1', parentId: 'pdu-b1',
        childIds: ['rack-b1-01', 'rack-b1-02', 'rack-b1-03'],
        preferredSource: 'A',
        cableLengthM: 14, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    comp({
        id: 'rpp-b1-2', name: 'RPP-B1-02 (200A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall B Row 1 Panel 2', parentId: 'pdu-b1',
        childIds: ['rack-b1-04', 'rack-b1-05', 'rack-b1-06'],
        preferredSource: 'A',
        cableLengthM: 16, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    comp({
        id: 'rpp-b2-1', name: 'RPP-B2-01 (200A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall B Row 2 Panel 1', parentId: 'pdu-b2',
        childIds: ['rack-b2-01', 'rack-b2-02', 'rack-b2-03'],
        preferredSource: 'A',
        cableLengthM: 14, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    comp({
        id: 'rpp-b2-2', name: 'RPP-B2-02 (200A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall B Row 2 Panel 2', parentId: 'pdu-b2',
        childIds: ['rack-b2-04', 'rack-b2-05', 'rack-b2-06'],
        preferredSource: 'A',
        cableLengthM: 18, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    // Hall C RPPs (storage — lighter)
    comp({
        id: 'rpp-c1-1', name: 'RPP-C1-01 (200A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall C Row 1 Panel 1', parentId: 'pdu-c1',
        childIds: ['rack-c1-01', 'rack-c1-02', 'rack-c1-03'],
        preferredSource: 'B',
        cableLengthM: 12, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    comp({
        id: 'rpp-c1-2', name: 'RPP-C1-02 (200A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall C Row 1 Panel 2', parentId: 'pdu-c1',
        childIds: ['rack-c1-04', 'rack-c1-05', 'rack-c1-06'],
        preferredSource: 'B',
        cableLengthM: 14, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    comp({
        id: 'rpp-c2-1', name: 'RPP-C2-01 (200A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall C Row 2 Panel 1', parentId: 'pdu-c2',
        childIds: ['rack-c2-01', 'rack-c2-02', 'rack-c2-03'],
        preferredSource: 'B',
        cableLengthM: 12, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    comp({
        id: 'rpp-c2-2', name: 'RPP-C2-02 (200A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall C Row 2 Panel 2', parentId: 'pdu-c2',
        childIds: ['rack-c2-04', 'rack-c2-05', 'rack-c2-06'],
        preferredSource: 'B',
        cableLengthM: 16, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    // Hall D RPPs
    comp({
        id: 'rpp-d1-1', name: 'RPP-D1-01 (200A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall D Row 1 Panel 1', parentId: 'pdu-d1',
        childIds: ['rack-d1-01', 'rack-d1-02', 'rack-d1-03'],
        preferredSource: 'B',
        cableLengthM: 12, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    comp({
        id: 'rpp-d1-2', name: 'RPP-D1-02 (200A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall D Row 1 Panel 2', parentId: 'pdu-d1',
        childIds: ['rack-d1-04', 'rack-d1-05', 'rack-d1-06'],
        preferredSource: 'B',
        cableLengthM: 14, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    comp({
        id: 'rpp-d2-1', name: 'RPP-D2-01 (200A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall D Row 2 Panel 1', parentId: 'pdu-d2',
        childIds: ['rack-d2-01', 'rack-d2-02', 'rack-d2-03'],
        preferredSource: 'B',
        cableLengthM: 12, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),
    comp({
        id: 'rpp-d2-2', name: 'RPP-D2-02 (200A/3P)', type: 'rpp',
        ratedCapacityKW: 120, currentLoadKW: 75,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall D Row 2 Panel 2', parentId: 'pdu-d2',
        childIds: ['rack-d2-04', 'rack-d2-05'],
        preferredSource: 'B',
        cableLengthM: 16, cableGaugeMM2: 150, cableMaterial: 'Cu',
    }),

    // ═══════════════════════════════════════════════════════════════
    // RACKS — 46 total
    // Hall A: 12 racks (GPU / AI workloads — 50-75% utilization, 1 rack at ~82%)
    // Hall B: 12 racks (enterprise compute — 50-70%)
    // Hall C: 12 racks (storage & network — 40-65%)
    // Hall D: 10 racks (mixed — 35-65%)
    // ═══════════════════════════════════════════════════════════════

    // ── Hall A: GPU / AI Zone ────────────────────────────────────
    comp({ id: 'rack-a1-01', name: 'GPU-Train-001', type: 'rack', ratedCapacityKW: 60, currentLoadKW: 35, breakerRatingA: 200, voltageV: 208, phases: 3, location: 'Hall A Row 1 Col 1', parentId: 'rpp-a1-1', powerFactor: 0.97, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-a1-02', name: 'GPU-Train-002', type: 'rack', ratedCapacityKW: 60, currentLoadKW: 35, breakerRatingA: 200, voltageV: 208, phases: 3, location: 'Hall A Row 1 Col 2', parentId: 'rpp-a1-1', powerFactor: 0.97, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-a1-03', name: 'GPU-Infer-003', type: 'rack', ratedCapacityKW: 42, currentLoadKW: 25, breakerRatingA: 150, voltageV: 208, phases: 3, location: 'Hall A Row 1 Col 3', parentId: 'rpp-a1-1', powerFactor: 0.96, phaseAllocation: [0.33, 0.33, 0.34] }),

    comp({ id: 'rack-a1-04', name: 'GPU-Train-004', type: 'rack', ratedCapacityKW: 60, currentLoadKW: 35, breakerRatingA: 200, voltageV: 208, phases: 3, location: 'Hall A Row 1 Col 4', parentId: 'rpp-a1-2', powerFactor: 0.97, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-a1-05', name: 'GPU-Infer-005', type: 'rack', ratedCapacityKW: 42, currentLoadKW: 25, breakerRatingA: 150, voltageV: 208, phases: 3, location: 'Hall A Row 1 Col 5', parentId: 'rpp-a1-2', powerFactor: 0.96, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-a1-06', name: 'GPU-Infer-006', type: 'rack', ratedCapacityKW: 42, currentLoadKW: 25, breakerRatingA: 150, voltageV: 208, phases: 3, location: 'Hall A Row 1 Col 6', parentId: 'rpp-a1-2', powerFactor: 0.96, phaseAllocation: [0.33, 0.33, 0.34] }),

    comp({ id: 'rack-a2-01', name: 'GPU-Train-007', type: 'rack', ratedCapacityKW: 60, currentLoadKW: 35, breakerRatingA: 200, voltageV: 208, phases: 3, location: 'Hall A Row 2 Col 1', parentId: 'rpp-a2-1', powerFactor: 0.97, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-a2-02', name: 'GPU-Train-008', type: 'rack', ratedCapacityKW: 60, currentLoadKW: 35, breakerRatingA: 200, voltageV: 208, phases: 3, location: 'Hall A Row 2 Col 2', parentId: 'rpp-a2-1', powerFactor: 0.97, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-a2-03', name: 'HPC-Burst-001', type: 'rack', ratedCapacityKW: 36, currentLoadKW: 20, breakerRatingA: 125, voltageV: 208, phases: 3, location: 'Hall A Row 2 Col 3', parentId: 'rpp-a2-1', powerFactor: 0.96, phaseAllocation: [0.33, 0.33, 0.34] }),

    // ← This RPP has slight phase imbalance — minor watch item
    comp({ id: 'rack-a2-04', name: 'GPU-Train-009', type: 'rack', ratedCapacityKW: 60, currentLoadKW: 35, breakerRatingA: 200, voltageV: 208, phases: 3, location: 'Hall A Row 2 Col 4', parentId: 'rpp-a2-2', powerFactor: 0.97, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-a2-05', name: 'GPU-Infer-010', type: 'rack', ratedCapacityKW: 42, currentLoadKW: 25, breakerRatingA: 150, voltageV: 208, phases: 3, location: 'Hall A Row 2 Col 5', parentId: 'rpp-a2-2', powerFactor: 0.96, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-a2-06', name: 'HPC-Burst-002', type: 'rack', ratedCapacityKW: 36, currentLoadKW: 20, breakerRatingA: 125, voltageV: 208, phases: 3, location: 'Hall A Row 2 Col 6', parentId: 'rpp-a2-2', powerFactor: 0.96, phaseAllocation: [0.33, 0.33, 0.34] }),

    // ── Hall B: Enterprise Compute ───────────────────────────────
    comp({ id: 'rack-b1-01', name: 'Compute-001', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall B Row 1 Col 1', parentId: 'rpp-b1-1', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-b1-02', name: 'Compute-002', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall B Row 1 Col 2', parentId: 'rpp-b1-1', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-b1-03', name: 'Database-001', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall B Row 1 Col 3', parentId: 'rpp-b1-1', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),

    comp({ id: 'rack-b1-04', name: 'Compute-003', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall B Row 1 Col 4', parentId: 'rpp-b1-2', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-b1-05', name: 'Compute-004', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall B Row 1 Col 5', parentId: 'rpp-b1-2', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-b1-06', name: 'Compute-005', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall B Row 1 Col 6', parentId: 'rpp-b1-2', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),

    comp({ id: 'rack-b2-01', name: 'Database-002', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall B Row 2 Col 1', parentId: 'rpp-b2-1', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-b2-02', name: 'Compute-006', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall B Row 2 Col 2', parentId: 'rpp-b2-1', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-b2-03', name: 'Compute-007', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall B Row 2 Col 3', parentId: 'rpp-b2-1', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),

    comp({ id: 'rack-b2-04', name: 'Compute-008', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall B Row 2 Col 4', parentId: 'rpp-b2-2', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-b2-05', name: 'Database-003', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall B Row 2 Col 5', parentId: 'rpp-b2-2', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-b2-06', name: 'Compute-009', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall B Row 2 Col 6', parentId: 'rpp-b2-2', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),

    // ── Hall C: Storage & Network ────────────────────────────────
    comp({ id: 'rack-c1-01', name: 'Storage-001', type: 'rack', ratedCapacityKW: 14, currentLoadKW: 8, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall C Row 1 Col 1', parentId: 'rpp-c1-1', powerFactor: 0.90, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-c1-02', name: 'Storage-002', type: 'rack', ratedCapacityKW: 14, currentLoadKW: 8, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall C Row 1 Col 2', parentId: 'rpp-c1-1', powerFactor: 0.90, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-c1-03', name: 'Network-001', type: 'rack', ratedCapacityKW: 8, currentLoadKW: 4, breakerRatingA: 40, voltageV: 208, phases: 3, location: 'Hall C Row 1 Col 3', parentId: 'rpp-c1-1', powerFactor: 0.92, phaseAllocation: [0.33, 0.33, 0.34] }),

    comp({ id: 'rack-c1-04', name: 'Storage-003', type: 'rack', ratedCapacityKW: 14, currentLoadKW: 8, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall C Row 1 Col 4', parentId: 'rpp-c1-2', powerFactor: 0.90, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-c1-05', name: 'Storage-004', type: 'rack', ratedCapacityKW: 14, currentLoadKW: 8, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall C Row 1 Col 5', parentId: 'rpp-c1-2', powerFactor: 0.90, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-c1-06', name: 'Network-002', type: 'rack', ratedCapacityKW: 8, currentLoadKW: 4, breakerRatingA: 40, voltageV: 208, phases: 3, location: 'Hall C Row 1 Col 6', parentId: 'rpp-c1-2', powerFactor: 0.92, phaseAllocation: [0.33, 0.33, 0.34] }),

    comp({ id: 'rack-c2-01', name: 'Storage-005', type: 'rack', ratedCapacityKW: 14, currentLoadKW: 8, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall C Row 2 Col 1', parentId: 'rpp-c2-1', powerFactor: 0.90, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-c2-02', name: 'Storage-006', type: 'rack', ratedCapacityKW: 14, currentLoadKW: 8, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall C Row 2 Col 2', parentId: 'rpp-c2-1', powerFactor: 0.90, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-c2-03', name: 'Network-003', type: 'rack', ratedCapacityKW: 8, currentLoadKW: 4, breakerRatingA: 40, voltageV: 208, phases: 3, location: 'Hall C Row 2 Col 3', parentId: 'rpp-c2-1', powerFactor: 0.92, phaseAllocation: [0.33, 0.33, 0.34] }),

    comp({ id: 'rack-c2-04', name: 'Storage-007', type: 'rack', ratedCapacityKW: 14, currentLoadKW: 8, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall C Row 2 Col 1', parentId: 'rpp-c2-2', powerFactor: 0.90, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-c2-05', name: 'Storage-008', type: 'rack', ratedCapacityKW: 14, currentLoadKW: 8, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall C Row 2 Col 2', parentId: 'rpp-c2-2', powerFactor: 0.90, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-c2-06', name: 'Network-004', type: 'rack', ratedCapacityKW: 8, currentLoadKW: 4,  breakerRatingA: 20, voltageV: 208, phases: 3, location: 'Hall C Row 2 Col 3', parentId: 'rpp-c2-2', powerFactor: 0.92, phaseAllocation: [0.33, 0.33, 0.34] }),

    // ── Hall D: Mixed Legacy + Compute ───────────────────────────
    comp({ id: 'rack-d1-01', name: 'Legacy-IT-001', type: 'rack', ratedCapacityKW: 10, currentLoadKW: 5, breakerRatingA: 40, voltageV: 208, phases: 3, location: 'Hall D Row 1 Col 1', parentId: 'rpp-d1-1', powerFactor: 0.88, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-d1-02', name: 'Legacy-IT-002', type: 'rack', ratedCapacityKW: 10, currentLoadKW: 5, breakerRatingA: 40, voltageV: 208, phases: 3, location: 'Hall D Row 1 Col 2', parentId: 'rpp-d1-1', powerFactor: 0.88, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-d1-03', name: 'Compute-010', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall D Row 1 Col 3', parentId: 'rpp-d1-1', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),

    comp({ id: 'rack-d1-04', name: 'Legacy-IT-003', type: 'rack', ratedCapacityKW: 10, currentLoadKW: 5, breakerRatingA: 40, voltageV: 208, phases: 3, location: 'Hall D Row 1 Col 4', parentId: 'rpp-d1-2', powerFactor: 0.88, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-d1-05', name: 'Compute-011', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall D Row 1 Col 5', parentId: 'rpp-d1-2', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-d1-06', name: 'Compute-012', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall D Row 1 Col 6', parentId: 'rpp-d1-2', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),

    comp({ id: 'rack-d2-01', name: 'Legacy-IT-004', type: 'rack', ratedCapacityKW: 10, currentLoadKW: 5, breakerRatingA: 40, voltageV: 208, phases: 3, location: 'Hall D Row 2 Col 1', parentId: 'rpp-d2-1', powerFactor: 0.88, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-d2-02', name: 'Legacy-IT-005', type: 'rack', ratedCapacityKW: 10, currentLoadKW: 5, breakerRatingA: 40, voltageV: 208, phases: 3, location: 'Hall D Row 2 Col 2', parentId: 'rpp-d2-1', powerFactor: 0.88, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-d2-03', name: 'Network-005', type: 'rack', ratedCapacityKW: 8, currentLoadKW: 4, breakerRatingA: 40, voltageV: 208, phases: 3, location: 'Hall D Row 2 Col 3', parentId: 'rpp-d2-1', powerFactor: 0.92, phaseAllocation: [0.33, 0.33, 0.34] }),

    comp({ id: 'rack-d2-04', name: 'Compute-013', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall D Row 2 Col 4', parentId: 'rpp-d2-2', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),
    comp({ id: 'rack-d2-05', name: 'Compute-014', type: 'rack', ratedCapacityKW: 18, currentLoadKW: 10, breakerRatingA: 80, voltageV: 208, phases: 3, location: 'Hall D Row 2 Col 5', parentId: 'rpp-d2-2', powerFactor: 0.95, phaseAllocation: [0.33, 0.33, 0.34] }),
];
