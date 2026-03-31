// src/app/lib/policyConfig.ts
// Configurable site policy — every threshold is here, not hardcoded in components

export interface SitePolicy {
    // ── Breaker & Thermal ──────────────────────────────────────
    /** NEC continuous rating factor (typically 0.8 for continuous loads) */
    breakerContinuousFactor: number;
    /** Utilization % where warning state begins */
    warningThresholdPct: number;
    /** Utilization % where critical state begins */
    criticalThresholdPct: number;

    // ── Voltage Drop ───────────────────────────────────────────
    /** Maximum allowable voltage drop % (NEC: 5% total = 3% feeder + 2% branch) */
    vDropAllowablePct: number;
    /** Feeder-only voltage drop limit */
    vDropFeederPct: number;
    /** Branch-only voltage drop limit */
    vDropBranchPct: number;

    // ── Phase Imbalance ────────────────────────────────────────
    /** Phase imbalance % where warning triggers */
    imbalanceWarningPct: number;
    /** Phase imbalance % where critical triggers */
    imbalanceCriticalPct: number;

    // ── Redundancy ─────────────────────────────────────────────
    /** Minimum redundancy margin required (%) */
    redundancyMarginPct: number;
    /** Planning reserve to hold for future growth (%) */
    planningReservePct: number;

    // ── UPS ────────────────────────────────────────────────────
    /** Maximum UPS utilization in normal mode */
    upsMaxUtilNormalPct: number;
    /** Maximum UPS utilization in degraded mode (N-1) */
    upsMaxUtilDegradedPct: number;

    // ── Approval thresholds ────────────────────────────────────
    /** Max critical bottlenecks for "conditional" approval */
    maxCriticalForConditional: number;
    /** Max warnings for "safe" status */
    maxWarningsForSafe: number;
}

export const DEFAULT_POLICY: SitePolicy = {
    breakerContinuousFactor: 0.80,
    warningThresholdPct: 70,
    criticalThresholdPct: 90,

    vDropAllowablePct: 5.0,
    vDropFeederPct: 3.0,
    vDropBranchPct: 2.0,

    imbalanceWarningPct: 10,
    imbalanceCriticalPct: 20,

    redundancyMarginPct: 20,
    planningReservePct: 10,

    upsMaxUtilNormalPct: 80,
    upsMaxUtilDegradedPct: 95,

    maxCriticalForConditional: 3,
    maxWarningsForSafe: 5,
};
