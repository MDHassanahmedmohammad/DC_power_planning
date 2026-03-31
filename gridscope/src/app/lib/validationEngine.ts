// src/app/lib/validationEngine.ts
// ═══════════════════════════════════════════════════════════════════════
// §8.2  Input Validation  —  strict topology + field checks
// §8.3  Data Quality      —  confidence scoring
// ═══════════════════════════════════════════════════════════════════════

import {
    DcComponent, ValidationReport, ValidationIssue, ValidationSeverity,
    DataQualityScore, DataQualityFactor, DataConfidence,
} from './types';

// ── §8.2 Topology Validation ──────────────────────────────────────────

export function validateTopology(components: DcComponent[]): ValidationReport {
    const issues: ValidationIssue[] = [];
    const ids = new Set<string>();
    const idMap = new Map(components.map(c => [c.id, c]));

    // 1. Duplicate IDs
    for (const c of components) {
        if (ids.has(c.id)) {
            issues.push(err('DUPLICATE_ID', `Duplicate component ID: ${c.id}`, c.id));
        }
        ids.add(c.id);
    }

    // 2. Orphan parent references
    for (const c of components) {
        if (c.parentId && !idMap.has(c.parentId)) {
            issues.push(err('ORPHAN_PARENT', `Component "${c.name}" references non-existent parent "${c.parentId}"`, c.id));
        }
    }

    // 3. Child references point to non-existent IDs
    for (const c of components) {
        if (c.childIds) {
            for (const cid of c.childIds) {
                if (!idMap.has(cid)) {
                    issues.push(warn('ORPHAN_CHILD', `Component "${c.name}" lists non-existent child "${cid}"`, c.id));
                }
            }
        }
    }

    // 4. Cycle detection (simple: walk up from each node, max depth)
    for (const c of components) {
        const visited = new Set<string>();
        let cur = c;
        while (cur.parentId) {
            if (visited.has(cur.id)) {
                issues.push(err('CYCLE_DETECTED', `Topology cycle at "${cur.name}"`, cur.id));
                break;
            }
            visited.add(cur.id);
            const parent = idMap.get(cur.parentId);
            if (!parent) break;
            cur = parent;
        }
    }

    // 5. Missing required fields
    for (const c of components) {
        if (!c.id) issues.push(err('MISSING_ID', `Component missing ID`, c.id));
        if (!c.name) issues.push(err('MISSING_NAME', `Component "${c.id}" missing name`, c.id));
        if (!c.type) issues.push(err('MISSING_TYPE', `Component "${c.id}" missing type`, c.id));
        if (c.ratedCapacityKW <= 0) issues.push(err('INVALID_CAPACITY', `Component "${c.name}" has invalid rated capacity: ${c.ratedCapacityKW} kW`, c.id));
        if (c.currentLoadKW < 0) issues.push(err('NEGATIVE_LOAD', `Component "${c.name}" has negative load: ${c.currentLoadKW} kW`, c.id));
        if (c.breakerRatingA <= 0) issues.push(warn('INVALID_BREAKER', `Component "${c.name}" has invalid breaker rating: ${c.breakerRatingA}A`, c.id));
        if (c.voltageV <= 0) issues.push(err('INVALID_VOLTAGE', `Component "${c.name}" has invalid voltage: ${c.voltageV}V`, c.id));
    }

    // 6. Invalid power factor
    for (const c of components) {
        if (c.powerFactor !== undefined && (c.powerFactor <= 0 || c.powerFactor > 1)) {
            issues.push(err('INVALID_PF', `Component "${c.name}" has invalid power factor: ${c.powerFactor}`, c.id));
        }
    }

    // 7. Phase allocation validation
    for (const c of components) {
        if (c.phaseAllocation) {
            const sum = c.phaseAllocation.reduce((s, v) => s + v, 0);
            if (Math.abs(sum - 1.0) > 0.01) {
                issues.push(warn('PHASE_ALLOC_SUM', `Component "${c.name}" phase allocation sums to ${sum.toFixed(2)}, expected 1.0`, c.id));
            }
        }
    }

    // 8. Racks must be connected to RPP or PDU
    const racks = components.filter(c => c.type === 'rack');
    for (const r of racks) {
        if (!r.parentId) {
            issues.push(warn('UNCONNECTED_RACK', `Rack "${r.name}" is not connected to any RPP or PDU`, r.id));
        } else {
            const parent = idMap.get(r.parentId);
            if (parent && parent.type !== 'rpp' && parent.type !== 'pdu') {
                issues.push(warn('RACK_WRONG_PARENT', `Rack "${r.name}" is connected to "${parent.type}" instead of RPP/PDU`, r.id));
            }
        }
    }

    // 9. Load exceeds capacity
    for (const c of components) {
        if (c.currentLoadKW > c.ratedCapacityKW * 1.5) {
            issues.push(warn('EXTREME_OVERLOAD', `Component "${c.name}" load (${c.currentLoadKW} kW) exceeds 150% of rated capacity`, c.id));
        }
    }

    // 10. No root node
    const roots = components.filter(c => !c.parentId);
    if (roots.length === 0) {
        issues.push(err('NO_ROOT', 'No root component found (utility feed)'));
    }

    // Compute summary
    const errors = issues.filter(i => i.severity === 'error');
    const totalLoadKW = racks.reduce((s, c) => s + c.currentLoadKW, 0);
    const voltageLevels = [...new Set(components.map(c => c.voltageV))].sort((a, b) => b - a);

    const status = errors.length > 0 ? 'fail'
        : issues.length > 0 ? 'pass_with_warnings'
            : 'pass';

    return { status, issues, componentCount: components.length, totalLoadKW, voltageLevels };
}

// ── §8.3 Data Quality Assessment ──────────────────────────────────────

export function assessDataQuality(components: DcComponent[]): DataQualityScore {
    const factors: DataQualityFactor[] = [];

    // Factor 1: Topology completeness (all components connected)
    const connected = components.filter(c => c.parentId || c.type === 'utility').length;
    const topoPct = Math.round((connected / Math.max(components.length, 1)) * 100);
    factors.push({ name: 'Topology Completeness', score: topoPct, detail: `${connected}/${components.length} components connected` });

    // Factor 2: PF specified (vs assumed)
    const withPF = components.filter(c => c.powerFactor !== undefined).length;
    const pfPct = Math.round((withPF / Math.max(components.length, 1)) * 100);
    factors.push({ name: 'Power Factor Data', score: pfPct, detail: `${withPF}/${components.length} have explicit PF` });

    // Factor 3: Phase allocation specified
    const withPhase = components.filter(c => c.phaseAllocation !== undefined).length;
    const phasePct = Math.round((withPhase / Math.max(components.length, 1)) * 100);
    factors.push({ name: 'Phase Distribution', score: phasePct, detail: `${withPhase}/${components.length} have phase allocation` });

    // Factor 4: Cable specs present
    const withCable = components.filter(c => c.cableLengthM !== undefined && c.cableGaugeMM2 !== undefined).length;
    const cablePct = Math.round((withCable / Math.max(components.length, 1)) * 100);
    factors.push({ name: 'Cable Specifications', score: cablePct, detail: `${withCable}/${components.length} have cable specs` });

    // Factor 5: Redundancy mode specified
    const withRedundancy = components.filter(c => c.redundancyMode !== undefined).length;
    const redundancyPct = Math.round((withRedundancy / Math.max(components.filter(c => c.type === 'ups' || c.type === 'transformer').length, 1)) * 100);
    factors.push({ name: 'Redundancy Configuration', score: Math.min(redundancyPct, 100), detail: `${withRedundancy} components have redundancy mode` });

    // Factor 6: Equipment details
    const withModel = components.filter(c => c.model !== undefined || c.installYear !== undefined).length;
    const equipPct = Math.round((withModel / Math.max(components.length, 1)) * 100);
    factors.push({ name: 'Equipment Records', score: equipPct, detail: `${withModel}/${components.length} have model/year info` });

    // Overall score: weighted average
    const weights = [0.25, 0.20, 0.20, 0.15, 0.10, 0.10];
    const overall = Math.round(factors.reduce((s, f, i) => s + f.score * weights[i], 0));

    const confidence: DataConfidence = overall >= 70 ? 'high' : overall >= 40 ? 'medium' : 'low';

    return { overall: confidence, score: overall, factors };
}

// ── Helpers ──────────────────────────────────────────────────────────

function err(code: string, message: string, componentId?: string): ValidationIssue {
    return { severity: 'error', code, message, componentId };
}

function warn(code: string, message: string, componentId?: string): ValidationIssue {
    return { severity: 'warning', code, message, componentId };
}
