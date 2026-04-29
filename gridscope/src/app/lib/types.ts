// src/app/lib/types.ts
// ═══════════════════════════════════════════════════════════════════════
// VoltSight V2 — Complete engineering type system
// ═══════════════════════════════════════════════════════════════════════

export type ComponentType = "utility" | "transformer" | "ups" | "pdu" | "rpp" | "rack";

// ── Core Component ─────────────────────────────────────────────────────
export interface DcComponent {
    id: string;
    name: string;
    type: ComponentType;

    ratedCapacityKW: number;
    currentLoadKW: number;
    utilizationPct: number;

    breakerRatingA: number;
    voltageV: number;
    phases: 1 | 3;

    location: string;

    parentId?: string;
    childIds?: string[];

    x?: number;
    y?: number;

    thermalMarginPct?: number;

    // ── Per-Phase Currents (§9.1) ─────────────────────────────
    /** Phase currents in amps — computed by electricalEngine */
    phaseCurrents?: PhaseCurrents;
    /** Phase imbalance as % — computed by electricalEngine */
    phaseImbalancePct?: number;
    /** Power factor (0.0–1.0, default 0.95) */
    powerFactor?: number;
    /** Per-phase load allocation fractions [A, B, C] — must sum to 1 for 3-phase */
    phaseAllocation?: [number, number, number];

    // ── Redundancy & Source Path (§10) ────────────────────────
    /** Preferred power source for STS transfer */
    preferredSource?: 'A' | 'B';
    /** Whether this component has STS (Static Transfer Switch) */
    stsEnabled?: boolean;
    /** Redundancy mode of this component */
    redundancyMode?: 'N' | 'N+1' | '2N' | 'N+2';
    /** Number of modules (UPS, transformer banks) */
    moduleCount?: number;
    /** Per-module rated kW */
    moduleRatingKW?: number;

    // ── Equipment Specs ───────────────────────────────────────
    /** Equipment efficiency as fraction: 0.985 = 98.5% */
    efficiency?: number;
    /** Cable length from parent in meters */
    cableLengthM?: number;
    /** Cable cross-section in mm² */
    cableGaugeMM2?: number;
    /** Cable material */
    cableMaterial?: 'Cu' | 'Al';
    /** Cable reactance in Ω/km (for improved V-drop) */
    cableReactanceOhmPerKm?: number;
    /** Cooling capacity allocated kW */
    coolingCapacityKW?: number;
    /** PUE — only on utility/facility level */
    pue?: number;
    /** Year installed */
    installYear?: number;
    /** Manufacturer / model tag */
    model?: string;

    // ── Boolean flags (legacy compat) ─────────────────────────
    phaseImbalance?: boolean;
}

export interface PhaseCurrents {
    a: number;
    b: number;
    c: number;
}

// ── Risk & Approval (§13.1) ────────────────────────────────────────────
export type RiskLevel = "Low" | "Medium" | "High" | "Critical";

export type ApprovalStatus =
    | 'safe'
    | 'conditional'
    | 'field_validation'
    | 'not_approved';

export const APPROVAL_LABELS: Record<ApprovalStatus, string> = {
    safe: 'Safe — Approved',
    conditional: 'Safe with Conditions',
    field_validation: 'Field Validation Required',
    not_approved: 'Not Approved',
};

export const APPROVAL_COLORS: Record<ApprovalStatus, string> = {
    safe: '#22c55e',
    conditional: '#f59e0b',
    field_validation: '#f97316',
    not_approved: '#ef4444',
};

// ── Scenarios (§10) ────────────────────────────────────────────────────
export type ScenarioType =
    | 'baseline'
    | 'expansion'
    | 'a_side_failure'
    | 'b_side_failure'
    | 'degraded_ups'
    | 'sensitivity';

export interface ScenarioDefinition {
    id: string;
    type: ScenarioType;
    label: string;
    description: string;
    params: ScenarioParams;
}

export interface ScenarioParams {
    // Expansion
    addRacks?: number;
    addRackKW?: number;
    increaseLoadPct?: number;
    // Infrastructure
    addUPS?: boolean;
    newUPSCapacityKW?: number;
    breakerUpgradeA?: number;
    redundancy?: 'N' | 'N+1' | '2N';
    // Failure
    failedSide?: 'A' | 'B';
    // Degraded
    upsModulesDown?: number;
    degradedUpsId?: string;
    // Sensitivity
    degradedPF?: number;
    loadGrowthPct?: number;
}

// Legacy compat
export type SimulationScenario = "baseline" | "expansion_a" | "expansion_b";
export interface ScenarioConfig {
    addRacks: number;
    addRackKW: number;
    increaseLoadPct: number;
    addUPS: boolean;
    newUPSCapacityKW: number;
    breakerUpgradeA: number;
    redundancy: "N" | "N+1" | "2N";
}

// ── Validation (§8.2, §8.3) ───────────────────────────────────────────
export interface ValidationResult {
    valid: boolean;
    componentCount: number;
    voltageLevels: number[];
    totalLoadKW: number;
    errors: string[];
}

export type ValidationSeverity = 'error' | 'warning' | 'info';

export interface ValidationIssue {
    severity: ValidationSeverity;
    code: string;
    message: string;
    componentId?: string;
}

export interface ValidationReport {
    status: 'pass' | 'pass_with_warnings' | 'fail';
    issues: ValidationIssue[];
    componentCount: number;
    totalLoadKW: number;
    voltageLevels: number[];
}

export type DataConfidence = 'high' | 'medium' | 'low';

export interface DataQualityScore {
    overall: DataConfidence;
    score: number; // 0–100
    factors: DataQualityFactor[];
}

export interface DataQualityFactor {
    name: string;
    score: number; // 0–100
    detail: string;
}

// ── Bottleneck (§11) ──────────────────────────────────────────────────
export type BottleneckType =
    | 'breaker_overload'
    | 'feeder_ampacity'
    | 'voltage_drop'
    | 'ups_redundancy'
    | 'phase_imbalance'
    | 'thermal_limit'
    | 'low_margin';

export interface Bottleneck {
    rank: number;
    componentId: string;
    componentName: string;
    componentType: ComponentType;
    bottleneckType: BottleneckType;
    scenarioId: string;
    actual: number;
    allowable: number;
    utilizationPct: number;
    phase?: string;
    severity: 'warning' | 'critical';
    confidence: DataConfidence;
    description: string;
}

// ── Mitigation (§12) ──────────────────────────────────────────────────
export type MitigationCategory = 'operational' | 'design' | 'infrastructure';
export type MitigationPriority = 1 | 2 | 3 | 4 | 5;

export interface MitigationAction {
    componentId: string;
    componentName: string;
    reason: string;
    action: string;
    priority: MitigationPriority;
    category: MitigationCategory;
    bottleneckType: BottleneckType;
}

// ── Failure Mode ──────────────────────────────────────────────────────
export interface FailureModeResult {
    failedComponentId: string;
    failedComponentName: string;
    degradedComponents: DegradedComponent[];
    riskLevel: RiskLevel;
    summary: string;
}

export interface DegradedComponent {
    id: string;
    name: string;
    type: ComponentType;
    normalUtilization: number;
    degradedUtilization: number;
    breached: boolean;
}

// ── Cost ──────────────────────────────────────────────────────────────
export interface CostEstimate {
    totalCapEx: number;
    totalMonthlyOpEx: number;
    items: CostLineItem[];
    paybackMonths: number;
}

export interface CostLineItem {
    description: string;
    quantity: number;
    unitCost: number;
    total: number;
    category: 'equipment' | 'installation' | 'cabling' | 'cooling' | 'electrical';
}

// ── Voltage Drop ──────────────────────────────────────────────────────
export interface VoltageDropResult {
    path: VoltageDropSegment[];
    totalDropV: number;
    totalDropPct: number;
    voltageAtLoad: number;
    compliant: boolean;
}

export interface VoltageDropSegment {
    fromId: string;
    toId: string;
    fromName: string;
    toName: string;
    cableLengthM: number;
    cableGaugeMM2: number;
    currentA: number;
    dropV: number;
    dropPct: number;
}

// ── Scenario Comparison ───────────────────────────────────────────────
export interface ScenarioComparisonRow {
    metric: string;
    baseline: string | number;
    expansionA: string | number;
    expansionB: string | number;
    deltaA?: string;
    deltaB?: string;
}

// ── Full Scenario Result ──────────────────────────────────────────────
export interface ScenarioResult {
    scenarioId: string;
    scenarioLabel: string;
    components: DcComponent[];
    bottlenecks: Bottleneck[];
    mitigations: MitigationAction[];
    approvalStatus: ApprovalStatus;
    totalLoadKW: number;
    peakUtilization: number;
    criticalCount: number;
    warningCount: number;
    vDropViolations: number;
    imbalanceCount: number;
}

// ── Uncertainty & Sensitivity (§2) ────────────────────────────────────
export interface UncertaintyResult {
    best: ScenarioResult;
    nominal: ScenarioResult;
    worst: ScenarioResult;
    sensitivityCurve: SensitivityPoint[];
    confidenceBands: ConfidenceBand[];
    summary: string;
}

export interface SensitivityPoint {
    loadVariationPct: number;     // e.g. -20, -10, 0, +10, +20
    peakUtilization: number;
    bottleneckCount: number;
    criticalCount: number;
    approvalStatus: ApprovalStatus;
}

export interface ConfidenceBand {
    metric: string;
    best: number;
    nominal: number;
    worst: number;
    unit: string;
}
