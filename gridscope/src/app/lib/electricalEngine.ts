// src/app/lib/electricalEngine.ts
// ═══════════════════════════════════════════════════════════════════════
// §9  Electrical Calculation Engine
//     Per-phase currents, distribution aggregation, constraint checks
// ═══════════════════════════════════════════════════════════════════════

import { DcComponent, PhaseCurrents, Bottleneck, BottleneckType, DataConfidence } from './types';
import { SitePolicy, DEFAULT_POLICY } from './policyConfig';

const SQRT3 = 1.732;

// ═══════════════════════════════════════════════════════════════════════
// §9.1  Load Modeling — Per-Phase Current Calculation
// ═══════════════════════════════════════════════════════════════════════

/**
 * Calculate apparent power and per-phase currents for a single component.
 *
 * Formula:
 *   S = P / PF
 *   I_total = S × 1000 / (√3 × V_LL)     [three-phase]
 *   I_total = S × 1000 / V               [single-phase]
 *
 * Phase allocation: distribute I_total across A, B, C by fractions.
 *   Default balanced: [0.333, 0.333, 0.333]
 */
export function calculatePhaseCurrents(comp: DcComponent): PhaseCurrents {
    const pf = comp.powerFactor ?? 0.95;
    const apparentKVA = comp.currentLoadKW / pf;
    const voltage = comp.voltageV || 208;

    const totalCurrent = comp.phases === 3
        ? (apparentKVA * 1000) / (SQRT3 * voltage)
        : (apparentKVA * 1000) / voltage;

    const alloc = comp.phaseAllocation ?? [1 / 3, 1 / 3, 1 / 3];

    return {
        a: parseFloat((totalCurrent * alloc[0] * 3).toFixed(2)), // × 3 because fraction is of total, current per phase
        b: parseFloat((totalCurrent * alloc[1] * 3).toFixed(2)),
        c: parseFloat((totalCurrent * alloc[2] * 3).toFixed(2)),
    };
}

// ═══════════════════════════════════════════════════════════════════════
// §9.4  Phase Imbalance
// ═══════════════════════════════════════════════════════════════════════

/**
 * Phase imbalance percentage:
 *   % = max(|I_A - I_avg|, |I_B - I_avg|, |I_C - I_avg|) / I_avg × 100
 */
export function calculatePhaseImbalance(currents: PhaseCurrents): number {
    const avg = (currents.a + currents.b + currents.c) / 3;
    if (avg === 0) return 0;
    const maxDev = Math.max(
        Math.abs(currents.a - avg),
        Math.abs(currents.b - avg),
        Math.abs(currents.c - avg),
    );
    return parseFloat(((maxDev / avg) * 100).toFixed(1));
}

/**
 * Hot (highest-loaded) phase current.
 */
export function getHotPhaseCurrent(currents: PhaseCurrents): { phase: string; current: number } {
    if (currents.a >= currents.b && currents.a >= currents.c) return { phase: 'A', current: currents.a };
    if (currents.b >= currents.a && currents.b >= currents.c) return { phase: 'B', current: currents.b };
    return { phase: 'C', current: currents.c };
}

// ═══════════════════════════════════════════════════════════════════════
// §9.2  Distribution Aggregation — Bottom-Up Phase Current Propagation
// ═══════════════════════════════════════════════════════════════════════

/**
 * Propagate phase currents and kW from leaves (racks) up through
 * RPP → PDU → UPS → Transformer → Utility.
 *
 * Returns a new array with phaseCurrents and phaseImbalancePct populated.
 */
export function propagatePhaseCurrents(components: DcComponent[]): DcComponent[] {
    const map = new Map<string, DcComponent>();
    for (const c of components) {
        map.set(c.id, { ...c, phaseCurrents: { a: 0, b: 0, c: 0 }, phaseImbalancePct: 0 });
    }

    // 1. Calculate phase currents for leaf nodes (racks)
    const leaves = [...map.values()].filter(c => !c.childIds || c.childIds.length === 0);
    for (const leaf of leaves) {
        const curr = calculatePhaseCurrents(leaf);
        leaf.phaseCurrents = curr;
        leaf.phaseImbalancePct = calculatePhaseImbalance(curr);
    }

    // 2. Sort by depth (leaves first) — simple: iterate upward from each leaf
    const processed = new Set<string>();

    function processNode(id: string) {
        const node = map.get(id);
        if (!node || processed.has(id)) return;

        // Process all children first
        if (node.childIds) {
            for (const cid of node.childIds) {
                if (!processed.has(cid)) processNode(cid);
            }
        }

        // Aggregate children's phase currents with voltage transformation
        if (node.childIds && node.childIds.length > 0) {
            let sumA = 0, sumB = 0, sumC = 0;
            const parentV = node.voltageV || 208;
            for (const cid of node.childIds) {
                const child = map.get(cid);
                if (child?.phaseCurrents) {
                    // Scale current by voltage ratio when crossing voltage boundaries
                    // I_parent = I_child × (V_child / V_parent) — conservation of power
                    const childV = child.voltageV || 208;
                    const ratio = childV !== parentV ? childV / parentV : 1.0;
                    sumA += child.phaseCurrents.a * ratio;
                    sumB += child.phaseCurrents.b * ratio;
                    sumC += child.phaseCurrents.c * ratio;
                }
            }
            node.phaseCurrents = {
                a: parseFloat(sumA.toFixed(2)),
                b: parseFloat(sumB.toFixed(2)),
                c: parseFloat(sumC.toFixed(2)),
            };
        }

        // Calculate imbalance
        if (node.phaseCurrents) {
            node.phaseImbalancePct = calculatePhaseImbalance(node.phaseCurrents);
            node.phaseImbalance = node.phaseImbalancePct >= 10; // backward compat
        }

        processed.add(id);
    }

    // Process from roots down (will recurse into children first)
    const roots = [...map.values()].filter(c => !c.parentId);
    for (const root of roots) processNode(root.id);

    return [...map.values()];
}

// ═══════════════════════════════════════════════════════════════════════
// §9.3  Constraint Evaluation
// ═══════════════════════════════════════════════════════════════════════

/**
 * Run all constraint checks and return a list of bottlenecks.
 */
export function evaluateConstraints(
    components: DcComponent[],
    scenarioId: string = 'baseline',
    policy: SitePolicy = DEFAULT_POLICY,
): Bottleneck[] {
    const bottlenecks: Bottleneck[] = [];
    let rank = 1;

    for (const c of components) {
        // Skip components without meaningful load
        if (c.currentLoadKW <= 0) continue;

        // ── Breaker constraint (§9.3) ─────────────────────────────
        const effectiveRatingA = c.breakerRatingA * policy.breakerContinuousFactor;
        const hotPhase = c.phaseCurrents ? getHotPhaseCurrent(c.phaseCurrents) : null;
        const hotCurrent = hotPhase?.current ?? 0;

        if (hotCurrent > 0 && hotCurrent > effectiveRatingA) {
            bottlenecks.push({
                rank: rank++,
                componentId: c.id,
                componentName: c.name,
                componentType: c.type,
                bottleneckType: 'breaker_overload',
                scenarioId,
                actual: hotCurrent,
                allowable: effectiveRatingA,
                utilizationPct: parseFloat(((hotCurrent / effectiveRatingA) * 100).toFixed(1)),
                phase: hotPhase?.phase,
                severity: hotCurrent > effectiveRatingA * 1.15 ? 'critical' : 'warning',
                confidence: c.powerFactor !== undefined ? 'high' : 'medium',
                description: `Hot-phase ${hotPhase?.phase} current ${hotCurrent.toFixed(1)}A exceeds effective breaker rating (${effectiveRatingA.toFixed(0)}A = ${c.breakerRatingA}A × ${policy.breakerContinuousFactor})`,
            });
        }

        // ── Utilization constraint ─────────────────────────────────
        if (c.utilizationPct >= policy.criticalThresholdPct) {
            bottlenecks.push({
                rank: rank++,
                componentId: c.id,
                componentName: c.name,
                componentType: c.type,
                bottleneckType: c.type === 'ups' ? 'ups_redundancy' : 'thermal_limit',
                scenarioId,
                actual: c.currentLoadKW,
                allowable: c.ratedCapacityKW,
                utilizationPct: c.utilizationPct,
                severity: c.utilizationPct >= 100 ? 'critical' : 'warning',
                confidence: 'high',
                description: `${c.name} at ${c.utilizationPct.toFixed(1)}% utilization (${c.currentLoadKW.toFixed(0)} kW / ${c.ratedCapacityKW.toFixed(0)} kW)`,
            });
        } else if (c.utilizationPct >= policy.warningThresholdPct) {
            bottlenecks.push({
                rank: rank++,
                componentId: c.id,
                componentName: c.name,
                componentType: c.type,
                bottleneckType: 'low_margin',
                scenarioId,
                actual: c.currentLoadKW,
                allowable: c.ratedCapacityKW,
                utilizationPct: c.utilizationPct,
                severity: 'warning',
                confidence: 'high',
                description: `${c.name} at ${c.utilizationPct.toFixed(1)}% — low headroom margin`,
            });
        }

        // ── Phase imbalance constraint (§9.4) ──────────────────────
        if (c.phaseImbalancePct !== undefined && c.phaseImbalancePct > 0) {
            if (c.phaseImbalancePct >= policy.imbalanceCriticalPct) {
                bottlenecks.push({
                    rank: rank++,
                    componentId: c.id,
                    componentName: c.name,
                    componentType: c.type,
                    bottleneckType: 'phase_imbalance',
                    scenarioId,
                    actual: c.phaseImbalancePct,
                    allowable: policy.imbalanceCriticalPct,
                    utilizationPct: c.phaseImbalancePct,
                    severity: 'critical',
                    confidence: c.phaseAllocation ? 'high' : 'medium',
                    description: `Phase imbalance ${c.phaseImbalancePct.toFixed(1)}% exceeds critical threshold (${policy.imbalanceCriticalPct}%)`,
                });
            } else if (c.phaseImbalancePct >= policy.imbalanceWarningPct) {
                bottlenecks.push({
                    rank: rank++,
                    componentId: c.id,
                    componentName: c.name,
                    componentType: c.type,
                    bottleneckType: 'phase_imbalance',
                    scenarioId,
                    actual: c.phaseImbalancePct,
                    allowable: policy.imbalanceWarningPct,
                    utilizationPct: c.phaseImbalancePct,
                    severity: 'warning',
                    confidence: c.phaseAllocation ? 'high' : 'low',
                    description: `Phase imbalance ${c.phaseImbalancePct.toFixed(1)}% exceeds warning threshold (${policy.imbalanceWarningPct}%)`,
                });
            }
        }

        // ── Feeder ampacity (§9.3) ────────────────────────────────
        if (c.cableGaugeMM2 && c.phaseCurrents) {
            const ampacity = getCableAmpacity(c.cableGaugeMM2, c.cableMaterial);
            if (hotCurrent > ampacity) {
                bottlenecks.push({
                    rank: rank++,
                    componentId: c.id,
                    componentName: c.name,
                    componentType: c.type,
                    bottleneckType: 'feeder_ampacity',
                    scenarioId,
                    actual: hotCurrent,
                    allowable: ampacity,
                    utilizationPct: parseFloat(((hotCurrent / ampacity) * 100).toFixed(1)),
                    severity: 'critical',
                    confidence: c.cableGaugeMM2 ? 'high' : 'low',
                    description: `Feeder current ${hotCurrent.toFixed(1)}A exceeds cable ampacity (${ampacity}A for ${c.cableGaugeMM2}mm² ${c.cableMaterial ?? 'Cu'})`,
                });
            }
        }
    }

    // Sort by severity (critical first), then by utilization (descending)
    bottlenecks.sort((a, b) => {
        if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
        return b.utilizationPct - a.utilizationPct;
    });

    // Re-rank after sorting
    bottlenecks.forEach((b, i) => { b.rank = i + 1; });

    return bottlenecks;
}

// ═══════════════════════════════════════════════════════════════════════
// §9.5  Improved Voltage Drop (R·cosφ + X·sinφ)
// ═══════════════════════════════════════════════════════════════════════

/**
 * ΔV = √3 · I · L · (R·cosφ + X·sinφ)
 * where R = ρ / A (Ω/m), X from cable data
 */
export function calculateVoltageDropImproved(
    currentA: number,
    lengthM: number,
    gaugeMM2: number,
    voltageV: number,
    pf: number = 0.95,
    material: 'Cu' | 'Al' = 'Cu',
    reactanceOhmPerKm: number = 0.08,
): { dropV: number; dropPct: number } {
    const rho = material === 'Al' ? 0.036 : 0.0225; // Ω·mm²/m at 75°C
    const R = rho / gaugeMM2; // Ω/m
    const X = reactanceOhmPerKm / 1000; // Ω/m
    const cosP = pf;
    const sinP = Math.sqrt(1 - pf * pf);

    const dropV = SQRT3 * currentA * lengthM * (R * cosP + X * sinP);
    const dropPct = (dropV / voltageV) * 100;

    return {
        dropV: parseFloat(dropV.toFixed(3)),
        dropPct: parseFloat(dropPct.toFixed(3)),
    };
}

// ═══════════════════════════════════════════════════════════════════════
// Cable Ampacity Table (NEC 310.16 equivalents, 75°C Cu)
// ═══════════════════════════════════════════════════════════════════════

function getCableAmpacity(gaugeMM2: number, material?: 'Cu' | 'Al'): number {
    const factor = material === 'Al' ? 0.78 : 1.0;
    // Approximate NEC 310.16 for copper at 75°C
    // Added parallel run approximations for huge DC components
    if (gaugeMM2 >= 1000) return Math.round(2400 * factor);
    if (gaugeMM2 >= 500) return Math.round(1200 * factor);
    if (gaugeMM2 >= 300) return Math.round(750 * factor);
    if (gaugeMM2 >= 240) return Math.round(630 * factor);
    if (gaugeMM2 >= 150) return Math.round(475 * factor);
    if (gaugeMM2 >= 95) return Math.round(360 * factor);
    if (gaugeMM2 >= 70) return Math.round(310 * factor);
    if (gaugeMM2 >= 50) return Math.round(260 * factor);
    if (gaugeMM2 >= 35) return Math.round(215 * factor);
    if (gaugeMM2 >= 25) return Math.round(175 * factor);
    if (gaugeMM2 >= 16) return Math.round(135 * factor);
    if (gaugeMM2 >= 10) return Math.round(100 * factor);
    if (gaugeMM2 >= 6) return Math.round(75 * factor);
    return Math.round(55 * factor);
}
