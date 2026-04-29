const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'src', 'app', 'data', 'normalOpsData.ts');
let content = fs.readFileSync(filePath, 'utf8');

// Fix Rack Breakers
content = content.replace(/ratedCapacityKW: 60, currentLoadKW: ([\d.]+), breakerRatingA: \d+/g, 'ratedCapacityKW: 60, currentLoadKW: $1, breakerRatingA: 200');
content = content.replace(/ratedCapacityKW: 42, currentLoadKW: ([\d.]+), breakerRatingA: \d+/g, 'ratedCapacityKW: 42, currentLoadKW: $1, breakerRatingA: 150');
content = content.replace(/ratedCapacityKW: 36, currentLoadKW: ([\d.]+), breakerRatingA: \d+/g, 'ratedCapacityKW: 36, currentLoadKW: $1, breakerRatingA: 125');
content = content.replace(/ratedCapacityKW: 18, currentLoadKW: ([\d.]+), breakerRatingA: \d+/g, 'ratedCapacityKW: 18, currentLoadKW: $1, breakerRatingA: 80');
content = content.replace(/ratedCapacityKW: 14, currentLoadKW: ([\d.]+), breakerRatingA: \d+/g, 'ratedCapacityKW: 14, currentLoadKW: $1, breakerRatingA: 60');
content = content.replace(/ratedCapacityKW: 10, currentLoadKW: ([\d.]+), breakerRatingA: \d+/g, 'ratedCapacityKW: 10, currentLoadKW: $1, breakerRatingA: 40');
content = content.replace(/ratedCapacityKW: 8, currentLoadKW: ([\d.]+), breakerRatingA: \d+/g, 'ratedCapacityKW: 8, currentLoadKW: $1, breakerRatingA: 40');

// Fix PDU Cables
content = content.replace(/(id: 'pdu-[^}]+cableGaugeMM2: )\d+(\.?\d*)/g, '$1250');
// Fix PDU Breakers
content = content.replace(/(id: 'pdu-[^}]+breakerRatingA: )\d+/g, '$1800');

// Fix RPP Cables
content = content.replace(/(id: 'rpp-[^}]+cableGaugeMM2: )\d+(\.?\d*)/g, '$1150');
// Fix RPP Breakers
content = content.replace(/(id: 'rpp-a[^}]+breakerRatingA: )\d+/g, '$1600');
content = content.replace(/(id: 'rpp-[bcd][^}]+breakerRatingA: )\d+/g, '$1400');

fs.writeFileSync(filePath, content, 'utf8');
console.log("Updated normalOpsData.ts");
