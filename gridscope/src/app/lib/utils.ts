// src/app/lib/utils.ts
import { DcComponent, RiskLevel, VoltageDropResult, VoltageDropSegment, FailureModeResult, DegradedComponent } from './types';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

// ═══════════════════════════════════════════════════════════════════════
// COLOR / RISK HELPERS
// ═══════════════════════════════════════════════════════════════════════

export function getLoadColor(utilPct: number): string {
    if (utilPct >= 90) return '#ef4444';
    if (utilPct >= 70) return '#eab308';
    return '#22c55e';
}

export function getLoadColorClass(utilPct: number): string {
    if (utilPct >= 90) return 'text-red-400';
    if (utilPct >= 70) return 'text-yellow-400';
    return 'text-green-400';
}

export function getLoadBgClass(utilPct: number): string {
    if (utilPct >= 90) return 'bg-red-500/10 border-red-500/30';
    if (utilPct >= 70) return 'bg-yellow-500/10 border-yellow-500/30';
    return 'bg-green-500/10 border-green-500/30';
}

export function getRiskLevel(utilPct: number): RiskLevel {
    if (utilPct >= 90) return 'Critical';
    if (utilPct >= 80) return 'High';
    if (utilPct >= 70) return 'Medium';
    return 'Low';
}

export function getRiskBadgeClass(risk: RiskLevel): string {
    switch (risk) {
        case 'Critical': return 'bg-red-500/20 text-red-400 border border-red-500/30';
        case 'High': return 'bg-orange-500/20 text-orange-400 border border-orange-500/30';
        case 'Medium': return 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30';
        default: return 'bg-green-500/20 text-green-400 border border-green-500/30';
    }
}

// ═══════════════════════════════════════════════════════════════════════
// MITIGATION RECOMMENDATIONS (type-specific, risk-graded)
// ═══════════════════════════════════════════════════════════════════════

export function getMitigationRecommendation(component: DcComponent): string {
    const risk = getRiskLevel(component.utilizationPct);
    if (risk === 'Low') return 'No action required. Monitor quarterly.';

    switch (component.type) {
        case 'rack':
            if (risk === 'Critical') return 'Immediately redistribute IT loads to adjacent RPPs or decommission underutilized equipment.';
            if (risk === 'High') return 'Plan load migration within 30 days. Review IT load scheduling.';
            return 'Consider load balancing during next maintenance window.';
        case 'rpp':
            if (risk === 'Critical') return 'Upgrade RPP breaker rating or redistribute racks to spare capacity. Feeder upgrade may be required.';
            if (risk === 'High') return 'Audit branch circuits. Identify idle loads for migration.';
            return 'Monitor phase imbalance. Balance loads across A/B/C phases.';
        case 'pdu':
            if (risk === 'Critical') return 'New PDU required. Deploy additional PDU before expanding rack count.';
            if (risk === 'High') return 'Review PDU capacity vs. committed future load. Initiate procurement.';
            return 'Rebalance RPP loading across available PDU ports.';
        case 'ups':
            if (risk === 'Critical') return 'UPS at risk. Activate N+1 bypass. Immediate capacity expansion required.';
            if (risk === 'High') return 'Load growth headroom limited. Evaluate 2N module procurement timeline.';
            return 'Verify bypass feeds are healthy. Update DCIM capacity plan.';
        case 'transformer':
            if (risk === 'Critical') return 'Transformer nearing thermal limit. Engage utility for tap adjustment. Load shed may be required.';
            return 'Evaluate secondary side re-bussing to distribute load.';
        case 'utility':
            if (risk === 'Critical') return 'Contact utility immediately. Demand curtailment agreement may need activation.';
            return 'Review contracted capacity vs. peak demand forecasts.';
        default:
            return 'Consult electrical engineering team for capacity review.';
    }
}

// ═══════════════════════════════════════════════════════════════════════
// TREE / AGGREGATION HELPERS
// ═══════════════════════════════════════════════════════════════════════

export function buildTree(components: DcComponent[]): DcComponent[] {
    return components.filter(c => !c.parentId);
}

export function getChildren(components: DcComponent[], parentId: string): DcComponent[] {
    return components.filter(c => c.parentId === parentId);
}

export function rollupLoads(components: DcComponent[]): DcComponent[] {
    const map = new Map(components.map(c => [c.id, { ...c }]));
    const sorted = [...map.values()].sort((a, b) => {
        const aDepth = (a.childIds?.length ?? 0);
        const bDepth = (b.childIds?.length ?? 0);
        return aDepth - bDepth;
    });
    for (const comp of sorted) {
        if (!comp.parentId) continue;
        const parent = map.get(comp.parentId);
        if (parent) {
            parent.currentLoadKW += comp.currentLoadKW;
            parent.utilizationPct = Math.min(100, (parent.currentLoadKW / parent.ratedCapacityKW) * 100);
        }
    }
    return [...map.values()];
}

export function applyScenario(
    baseComponents: DcComponent[],
    config: {
        addRackKW: number;
        addRacks: number;
        increaseLoadPct: number;
        redundancyFactor: number;
    }
): DcComponent[] {
    return baseComponents.map(c => {
        let load = c.currentLoadKW;
        if (c.type === 'rack') {
            load = load * (1 + config.increaseLoadPct / 100);
        }
        const utilPct = Math.min(100, (load / c.ratedCapacityKW) * 100);
        return { ...c, currentLoadKW: load, utilizationPct: utilPct };
    });
}

export function formatKW(kw: number): string {
    if (kw >= 1000) return `${(kw / 1000).toFixed(1)} MW`;
    return `${kw.toFixed(1)} kW`;
}

// ═══════════════════════════════════════════════════════════════════════
// VOLTAGE DROP CALCULATOR (NEC 210.19 / IEC 60364)
// ═══════════════════════════════════════════════════════════════════════

/**
 * Cable resistivity in Ω·mm²/m at 75°C operating temperature.
 * Copper: 0.0225, Aluminum: 0.036
 */
function getCableResistivity(material: 'Cu' | 'Al' = 'Cu'): number {
    return material === 'Al' ? 0.036 : 0.0225;
}

/**
 * Calculate voltage drop along the path from utility to a specific component.
 * Uses V_drop = (2 × ρ × L × I) / A  for single-phase
 *       V_drop = (√3 × ρ × L × I) / A  for three-phase
 *
 * NEC limits: 3% feeder + 2% branch = 5% total max
 */
export function calculateVoltageDrop(
    targetId: string,
    components: DcComponent[]
): VoltageDropResult {
    const map = new Map(components.map(c => [c.id, c]));
    const target = map.get(targetId);
    if (!target) {
        return { path: [], totalDropV: 0, totalDropPct: 0, voltageAtLoad: 0, compliant: true };
    }

    // Build path from target back to root
    const pathIds: string[] = [];
    let cur: DcComponent | undefined = target;
    while (cur) {
        pathIds.unshift(cur.id);
        cur = cur.parentId ? map.get(cur.parentId) : undefined;
    }

    const segments: VoltageDropSegment[] = [];
    let totalDropV = 0;

    for (let i = 1; i < pathIds.length; i++) {
        const parent = map.get(pathIds[i - 1])!;
        const child = map.get(pathIds[i])!;

        const lengthM = child.cableLengthM ?? getDefaultCableLength(child.type);
        const gaugeMM2 = child.cableGaugeMM2 ?? getDefaultCableGauge(child.type);
        const material = child.cableMaterial ?? 'Cu';
        const rho = getCableResistivity(material);

        // Current on this segment = child's load current
        const voltage = child.voltageV || 208;
        const phases = child.phases || 3;
        const loadKW = child.currentLoadKW;
        const currentA = phases === 3
            ? (loadKW * 1000) / (1.732 * voltage)
            : (loadKW * 1000) / voltage;

        // Voltage drop formula
        const dropV = phases === 3
            ? (1.732 * rho * lengthM * currentA) / gaugeMM2
            : (2 * rho * lengthM * currentA) / gaugeMM2;

        const dropPct = (dropV / voltage) * 100;
        totalDropV += dropV;

        segments.push({
            fromId: parent.id,
            toId: child.id,
            fromName: parent.name,
            toName: child.name,
            cableLengthM: lengthM,
            cableGaugeMM2: gaugeMM2,
            currentA: parseFloat(currentA.toFixed(1)),
            dropV: parseFloat(dropV.toFixed(2)),
            dropPct: parseFloat(dropPct.toFixed(2)),
        });
    }

    const sourceVoltage = components.find(c => !c.parentId)?.voltageV ?? 480;
    const targetVoltage = target.voltageV || 208;
    const totalDropPct = parseFloat(((totalDropV / targetVoltage) * 100).toFixed(2));
    const voltageAtLoad = parseFloat((targetVoltage - totalDropV).toFixed(1));

    return {
        path: segments,
        totalDropV: parseFloat(totalDropV.toFixed(2)),
        totalDropPct,
        voltageAtLoad,
        compliant: totalDropPct <= 5.0,
    };
}

/** Default cable lengths by component type (meters) */
function getDefaultCableLength(type: string): number {
    switch (type) {
        case 'transformer': return 15;
        case 'ups': return 10;
        case 'pdu': return 20;
        case 'rpp': return 12;
        case 'rack': return 5;
        default: return 10;
    }
}

/** Default cable gauge by component type (mm²) */
function getDefaultCableGauge(type: string): number {
    switch (type) {
        case 'transformer': return 240;   // HV feeder
        case 'ups': return 150;   // UPS to switchgear
        case 'pdu': return 95;    // PDU feeder
        case 'rpp': return 50;    // RPP branch
        case 'rack': return 16;    // rack whip
        default: return 50;
    }
}

// ═══════════════════════════════════════════════════════════════════════
// PATH EFFICIENCY CALCULATOR
// ═══════════════════════════════════════════════════════════════════════

/**
 * Calculate cumulative efficiency from utility to a component by
 * multiplying each element's efficiency along the path.
 *
 * Default efficiencies: utility 1.0, transformer 0.985, UPS 0.95,
 * PDU 0.992, RPP 0.998, rack 1.0
 */
export function calculatePathEfficiency(
    targetId: string,
    components: DcComponent[]
): { efficiency: number; losses: { name: string; eff: number }[] } {
    const map = new Map(components.map(c => [c.id, c]));
    const target = map.get(targetId);
    if (!target) return { efficiency: 1.0, losses: [] };

    // Build path
    const path: DcComponent[] = [];
    let cur: DcComponent | undefined = target;
    while (cur) {
        path.unshift(cur);
        cur = cur.parentId ? map.get(cur.parentId) : undefined;
    }

    let cumEff = 1.0;
    const losses: { name: string; eff: number }[] = [];

    for (const comp of path) {
        const eff = comp.efficiency ?? getDefaultEfficiency(comp.type);
        cumEff *= eff;
        if (eff < 1.0) {
            losses.push({ name: comp.name, eff });
        }
    }

    return { efficiency: parseFloat(cumEff.toFixed(4)), losses };
}

function getDefaultEfficiency(type: string): number {
    switch (type) {
        case 'utility': return 1.0;
        case 'transformer': return 0.985;
        case 'ups': return 0.95;
        case 'pdu': return 0.992;
        case 'rpp': return 0.998;
        case 'rack': return 1.0;
        default: return 0.99;
    }
}

// ═══════════════════════════════════════════════════════════════════════
// FAILURE MODE ANALYSIS (Redundancy degradation)
// ═══════════════════════════════════════════════════════════════════════

/**
 * Simulate the failure of a specific component (UPS or transformer).
 * Redistributes its children's load to siblings, then checks which
 * components breach utilization thresholds.
 */
export function simulateFailure(
    failedId: string,
    components: DcComponent[]
): FailureModeResult {
    const map = new Map(components.map(c => [c.id, c]));
    const failed = map.get(failedId);
    if (!failed) {
        return { failedComponentId: failedId, failedComponentName: 'Unknown', degradedComponents: [], riskLevel: 'Low', summary: 'Component not found.' };
    }

    // Find siblings (same parent, same type)
    const siblings = components.filter(
        c => c.parentId === failed.parentId && c.type === failed.type && c.id !== failedId
    );

    if (siblings.length === 0) {
        // No redundancy — total loss
        const affectedChildren = components.filter(c => c.parentId === failedId);
        return {
            failedComponentId: failedId,
            failedComponentName: failed.name,
            degradedComponents: affectedChildren.map(c => ({
                id: c.id, name: c.name, type: c.type,
                normalUtilization: c.utilizationPct,
                degradedUtilization: 999, // total loss
                breached: true,
            })),
            riskLevel: 'Critical',
            summary: `No redundant path available. Total loss of ${failed.name} affects ${affectedChildren.length} downstream components.`,
        };
    }

    // Redistribute the failed component's load across siblings
    const failedLoad = failed.currentLoadKW;
    const loadPerSibling = failedLoad / siblings.length;

    const degraded: DegradedComponent[] = [];

    for (const sib of siblings) {
        const newLoad = sib.currentLoadKW + loadPerSibling;
        const newUtil = parseFloat(((newLoad / sib.ratedCapacityKW) * 100).toFixed(1));
        const breached = newUtil >= 90;

        degraded.push({
            id: sib.id,
            name: sib.name,
            type: sib.type,
            normalUtilization: sib.utilizationPct,
            degradedUtilization: newUtil,
            breached,
        });

        // Also check children of the sibling under new load
        const sibChildren = components.filter(c => c.parentId === sib.id);
        for (const child of sibChildren) {
            const ratio = newLoad / sib.currentLoadKW;
            const childNewUtil = parseFloat((child.utilizationPct * ratio).toFixed(1));
            if (childNewUtil > child.utilizationPct + 5) { // only show if meaningfully affected
                degraded.push({
                    id: child.id,
                    name: child.name,
                    type: child.type,
                    normalUtilization: child.utilizationPct,
                    degradedUtilization: Math.min(childNewUtil, 200),
                    breached: childNewUtil >= 90,
                });
            }
        }
    }

    const breachedCount = degraded.filter(d => d.breached).length;
    const worstUtil = Math.max(...degraded.map(d => d.degradedUtilization));
    const riskLevel: RiskLevel = worstUtil >= 100 ? 'Critical' : worstUtil >= 90 ? 'High' : worstUtil >= 70 ? 'Medium' : 'Low';

    const summary = breachedCount > 0
        ? `Failure of ${failed.name} causes ${breachedCount} component(s) to exceed safe thresholds. Worst case: ${worstUtil.toFixed(1)}% utilization.`
        : `System can absorb failure of ${failed.name}. All components remain within safe limits. Worst case: ${worstUtil.toFixed(1)}%.`;

    return {
        failedComponentId: failedId,
        failedComponentName: failed.name,
        degradedComponents: degraded.sort((a, b) => b.degradedUtilization - a.degradedUtilization),
        riskLevel,
        summary,
    };
}

/**
 * Get all components that can be "failed" for analysis (UPS, transformers).
 */
export function getFailableComponents(components: DcComponent[]): DcComponent[] {
    return components.filter(c => c.type === 'ups' || c.type === 'transformer');
}
