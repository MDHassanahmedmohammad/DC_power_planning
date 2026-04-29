const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'src', 'app', 'data', 'normalOpsData.ts');
let content = fs.readFileSync(filePath, 'utf8');

// Fix Transformers and UPS Cables to handle > 600A
content = content.replace(/(id: 'xfmr-[^}]+cableGaugeMM2: )\d+(\.?\d*)/g, '$1300');
content = content.replace(/(id: 'ups-[^}]+cableGaugeMM2: )\d+(\.?\d*)/g, '$1300');

// Fix Compute-009 breaker
content = content.replace(/(id: 'rack-d1-09', name: 'Compute-009', type: 'rack',\n\s+ratedCapacityKW: 14, currentLoadKW: 9\.6,\n\s+breakerRatingA: )30/g, '$140');

fs.writeFileSync(filePath, content, 'utf8');
console.log("Updated normalOpsData.ts for thick trunks");
