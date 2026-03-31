// src/app/lib/costEngine.ts
// Industry-standard CapEx / OpEx estimation for DC expansion planning
import { ScenarioConfig, CostEstimate, CostLineItem } from './types';

// ── Unit costs (USD, 2024 market averages) ─────────────────────────────
const COSTS = {
    // Equipment
    rack42U: 3_500,    // standard 42U server cabinet
    rackGPU: 8_000,    // high-density GPU rack (liquid cooling ready)
    pdu400A: 18_000,    // 400A 3-phase PDU
    rpp200A: 8_500,    // 200A panel board / RPP
    upsModule800kw: 125_000,    // single UPS power module (800 kW)
    transformerMVA: 280_000,    // 2 MVA dry-type transformer
    ats: 22_000,    // automatic transfer switch
    breakerUpgrade: 2_200,    // per breaker rating upgrade (400→600A etc.)

    // Cabling
    whip208V: 450,    // 208V rack whip (3m, 10 AWG)
    feeder480V_perM: 120,    // 480V feeder cable per meter (95mm² Cu)
    busway_perM: 650,    // busway tap per meter

    // Cooling
    crahUnit: 45_000,    // CRAH / in-row cooler per unit
    rearDoorHX: 12_000,    // rear-door heat exchanger per rack
    coolingPerKW: 800,    // supplemental cooling per kW of IT load

    // Installation labor
    rackInstall: 1_200,    // rack installation labor
    pduInstall: 5_000,    // PDU installation + commissioning
    electricalLabor: 150,    // per hour, licensed electrician

    // Monthly OpEx
    powerPerKWMonth: 85,    // electricity cost per kW per month (US avg, incl. cooling)
    maintenancePerRack: 65,    // monthly maintenance per rack
} as const;

/**
 * Estimate expansion CapEx and monthly OpEx for a given scenario config.
 */
export function estimateExpansionCost(cfg: ScenarioConfig): CostEstimate {
    const items: CostLineItem[] = [];

    // ── Racks ──────────────────────────────────────────────────
    if (cfg.addRacks > 0) {
        const isGPU = cfg.addRackKW >= 30;
        items.push({
            description: isGPU ? `GPU Rack (42U, liquid-cool ready)` : `Standard Server Rack (42U)`,
            quantity: cfg.addRacks,
            unitCost: isGPU ? COSTS.rackGPU : COSTS.rack42U,
            total: cfg.addRacks * (isGPU ? COSTS.rackGPU : COSTS.rack42U),
            category: 'equipment',
        });

        // Each rack needs a whip
        items.push({
            description: '208V Power Whip (3m, 10 AWG)',
            quantity: cfg.addRacks,
            unitCost: COSTS.whip208V,
            total: cfg.addRacks * COSTS.whip208V,
            category: 'cabling',
        });

        // Installation labor
        items.push({
            description: 'Rack Installation Labor',
            quantity: cfg.addRacks,
            unitCost: COSTS.rackInstall,
            total: cfg.addRacks * COSTS.rackInstall,
            category: 'installation',
        });

        // Cooling
        if (isGPU) {
            items.push({
                description: 'Rear-Door Heat Exchanger',
                quantity: cfg.addRacks,
                unitCost: COSTS.rearDoorHX,
                total: cfg.addRacks * COSTS.rearDoorHX,
                category: 'cooling',
            });
        }

        // Supplemental cooling
        const totalNewKW = cfg.addRacks * cfg.addRackKW;
        items.push({
            description: `Supplemental Cooling (${totalNewKW} kW IT load)`,
            quantity: totalNewKW,
            unitCost: COSTS.coolingPerKW,
            total: totalNewKW * COSTS.coolingPerKW,
            category: 'cooling',
        });

        // PDU if adding > 8 racks
        if (cfg.addRacks > 8) {
            const pduCount = Math.ceil(cfg.addRacks / 12);
            items.push({
                description: 'PDU (400A, 3-Phase)',
                quantity: pduCount,
                unitCost: COSTS.pdu400A,
                total: pduCount * COSTS.pdu400A,
                category: 'equipment',
            });
            items.push({
                description: 'PDU Installation & Commissioning',
                quantity: pduCount,
                unitCost: COSTS.pduInstall,
                total: pduCount * COSTS.pduInstall,
                category: 'installation',
            });
        }

        // RPP per 6 racks
        const rppCount = Math.ceil(cfg.addRacks / 6);
        items.push({
            description: 'RPP (200A Panel Board)',
            quantity: rppCount,
            unitCost: COSTS.rpp200A,
            total: rppCount * COSTS.rpp200A,
            category: 'equipment',
        });
    }

    // ── UPS ──────────────────────────────────────────────────
    if (cfg.addUPS) {
        items.push({
            description: `UPS Module (${cfg.newUPSCapacityKW} kW)`,
            quantity: 1,
            unitCost: COSTS.upsModule800kw,
            total: COSTS.upsModule800kw,
            category: 'equipment',
        });
        items.push({
            description: 'UPS Commissioning & Integration',
            quantity: 1,
            unitCost: 15_000,
            total: 15_000,
            category: 'installation',
        });
    }

    // ── Breaker upgrades ─────────────────────────────────────
    if (cfg.breakerUpgradeA > 0) {
        const breakerCount = Math.max(1, Math.ceil(cfg.addRacks / 4));
        items.push({
            description: `Breaker Upgrade (→ ${cfg.breakerUpgradeA}A)`,
            quantity: breakerCount,
            unitCost: COSTS.breakerUpgrade,
            total: breakerCount * COSTS.breakerUpgrade,
            category: 'electrical',
        });
    }

    // ── Feeder cable ─────────────────────────────────────────
    if (cfg.addRacks > 8) {
        const avgRunM = 25; // average feeder run in meters
        items.push({
            description: `480V Feeder Cable (95mm² Cu, ~${avgRunM}m)`,
            quantity: avgRunM,
            unitCost: COSTS.feeder480V_perM,
            total: avgRunM * COSTS.feeder480V_perM,
            category: 'cabling',
        });
    }

    // ── Calculate totals ─────────────────────────────────────
    const totalCapEx = items.reduce((s, i) => s + i.total, 0);

    // Monthly OpEx
    const newKW = cfg.addRacks * cfg.addRackKW;
    const powerOpEx = newKW * COSTS.powerPerKWMonth;
    const maintOpEx = cfg.addRacks * COSTS.maintenancePerRack;
    const totalMonthlyOpEx = powerOpEx + maintOpEx;

    // Payback: assume $200/kW/mo revenue
    const monthlyRevenue = newKW * 200;
    const paybackMonths = monthlyRevenue > totalMonthlyOpEx
        ? Math.ceil(totalCapEx / (monthlyRevenue - totalMonthlyOpEx))
        : 999;

    return { totalCapEx, totalMonthlyOpEx, items, paybackMonths };
}

/**
 * Format a dollar amount.
 */
export function formatUSD(amount: number): string {
    if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(2)}M`;
    if (amount >= 1_000) return `$${(amount / 1_000).toFixed(1)}k`;
    return `$${amount.toFixed(0)}`;
}
