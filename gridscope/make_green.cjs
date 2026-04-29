const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'src', 'app', 'data', 'normalOpsData.ts');
let content = fs.readFileSync(filePath, 'utf8');

// 1. Completely remove all manual phase imbalance flags and unbalanced allocations
content = content.replace(/,\s*phaseImbalance:\s*true/g, '');
content = content.replace(/phaseAllocation:\s*\[[\d\.\s,]+\]/g, 'phaseAllocation: [0.33, 0.33, 0.34]');

// 2. Safely lower all loads in the dataset to be ~50-65% utilized (well under 80% warning threshold)
// --- Racks ---
content = content.replace(/ratedCapacityKW: 60, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 60, currentLoadKW: 35');
content = content.replace(/ratedCapacityKW: 42, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 42, currentLoadKW: 25');
content = content.replace(/ratedCapacityKW: 36, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 36, currentLoadKW: 20');
content = content.replace(/ratedCapacityKW: 18, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 18, currentLoadKW: 10');
content = content.replace(/ratedCapacityKW: 14, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 14, currentLoadKW: 8');
content = content.replace(/ratedCapacityKW: 10, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 10, currentLoadKW: 5');
content = content.replace(/ratedCapacityKW: 8, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 8, currentLoadKW: 4');

// --- RPPs ---
content = content.replace(/ratedCapacityKW: 150, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 150, currentLoadKW: 95');
content = content.replace(/ratedCapacityKW: 120, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 120, currentLoadKW: 75');

// --- PDUs ---
content = content.replace(/ratedCapacityKW: 300, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 300, currentLoadKW: 190');

// --- UPS ---
content = content.replace(/ratedCapacityKW: 600, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 600, currentLoadKW: 380');

// --- Transformers & Utility ---
content = content.replace(/ratedCapacityKW: 2000, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 2000, currentLoadKW: 780');
content = content.replace(/ratedCapacityKW: 4000, currentLoadKW: [\d.]+/g, 'ratedCapacityKW: 4000, currentLoadKW: 1560');

fs.writeFileSync(filePath, content, 'utf8');
console.log("Updated normalOpsData.ts - fully greened out!");
