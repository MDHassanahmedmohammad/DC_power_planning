// src/app/lib/scenarioEngine.ts
// ═══════════════════════════════════════════════════════════════════════
// §10  Scenario Engine — 6 scenario types
// ═══════════════════════════════════════════════════════════════════════

import { DcComponent, ScenarioDefinition, ScenarioParams, ScenarioResult, ApprovalStatus } from './types';
import { SitePolicy, DEFAULT_POLICY } from './policyConfig';
import { propagatePhaseCurrents, evaluateConstraints } from './electricalEngine';
import { generateMitigations } from './mitigationEngine';

const SQRT3 = 1.732;

// ═══════════════════════════════════════════════════════════════════════
// Built-in scenario definitions
// ═══════════════════════════════════════════════════════════════════════

export const BUILT_IN_SCENARIOS: ScenarioDefinition[] = [
    {
        id: 'baseline', type: 'baseline', label: 'Baseline',
        description: 'Current operating state — normal conditions',
        params: {},
    },
    {
        id: 'expansion_a', type: 'expansion', label: 'Expansion A',
        description: '+6 AI racks, +20% load growth',
        params: { addRacks: 6, addRackKW: 50, increaseLoadPct: 20 },
    },
    {
        id: 'expansion_b', type: 'expansion', label: 'Expansion B',
        description: '+12 AI racks, +40% load growth, breaker upgrade',
        params: { addRacks: 12, addRackKW: 80, increaseLoadPct: 40, breakerUpgradeA: 600, redundancy: '2N' },
    },
    {
        id: 'a_side_failure', type: 'a_side_failure', label: 'A-Side Failure',
        description: 'Complete loss of A-side power path — STS transfers to B',
        params: { failedSide: 'A' },
    },
    {
        id: 'b_side_failure', type: 'b_side_failure', label: 'B-Side Failure',
        description: 'Complete loss of B-side power path — STS transfers to A',
        params: { failedSide: 'B' },
    },
    {
        id: 'degraded_ups', type: 'degraded_ups', label: 'Degraded UPS',
        description: 'One UPS module offline for maintenance',
        params: { upsModulesDown: 1 },
    },
    {
        id: 'peak_load', type: 'sensitivity', label: 'Peak Load Stress',
        description: '+25% load surge with degraded PF (0.88)',
        params: { loadGrowthPct: 25, degradedPF: 0.88 },
    },
    {
        id: 'worst_imbalance', type: 'sensitivity', label: 'Worst Imbalance',
        description: 'Maximum phase imbalance + 15% load growth',
        params: { loadGrowthPct: 15 },
    },
    {
        id: 'pdu_outage', type: 'expansion', label: 'PDU Partial Outage',
        description: 'Simulated PDU maintenance — redistributed load',
        params: { increaseLoadPct: 30 },
    },
];

// ═══════════════════════════════════════════════════════════════════════
// Core Scenario Execution
// ═══════════════════════════════════════════════════════════════════════

export function runScenario(
    baseComponents: DcComponent[],
    scenario: ScenarioDefinition,
    policy: SitePolicy = DEFAULT_POLICY,
): ScenarioResult {
    let modified: DcComponent[];

    switch (scenario.type) {
        case 'baseline':
            modified = baseComponents.map(c => ({ ...c }));
            break;
        case 'expansion':
            modified = applyExpansion(baseComponents, scenario.params);
            break;
        case 'a_side_failure':
            modified = applyPathFailure(baseComponents, 'A');
            break;
        case 'b_side_failure':
            modified = applyPathFailure(baseComponents, 'B');
            break;
        case 'degraded_ups':
            modified = applyDegradedUPS(baseComponents, scenario.params);
            break;
        case 'sensitivity':
            modified = applySensitivity(baseComponents, scenario.params);
            break;
        default:
            modified = baseComponents.map(c => ({ ...c }));
    }

    // Recalculate utilization
    modified = modified.map(c => ({
        ...c,
        utilizationPct: c.ratedCapacityKW > 0
            ? parseFloat(((c.currentLoadKW / c.ratedCapacityKW) * 100).toFixed(1))
            : 0,
    }));

    // Propagate phase currents
    modified = propagatePhaseCurrents(modified);

    // Evaluate constraints → bottlenecks
    const bottlenecks = evaluateConstraints(modified, scenario.id, policy);
    const mitigations = generateMitigations(bottlenecks, modified);

    // Determine approval status
    const criticals = bottlenecks.filter(b => b.severity === 'critical');
    const warnings = bottlenecks.filter(b => b.severity === 'warning');
    const approvalStatus = determineApprovalStatus(criticals.length, warnings.length, policy);

    // Summary stats
    const racks = modified.filter(c => c.type === 'rack');
    const totalLoadKW = racks.reduce((s, c) => s + c.currentLoadKW, 0);
    const peakUtil = Math.max(...modified.map(c => c.utilizationPct), 0);
    const vDropViolations = modified.filter(c => c.type === 'rack').length; // placeholder
    const imbalanceCount = modified.filter(c => (c.phaseImbalancePct ?? 0) >= policy.imbalanceWarningPct).length;

    return {
        scenarioId: scenario.id,
        scenarioLabel: scenario.label,
        components: modified,
        bottlenecks,
        mitigations,
        approvalStatus,
        totalLoadKW,
        peakUtilization: peakUtil,
        criticalCount: criticals.length,
        warningCount: warnings.length,
        vDropViolations,
        imbalanceCount,
    };
}

// ═══════════════════════════════════════════════════════════════════════
// §10.1  Scenario Implementations
// ═══════════════════════════════════════════════════════════════════════

/** Expansion: add racks + increase load on existing racks */
function applyExpansion(base: DcComponent[], params: ScenarioParams): DcComponent[] {
    const pct = (params.increaseLoadPct ?? 0) / 100;
    const modified = base.map(c => {
        const copy = { ...c };
        if (c.type === 'rack') {
            copy.currentLoadKW = parseFloat((c.currentLoadKW * (1 + pct)).toFixed(1));
        }
        if (params.breakerUpgradeA && (c.type === 'rpp' || c.type === 'pdu')) {
            copy.breakerRatingA = Math.max(c.breakerRatingA, params.breakerUpgradeA);
        }
        return copy;
    });

    // Rollup parent loads
    return rollupFromRacks(modified);
}

/** A/B side failure: transfer loads between paths via STS */
function applyPathFailure(base: DcComponent[], failedSide: 'A' | 'B'): DcComponent[] {
    const idMap = new Map(base.map(c => [c.id, { ...c }]));
    const survivingSide = failedSide === 'A' ? 'B' : 'A';

    // Find all racks with preferred source = failed side
    const affectedRacks: DcComponent[] = [];
    for (const [, c] of idMap) {
        if (c.type === 'rack') {
            const preferred = c.preferredSource ?? (c.id.includes('-A') ? 'A' : c.id.includes('-B') ? 'B' : 'A');
            if (preferred === failedSide) {
                affectedRacks.push(c);
            }
        }
    }

    // Find surviving-side RPPs/PDUs to distribute load to
    const survivingParents = [...idMap.values()].filter(
        c => (c.type === 'rpp' || c.type === 'pdu') && idSideIndicator(c.id) === survivingSide
    );

    if (survivingParents.length > 0) {
        // Distribute affected rack loads evenly across surviving parents
        const loadPerParent = affectedRacks.reduce((s, r) => s + r.currentLoadKW, 0) / survivingParents.length;
        for (const parent of survivingParents) {
            const p = idMap.get(parent.id)!;
            p.currentLoadKW = parseFloat((p.currentLoadKW + loadPerParent).toFixed(1));
        }
    }

    // Mark failed-side components as zero-load (offline)
    for (const [, c] of idMap) {
        if (c.type !== 'rack' && c.type !== 'utility') {
            const side = idSideIndicator(c.id);
            if (side === failedSide) {
                c.currentLoadKW = 0;
            }
        }
    }

    return rollupFromRacks([...idMap.values()]);
}

/** Degraded UPS: reduce module count → reduce available capacity */
function applyDegradedUPS(base: DcComponent[], params: ScenarioParams): DcComponent[] {
    const modified = base.map(c => {
        const copy = { ...c };
        if (c.type === 'ups') {
            // If specific UPS targeted, only degrade that one
            if (params.degradedUpsId && c.id !== params.degradedUpsId) return copy;

            const modules = c.moduleCount ?? 2;
            const downCount = params.upsModulesDown ?? 1;
            const remainingModules = Math.max(modules - downCount, 1);
            const perModule = c.moduleRatingKW ?? (c.ratedCapacityKW / modules);
            copy.ratedCapacityKW = parseFloat((remainingModules * perModule).toFixed(1));
            copy.moduleCount = remainingModules;
        }
        return copy;
    });

    return rollupFromRacks(modified);
}

/** Sensitivity: degrade PF and/or increase load */
function applySensitivity(base: DcComponent[], params: ScenarioParams): DcComponent[] {
    const loadGrowth = (params.loadGrowthPct ?? 0) / 100;
    const degradedPF = params.degradedPF ?? undefined;

    return base.map(c => {
        const copy = { ...c };
        if (c.type === 'rack') {
            copy.currentLoadKW = parseFloat((c.currentLoadKW * (1 + loadGrowth)).toFixed(1));
        }
        if (degradedPF !== undefined) {
            copy.powerFactor = degradedPF;
        }
        return copy;
    });
}

// ═══════════════════════════════════════════════════════════════════════
// Approval Status Determination (§13.1)
// ═══════════════════════════════════════════════════════════════════════

function determineApprovalStatus(
    criticalCount: number,
    warningCount: number,
    policy: SitePolicy,
): ApprovalStatus {
    if (criticalCount > policy.maxCriticalForConditional) return 'not_approved';
    if (criticalCount > 0) return 'field_validation';
    if (warningCount > policy.maxWarningsForSafe) return 'conditional';
    if (warningCount > 0) return 'conditional';
    return 'safe';
}

// ═══════════════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════════════

function idSideIndicator(id: string): 'A' | 'B' | null {
    // Convention: IDs contain -A or -B to indicate power path
    const upper = id.toUpperCase();
    if (upper.includes('-A')) return 'A';
    if (upper.includes('-B')) return 'B';
    return null;
}

function rollupFromRacks(components: DcComponent[]): DcComponent[] {
    const map = new Map(components.map(c => [c.id, { ...c }]));

    // Clear non-rack loads then re-aggregate
    for (const [, c] of map) {
        if (c.type !== 'rack' && c.type !== 'utility') {
            c.currentLoadKW = 0;
        }
    }

    // Bottom-up aggregation: racks → RPP → PDU → UPS → transformer → utility
    const typePriority: Record<string, number> = { rack: 0, rpp: 1, pdu: 2, ups: 3, transformer: 4, utility: 5 };
    const sorted = [...map.values()].sort((a, b) => (typePriority[a.type] ?? 0) - (typePriority[b.type] ?? 0));

    for (const c of sorted) {
        if (c.parentId && map.has(c.parentId)) {
            const parent = map.get(c.parentId)!;
            parent.currentLoadKW = parseFloat((parent.currentLoadKW + c.currentLoadKW).toFixed(1));
        }
    }

    // Recalculate utilization
    for (const [, c] of map) {
        c.utilizationPct = c.ratedCapacityKW > 0
            ? parseFloat(((c.currentLoadKW / c.ratedCapacityKW) * 100).toFixed(1))
            : 0;
    }

    return [...map.values()];
}
