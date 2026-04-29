import { normalOpsComponents } from './src/app/data/normalOpsData';
import { propagatePhaseCurrents, evaluateConstraints } from './src/app/lib/electricalEngine';
import { enrichComponents } from './src/app/pages/UploadPage'; // Actually I'll just write my own enrich matching what's in UploadPage

const pfDefault = 0.95;

function enrich(components) {
    return components.map(c => ({
        ...c,
        powerFactor: c.powerFactor ?? (c.type === 'rack' ? 0.95 : c.type === 'ups' ? 0.99 : 0.98),
        preferredSource: c.preferredSource ?? (c.id.toUpperCase().includes('-A') ? 'A' : c.id.toUpperCase().includes('-B') ? 'B' : 'A'),
        phaseAllocation: c.phaseAllocation ?? (c.phaseImbalance
            ? [0.4, 0.35, 0.25]
            : [1 / 3, 1 / 3, 1 / 3]),
        efficiency: c.efficiency ?? (c.type === 'transformer' ? 0.985 : c.type === 'ups' ? 0.95 : c.type === 'pdu' ? 0.992 : 1.0),
        cableLengthM: c.cableLengthM ?? (c.type === 'rack' ? 5 : c.type === 'rpp' ? 12 : c.type === 'pdu' ? 20 : 30),
        cableGaugeMM2: c.cableGaugeMM2 ?? (c.type === 'rack' ? 16 : c.type === 'rpp' ? 50 : c.type === 'pdu' ? 95 : 150),
        cableMaterial: c.cableMaterial ?? 'Cu',
    }));
}

const enriched = enrich(normalOpsComponents);
const propagated = propagatePhaseCurrents(enriched);
const bottlenecks = evaluateConstraints(propagated);

console.log("Total components:", propagated.length);
console.log("Total bottlenecks:", bottlenecks.length);
bottlenecks.slice(0, 10).forEach(b => {
    console.log(`- ${b.severity} [${b.componentType}] ${b.componentName}: ${b.description}`);
});

const util1 = propagated.find(c => c.id === 'util-1');
console.log("Utility Feed currents:", util1?.phaseCurrents, "Breaker:", util1?.breakerRatingA);
