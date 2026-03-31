// src/app/lib/mitigationEngine.ts
// ═══════════════════════════════════════════════════════════════════════
// §12  Mitigation Engine — Structured, prioritized recommendations
// ═══════════════════════════════════════════════════════════════════════

import {
    Bottleneck, MitigationAction, MitigationCategory, MitigationPriority,
    DcComponent,
} from './types';

// ═══════════════════════════════════════════════════════════════════════
// Generate mitigations from bottleneck list
// ═══════════════════════════════════════════════════════════════════════

export function generateMitigations(
    bottlenecks: Bottleneck[],
    components: DcComponent[],
): MitigationAction[] {
    const mitigations: MitigationAction[] = [];

    for (const b of bottlenecks) {
        const actions = getMitigationsForBottleneck(b, components);
        mitigations.push(...actions);
    }

    // De-duplicate: same component + same action = merge
    const seen = new Set<string>();
    const unique: MitigationAction[] = [];
    for (const m of mitigations) {
        const key = `${m.componentId}::${m.action}`;
        if (!seen.has(key)) {
            seen.add(key);
            unique.push(m);
        }
    }

    // Sort by priority (1 = highest)
    unique.sort((a, b) => a.priority - b.priority);

    return unique;
}

// ═══════════════════════════════════════════════════════════════════════
// Per-bottleneck-type mitigation rules
// ═══════════════════════════════════════════════════════════════════════

function getMitigationsForBottleneck(b: Bottleneck, components: DcComponent[]): MitigationAction[] {
    const comp = components.find(c => c.id === b.componentId);
    const name = b.componentName;
    const mitigations: MitigationAction[] = [];

    switch (b.bottleneckType) {
        // ── Breaker overload ────────────────────────────────────────
        case 'breaker_overload':
            mitigations.push(mit(b, name,
                `Hot-phase current ${b.actual.toFixed(1)}A exceeds effective breaker rating ${b.allowable.toFixed(0)}A`,
                `Upgrade breaker to next standard frame size or redistribute loads`,
                b.severity === 'critical' ? 1 : 2,
                'infrastructure',
            ));
            if (comp && (comp.type === 'rpp' || comp.type === 'pdu')) {
                mitigations.push(mit(b, name,
                    `${comp.type.toUpperCase()} main overloaded`,
                    `Redistribute rack loads to adjacent ${comp.type.toUpperCase()} with available capacity`,
                    2,
                    'operational',
                ));
            }
            break;

        // ── Feeder ampacity ─────────────────────────────────────────
        case 'feeder_ampacity':
            mitigations.push(mit(b, name,
                `Feeder current ${b.actual.toFixed(1)}A exceeds cable ampacity ${b.allowable.toFixed(0)}A`,
                `Upsize feeder conductor gauge or add parallel run`,
                1,
                'infrastructure',
            ));
            mitigations.push(mit(b, name,
                `Cable ampacity limit reached`,
                `Alternatively, reduce cable run length or move load to a nearer tap point`,
                3,
                'design',
            ));
            break;

        // ── Voltage drop ────────────────────────────────────────────
        case 'voltage_drop':
            mitigations.push(mit(b, name,
                `Voltage drop ${b.actual.toFixed(2)}% exceeds allowable ${b.allowable.toFixed(1)}%`,
                `Shorten cable run or upsize conductor to reduce voltage drop`,
                2,
                'infrastructure',
            ));
            mitigations.push(mit(b, name,
                `Excessive voltage drop on distribution path`,
                `Add nearer tap or alternate feed point to reduce feeder length`,
                3,
                'design',
            ));
            break;

        // ── Phase imbalance ─────────────────────────────────────────
        case 'phase_imbalance':
            mitigations.push(mit(b, name,
                `Phase imbalance at ${b.actual.toFixed(1)}% (threshold: ${b.allowable.toFixed(0)}%)`,
                `Rebalance rack phase assignments to equalize A/B/C loading`,
                b.severity === 'critical' ? 1 : 2,
                'operational',
            ));
            mitigations.push(mit(b, name,
                `Uneven phase distribution`,
                `Move selected racks off hot-phase path or redistribute single-phase loads`,
                3,
                'operational',
            ));
            break;

        // ── UPS redundancy ──────────────────────────────────────────
        case 'ups_redundancy':
            mitigations.push(mit(b, name,
                `UPS at ${b.utilizationPct.toFixed(1)}% — redundancy margin compromised`,
                `Do not approve expansion until UPS redundancy is restored or capacity added`,
                1,
                'infrastructure',
            ));
            mitigations.push(mit(b, name,
                `UPS module capacity exceeded`,
                `Reduce proposed load addition or add UPS module to restore N+1 margin`,
                2,
                'design',
            ));
            break;

        // ── Thermal limit ───────────────────────────────────────────
        case 'thermal_limit':
            mitigations.push(mit(b, name,
                `Component at ${b.utilizationPct.toFixed(1)}% utilization`,
                comp?.type === 'rack'
                    ? `Immediately redistribute IT load to adjacent racks or commission additional rack capacity`
                    : `Reduce connected load or upgrade component rating`,
                b.severity === 'critical' ? 1 : 2,
                comp?.type === 'rack' ? 'operational' : 'infrastructure',
            ));
            break;

        // ── Low margin ──────────────────────────────────────────────
        case 'low_margin':
            mitigations.push(mit(b, name,
                `Component at ${b.utilizationPct.toFixed(1)}% — low headroom`,
                `Monitor closely; plan capacity upgrade before next deployment cycle`,
                4,
                'design',
            ));
            break;
    }

    return mitigations;
}

// ── Helper ──────────────────────────────────────────────────────────

function mit(
    b: Bottleneck,
    name: string,
    reason: string,
    action: string,
    priority: MitigationPriority,
    category: MitigationCategory,
): MitigationAction {
    return {
        componentId: b.componentId,
        componentName: name,
        reason,
        action,
        priority,
        category,
        bottleneckType: b.bottleneckType,
    };
}
