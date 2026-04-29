// src/app/lib/uncertaintyEngine.ts
// ═══════════════════════════════════════════════════════════════════════
// §2  Uncertainty & Sensitivity Engine
//     Monte Carlo-style analysis: best/nominal/worst case + sensitivity
// ═══════════════════════════════════════════════════════════════════════

import {
    DcComponent, ScenarioDefinition, UncertaintyResult,
    SensitivityPoint, ConfidenceBand, ApprovalStatus,
} from './types';
import { SitePolicy, DEFAULT_POLICY } from './policyConfig';
import { runScenario } from './scenarioEngine';

// ═══════════════════════════════════════════════════════════════════════
// Configuration
// ═══════════════════════════════════════════════════════════════════════

interface UncertaintyConfig {
    /** Load variation range (±%) for best/worst case */
    loadVariationPct: number;
    /** Power factor variation range (±) */
    pfVariation: number;
    /** Phase imbalance drift range (±fraction) */
    phaseImbalanceDrift: number;
    /** Sensitivity curve step count */
    sensitivitySteps: number;
}

const DEFAULT_CONFIG: UncertaintyConfig = {
    loadVariationPct: 15,
    pfVariation: 0.05,
    phaseImbalanceDrift: 0.08,
    sensitivitySteps: 9,
};

// ═══════════════════════════════════════════════════════════════════════
// Main API
// ═══════════════════════════════════════════════════════════════════════

/**
 * Run uncertainty analysis on a scenario.
 *
 * Returns best/nominal/worst case results plus a sensitivity curve
 * showing how the system responds to load variation from -20% to +20%.
 */
export function runUncertaintyAnalysis(
    baseComponents: DcComponent[],
    scenario: ScenarioDefinition,
    policy: SitePolicy = DEFAULT_POLICY,
    config: UncertaintyConfig = DEFAULT_CONFIG,
): UncertaintyResult {
    // ── Nominal ───────────────────────────────────────────────────
    const nominal = runScenario(baseComponents, scenario, policy);

    // ── Best Case (less load, higher PF) ─────────────────────────
    const bestComponents = applyVariation(baseComponents, {
        loadMultiplier: 1 - config.loadVariationPct / 100,
        pfAdjust: +config.pfVariation,
        phaseRebalance: true,
    });
    const best = runScenario(bestComponents, scenario, policy);

    // ── Worst Case (more load, lower PF, worse imbalance) ────────
    const worstComponents = applyVariation(baseComponents, {
        loadMultiplier: 1 + config.loadVariationPct / 100,
        pfAdjust: -config.pfVariation,
        phaseRebalance: false,
        phaseImbalanceDrift: config.phaseImbalanceDrift,
    });
    const worst = runScenario(worstComponents, scenario, policy);

    // ── Sensitivity Curve ────────────────────────────────────────
    const sensitivityCurve = buildSensitivityCurve(
        baseComponents, scenario, policy, config,
    );

    // ── Confidence Bands ─────────────────────────────────────────
    const confidenceBands: ConfidenceBand[] = [
        {
            metric: 'Peak Utilization',
            best: best.peakUtilization,
            nominal: nominal.peakUtilization,
            worst: worst.peakUtilization,
            unit: '%',
        },
        {
            metric: 'Total IT Load',
            best: best.totalLoadKW,
            nominal: nominal.totalLoadKW,
            worst: worst.totalLoadKW,
            unit: 'kW',
        },
        {
            metric: 'Critical Bottlenecks',
            best: best.criticalCount,
            nominal: nominal.criticalCount,
            worst: worst.criticalCount,
            unit: '',
        },
        {
            metric: 'Warning Count',
            best: best.warningCount,
            nominal: nominal.warningCount,
            worst: worst.warningCount,
            unit: '',
        },
        {
            metric: 'Phase Imbalance Issues',
            best: best.imbalanceCount,
            nominal: nominal.imbalanceCount,
            worst: worst.imbalanceCount,
            unit: '',
        },
    ];

    // ── Summary ──────────────────────────────────────────────────
    const statusChange = best.approvalStatus !== worst.approvalStatus;
    const summary = statusChange
        ? `Under ±${config.loadVariationPct}% load uncertainty, system status ranges from "${best.approvalStatus}" (best) to "${worst.approvalStatus}" (worst). ` +
          `Peak utilization spans ${best.peakUtilization.toFixed(1)}% – ${worst.peakUtilization.toFixed(1)}%. ` +
          `Critical bottlenecks: ${best.criticalCount} (best) to ${worst.criticalCount} (worst).`
        : `System remains "${nominal.approvalStatus}" across ±${config.loadVariationPct}% load variation. ` +
          `Peak utilization: ${best.peakUtilization.toFixed(1)}% – ${worst.peakUtilization.toFixed(1)}%.`;

    return {
        best,
        nominal,
        worst,
        sensitivityCurve,
        confidenceBands,
        summary,
    };
}

// ═══════════════════════════════════════════════════════════════════════
// Variation Helpers
// ═══════════════════════════════════════════════════════════════════════

interface VariationParams {
    loadMultiplier: number;
    pfAdjust?: number;
    phaseRebalance?: boolean;
    phaseImbalanceDrift?: number;
}

function applyVariation(
    components: DcComponent[],
    params: VariationParams,
): DcComponent[] {
    return components.map(c => {
        const copy = { ...c };

        // Scale loads on all components
        copy.currentLoadKW = parseFloat(
            (c.currentLoadKW * params.loadMultiplier).toFixed(1),
        );
        copy.utilizationPct = copy.ratedCapacityKW > 0
            ? parseFloat(((copy.currentLoadKW / copy.ratedCapacityKW) * 100).toFixed(1))
            : 0;

        // Adjust power factor
        if (params.pfAdjust !== undefined && c.powerFactor !== undefined) {
            copy.powerFactor = Math.max(0.80, Math.min(1.0,
                c.powerFactor + params.pfAdjust,
            ));
        }

        // Phase allocation drift
        if (params.phaseRebalance && copy.phaseAllocation) {
            // Best case: more balanced
            copy.phaseAllocation = [1 / 3, 1 / 3, 1 / 3];
        } else if (params.phaseImbalanceDrift && copy.phaseAllocation) {
            // Worst case: drift towards imbalance
            const drift = params.phaseImbalanceDrift;
            const [a, b, cc] = copy.phaseAllocation;
            copy.phaseAllocation = [
                Math.max(0.1, a + drift),
                Math.max(0.1, b),
                Math.max(0.1, cc - drift),
            ] as [number, number, number];
            // Normalize to sum=1
            const sum = copy.phaseAllocation[0] + copy.phaseAllocation[1] + copy.phaseAllocation[2];
            copy.phaseAllocation = copy.phaseAllocation.map(v => v / sum) as [number, number, number];
        }

        return copy;
    });
}

// ═══════════════════════════════════════════════════════════════════════
// Sensitivity Curve Builder
// ═══════════════════════════════════════════════════════════════════════

function buildSensitivityCurve(
    baseComponents: DcComponent[],
    scenario: ScenarioDefinition,
    policy: SitePolicy,
    config: UncertaintyConfig,
): SensitivityPoint[] {
    const points: SensitivityPoint[] = [];
    const range = config.loadVariationPct;
    const steps = config.sensitivitySteps;
    const stepSize = (range * 2) / (steps - 1);

    for (let i = 0; i < steps; i++) {
        const variation = -range + i * stepSize;
        const multiplier = 1 + variation / 100;

        const varied = applyVariation(baseComponents, { loadMultiplier: multiplier });
        const result = runScenario(varied, scenario, policy);

        points.push({
            loadVariationPct: parseFloat(variation.toFixed(1)),
            peakUtilization: result.peakUtilization,
            bottleneckCount: result.bottlenecks.length,
            criticalCount: result.criticalCount,
            approvalStatus: result.approvalStatus,
        });
    }

    return points;
}
