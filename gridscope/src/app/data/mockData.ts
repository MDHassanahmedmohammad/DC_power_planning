// src/app/data/mockData.ts
import type { DcComponent } from '../lib/types';

export const mockComponents: DcComponent[] = [
    // ─── Utility
    {
        id: 'util-1', name: 'Utility Feed A', type: 'utility',
        ratedCapacityKW: 4000, currentLoadKW: 1960, utilizationPct: 49,
        breakerRatingA: 4800, voltageV: 11000, phases: 3,
        location: 'Main LV Room', childIds: ['xfmr-1', 'xfmr-2'],
        x: 400, y: 20,
    },

    // ─── Transformers
    {
        id: 'xfmr-1', name: 'Transformer T1', type: 'transformer',
        ratedCapacityKW: 2000, currentLoadKW: 1100, utilizationPct: 55,
        breakerRatingA: 2500, voltageV: 480, phases: 3,
        location: 'Main LV Room', parentId: 'util-1',
        childIds: ['ups-1a', 'ups-2a'], x: 200, y: 100,
    },
    {
        id: 'xfmr-2', name: 'Transformer T2', type: 'transformer',
        ratedCapacityKW: 2000, currentLoadKW: 860, utilizationPct: 43,
        breakerRatingA: 2500, voltageV: 480, phases: 3,
        location: 'Main LV Room', parentId: 'util-1',
        childIds: ['ups-1b', 'ups-2b'], x: 600, y: 100,
    },

    // ─── UPS Systems (Bus A)
    {
        id: 'ups-1a', name: 'UPS-1A (N+1)', type: 'ups',
        ratedCapacityKW: 800, currentLoadKW: 680, utilizationPct: 85,
        breakerRatingA: 1600, voltageV: 480, phases: 3,
        location: 'UPS Room A', parentId: 'xfmr-1',
        childIds: ['pdu-a1', 'pdu-a2'], x: 100, y: 200,
        thermalMarginPct: 15, phaseImbalance: true,
    },
    {
        id: 'ups-2a', name: 'UPS-2A (N+1)', type: 'ups',
        ratedCapacityKW: 800, currentLoadKW: 420, utilizationPct: 52.5,
        breakerRatingA: 1600, voltageV: 480, phases: 3,
        location: 'UPS Room A', parentId: 'xfmr-1',
        childIds: ['pdu-a3'], x: 300, y: 200,
        thermalMarginPct: 47.5,
    },

    // ─── UPS Systems (Bus B)
    {
        id: 'ups-1b', name: 'UPS-1B (2N)', type: 'ups',
        ratedCapacityKW: 800, currentLoadKW: 540, utilizationPct: 67.5,
        breakerRatingA: 1600, voltageV: 480, phases: 3,
        location: 'UPS Room B', parentId: 'xfmr-2',
        childIds: ['pdu-b1', 'pdu-b2'], x: 500, y: 200,
        thermalMarginPct: 32.5,
    },
    {
        id: 'ups-2b', name: 'UPS-2B (2N)', type: 'ups',
        ratedCapacityKW: 800, currentLoadKW: 320, utilizationPct: 40,
        breakerRatingA: 1600, voltageV: 480, phases: 3,
        location: 'UPS Room B', parentId: 'xfmr-2',
        childIds: ['pdu-b3'], x: 700, y: 200,
        thermalMarginPct: 60,
    },

    // ─── PDUs
    {
        id: 'pdu-a1', name: 'PDU-A1', type: 'pdu',
        ratedCapacityKW: 400, currentLoadKW: 370, utilizationPct: 92.5,
        breakerRatingA: 800, voltageV: 415, phases: 3,
        location: 'Hall A Row 1', parentId: 'ups-1a',
        childIds: ['rpp-a1-1', 'rpp-a1-2'], x: 50, y: 310,
        thermalMarginPct: 7.5, phaseImbalance: true,
    },
    {
        id: 'pdu-a2', name: 'PDU-A2', type: 'pdu',
        ratedCapacityKW: 400, currentLoadKW: 310, utilizationPct: 77.5,
        breakerRatingA: 800, voltageV: 415, phases: 3,
        location: 'Hall A Row 2', parentId: 'ups-1a',
        childIds: ['rpp-a2-1'], x: 150, y: 310,
        thermalMarginPct: 22.5,
    },
    {
        id: 'pdu-a3', name: 'PDU-A3', type: 'pdu',
        ratedCapacityKW: 400, currentLoadKW: 420, utilizationPct: 105,
        breakerRatingA: 800, voltageV: 415, phases: 3,
        location: 'Hall A Row 3', parentId: 'ups-2a',
        childIds: ['rpp-a3-1', 'rpp-a3-2'], x: 280, y: 310,
        thermalMarginPct: 0, phaseImbalance: true,
    },
    {
        id: 'pdu-b1', name: 'PDU-B1', type: 'pdu',
        ratedCapacityKW: 400, currentLoadKW: 270, utilizationPct: 67.5,
        breakerRatingA: 800, voltageV: 415, phases: 3,
        location: 'Hall B Row 1', parentId: 'ups-1b',
        childIds: ['rpp-b1-1'], x: 450, y: 310,
        thermalMarginPct: 32.5,
    },
    {
        id: 'pdu-b2', name: 'PDU-B2', type: 'pdu',
        ratedCapacityKW: 400, currentLoadKW: 270, utilizationPct: 67.5,
        breakerRatingA: 800, voltageV: 415, phases: 3,
        location: 'Hall B Row 2', parentId: 'ups-1b',
        childIds: ['rpp-b2-1'], x: 550, y: 310,
        thermalMarginPct: 32.5,
    },
    {
        id: 'pdu-b3', name: 'PDU-B3', type: 'pdu',
        ratedCapacityKW: 400, currentLoadKW: 320, utilizationPct: 80,
        breakerRatingA: 800, voltageV: 415, phases: 3,
        location: 'Hall B Row 3', parentId: 'ups-2b',
        childIds: ['rpp-b3-1'], x: 700, y: 310,
        thermalMarginPct: 20,
    },

    // ─── RPPs
    {
        id: 'rpp-a1-1', name: 'RPP-A1-01', type: 'rpp',
        ratedCapacityKW: 200, currentLoadKW: 185, utilizationPct: 92.5,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall A Row 1', parentId: 'pdu-a1',
        childIds: ['rack-a1-01', 'rack-a1-02', 'rack-a1-03'],
        x: 30, y: 410, thermalMarginPct: 7.5,
    },
    {
        id: 'rpp-a1-2', name: 'RPP-A1-02', type: 'rpp',
        ratedCapacityKW: 200, currentLoadKW: 185, utilizationPct: 92.5,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall A Row 1', parentId: 'pdu-a1',
        childIds: ['rack-a1-04', 'rack-a1-05'],
        x: 70, y: 410, thermalMarginPct: 7.5, phaseImbalance: true,
    },
    {
        id: 'rpp-a2-1', name: 'RPP-A2-01', type: 'rpp',
        ratedCapacityKW: 200, currentLoadKW: 155, utilizationPct: 77.5,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall A Row 2', parentId: 'pdu-a2',
        childIds: ['rack-a2-01', 'rack-a2-02', 'rack-a2-03'],
        x: 150, y: 410, thermalMarginPct: 22.5,
    },
    {
        id: 'rpp-a3-1', name: 'RPP-A3-01', type: 'rpp',
        ratedCapacityKW: 200, currentLoadKW: 195, utilizationPct: 97.5,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall A Row 3', parentId: 'pdu-a3',
        childIds: ['rack-a3-01', 'rack-a3-02'],
        x: 260, y: 410, thermalMarginPct: 2.5, phaseImbalance: true,
    },
    {
        id: 'rpp-a3-2', name: 'RPP-A3-02', type: 'rpp',
        ratedCapacityKW: 200, currentLoadKW: 225, utilizationPct: 112.5,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall A Row 3', parentId: 'pdu-a3',
        childIds: ['rack-a3-03', 'rack-a3-04', 'rack-a3-05'],
        x: 300, y: 410, thermalMarginPct: 0, phaseImbalance: true,
    },
    {
        id: 'rpp-b1-1', name: 'RPP-B1-01', type: 'rpp',
        ratedCapacityKW: 200, currentLoadKW: 270, utilizationPct: 67.5,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall B Row 1', parentId: 'pdu-b1',
        childIds: ['rack-b1-01', 'rack-b1-02', 'rack-b1-03'],
        x: 450, y: 410, thermalMarginPct: 32.5,
    },
    {
        id: 'rpp-b2-1', name: 'RPP-B2-01', type: 'rpp',
        ratedCapacityKW: 200, currentLoadKW: 270, utilizationPct: 67.5,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall B Row 2', parentId: 'pdu-b2',
        childIds: ['rack-b2-01', 'rack-b2-02'],
        x: 550, y: 410, thermalMarginPct: 32.5,
    },
    {
        id: 'rpp-b3-1', name: 'RPP-B3-01', type: 'rpp',
        ratedCapacityKW: 200, currentLoadKW: 320, utilizationPct: 80,
        breakerRatingA: 400, voltageV: 208, phases: 3,
        location: 'Hall B Row 3', parentId: 'pdu-b3',
        childIds: ['rack-b3-01', 'rack-b3-02', 'rack-b3-03'],
        x: 700, y: 410, thermalMarginPct: 20,
    },

    // ─── Racks (Hall A — high density AI)
    { id: 'rack-a1-01', name: 'Rack A1-01 (GPU)', type: 'rack', ratedCapacityKW: 60, currentLoadKW: 55, utilizationPct: 91.7, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall A Row 1 Col 1', parentId: 'rpp-a1-1', x: 10, y: 520, thermalMarginPct: 8.3, phaseImbalance: true },
    { id: 'rack-a1-02', name: 'Rack A1-02 (GPU)', type: 'rack', ratedCapacityKW: 60, currentLoadKW: 58, utilizationPct: 96.7, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall A Row 1 Col 2', parentId: 'rpp-a1-1', x: 20, y: 520, thermalMarginPct: 3.3 },
    { id: 'rack-a1-03', name: 'Rack A1-03 (GPU)', type: 'rack', ratedCapacityKW: 60, currentLoadKW: 72, utilizationPct: 100, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall A Row 1 Col 3', parentId: 'rpp-a1-1', x: 40, y: 520, thermalMarginPct: 0 },
    { id: 'rack-a1-04', name: 'Rack A1-04 (LLM)', type: 'rack', ratedCapacityKW: 50, currentLoadKW: 45, utilizationPct: 90, breakerRatingA: 50, voltageV: 208, phases: 3, location: 'Hall A Row 1 Col 4', parentId: 'rpp-a1-2', x: 60, y: 520, thermalMarginPct: 10 },
    { id: 'rack-a1-05', name: 'Rack A1-05 (LLM)', type: 'rack', ratedCapacityKW: 50, currentLoadKW: 48, utilizationPct: 96, breakerRatingA: 50, voltageV: 208, phases: 3, location: 'Hall A Row 1 Col 5', parentId: 'rpp-a1-2', x: 75, y: 520, thermalMarginPct: 4 },

    { id: 'rack-a2-01', name: 'Rack A2-01 (Web)', type: 'rack', ratedCapacityKW: 20, currentLoadKW: 14, utilizationPct: 70, breakerRatingA: 25, voltageV: 208, phases: 3, location: 'Hall A Row 2 Col 1', parentId: 'rpp-a2-1', x: 130, y: 520 },
    { id: 'rack-a2-02', name: 'Rack A2-02 (DB)', type: 'rack', ratedCapacityKW: 20, currentLoadKW: 15, utilizationPct: 75, breakerRatingA: 25, voltageV: 208, phases: 3, location: 'Hall A Row 2 Col 2', parentId: 'rpp-a2-1', x: 145, y: 520 },
    { id: 'rack-a2-03', name: 'Rack A2-03 (Stor)', type: 'rack', ratedCapacityKW: 20, currentLoadKW: 16, utilizationPct: 80, breakerRatingA: 25, voltageV: 208, phases: 3, location: 'Hall A Row 2 Col 3', parentId: 'rpp-a2-1', x: 160, y: 520 },

    { id: 'rack-a3-01', name: 'Rack A3-01 (AI)', type: 'rack', ratedCapacityKW: 60, currentLoadKW: 56, utilizationPct: 93.3, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall A Row 3 Col 1', parentId: 'rpp-a3-1', x: 250, y: 520, thermalMarginPct: 6.7 },
    { id: 'rack-a3-02', name: 'Rack A3-02 (AI)', type: 'rack', ratedCapacityKW: 60, currentLoadKW: 59, utilizationPct: 98.3, breakerRatingA: 60, voltageV: 208, phases: 3, location: 'Hall A Row 3 Col 2', parentId: 'rpp-a3-1', x: 265, y: 520, thermalMarginPct: 1.7 },
    { id: 'rack-a3-03', name: 'Rack A3-03 (HPC)', type: 'rack', ratedCapacityKW: 50, currentLoadKW: 49, utilizationPct: 98, breakerRatingA: 50, voltageV: 208, phases: 3, location: 'Hall A Row 3 Col 3', parentId: 'rpp-a3-2', x: 285, y: 520, thermalMarginPct: 2 },
    { id: 'rack-a3-04', name: 'Rack A3-04 (HPC)', type: 'rack', ratedCapacityKW: 50, currentLoadKW: 52, utilizationPct: 104, breakerRatingA: 50, voltageV: 208, phases: 3, location: 'Hall A Row 3 Col 4', parentId: 'rpp-a3-2', x: 300, y: 520 },
    { id: 'rack-a3-05', name: 'Rack A3-05 (HPC)', type: 'rack', ratedCapacityKW: 50, currentLoadKW: 47, utilizationPct: 94, breakerRatingA: 50, voltageV: 208, phases: 3, location: 'Hall A Row 3 Col 5', parentId: 'rpp-a3-2', x: 315, y: 520 },

    // ─── Racks (Hall B — standard density)
    { id: 'rack-b1-01', name: 'Rack B1-01', type: 'rack', ratedCapacityKW: 10, currentLoadKW: 7, utilizationPct: 70, breakerRatingA: 16, voltageV: 208, phases: 3, location: 'Hall B Row 1 Col 1', parentId: 'rpp-b1-1', x: 430, y: 520 },
    { id: 'rack-b1-02', name: 'Rack B1-02', type: 'rack', ratedCapacityKW: 10, currentLoadKW: 6, utilizationPct: 60, breakerRatingA: 16, voltageV: 208, phases: 3, location: 'Hall B Row 1 Col 2', parentId: 'rpp-b1-1', x: 445, y: 520 },
    { id: 'rack-b1-03', name: 'Rack B1-03', type: 'rack', ratedCapacityKW: 10, currentLoadKW: 5, utilizationPct: 50, breakerRatingA: 16, voltageV: 208, phases: 3, location: 'Hall B Row 1 Col 3', parentId: 'rpp-b1-1', x: 460, y: 520 },
    { id: 'rack-b2-01', name: 'Rack B2-01', type: 'rack', ratedCapacityKW: 10, currentLoadKW: 8, utilizationPct: 80, breakerRatingA: 16, voltageV: 208, phases: 3, location: 'Hall B Row 2 Col 1', parentId: 'rpp-b2-1', x: 535, y: 520 },
    { id: 'rack-b2-02', name: 'Rack B2-02', type: 'rack', ratedCapacityKW: 10, currentLoadKW: 7.5, utilizationPct: 75, breakerRatingA: 16, voltageV: 208, phases: 3, location: 'Hall B Row 2 Col 2', parentId: 'rpp-b2-1', x: 550, y: 520 },
    { id: 'rack-b3-01', name: 'Rack B3-01', type: 'rack', ratedCapacityKW: 15, currentLoadKW: 11, utilizationPct: 73.3, breakerRatingA: 20, voltageV: 208, phases: 3, location: 'Hall B Row 3 Col 1', parentId: 'rpp-b3-1', x: 680, y: 520 },
    { id: 'rack-b3-02', name: 'Rack B3-02', type: 'rack', ratedCapacityKW: 15, currentLoadKW: 12, utilizationPct: 80, breakerRatingA: 20, voltageV: 208, phases: 3, location: 'Hall B Row 3 Col 2', parentId: 'rpp-b3-1', x: 695, y: 520 },
    { id: 'rack-b3-03', name: 'Rack B3-03', type: 'rack', ratedCapacityKW: 15, currentLoadKW: 10, utilizationPct: 66.7, breakerRatingA: 20, voltageV: 208, phases: 3, location: 'Hall B Row 3 Col 3', parentId: 'rpp-b3-1', x: 710, y: 520 },
];

export const demoCSV = `id,name,type,ratedCapacityKW,currentLoadKW,utilizationPct,breakerRatingA,voltageV,phases,location,parentId
util-1,Utility Feed A,utility,4000,1960,49,4800,11000,3,Main LV Room,
xfmr-1,Transformer T1,transformer,2000,1100,55,2500,480,3,Main LV Room,util-1
ups-1a,UPS-1A (N+1),ups,800,680,85,1600,480,3,UPS Room A,xfmr-1
pdu-a1,PDU-A1,pdu,400,370,92.5,800,415,3,Hall A Row 1,ups-1a
rpp-a1-1,RPP-A1-01,rpp,200,185,92.5,400,208,3,Hall A Row 1,pdu-a1
rack-a1-01,Rack A1-01 (GPU),rack,60,55,91.7,60,208,3,Hall A Row 1 Col 1,rpp-a1-1`;

export const demoJSON = JSON.stringify(mockComponents.slice(0, 8), null, 2);
