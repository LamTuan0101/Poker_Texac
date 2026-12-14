import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RANKS, SUITS } from './constants.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, '..', '..', 'public', 'assets', 'cards');
fs.mkdirSync(dir, { recursive: true });
const suitMeta = { S: ['♠', '#17212b'], H: ['♥', '#c62f3d'], D: ['♦', '#c62f3d'], C: ['♣', '#17212b'] };
const countMap = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10 };

function numberSymbolPositions(rank) {
  const n = Number(rank);
  if (n === 2) return [[50, 43], [50, 97]];
  if (n === 3) return [[50, 35], [50, 70], [50, 105]];
  if (n === 4) return [[34, 42], [66, 42], [34, 98], [66, 98]];
  if (n === 5) return [[34, 42], [66, 42], [50, 70], [34, 98], [66, 98]];
  if (n === 6) return [[34, 38], [66, 38], [34, 70], [66, 70], [34, 102], [66, 102]];
  if (n === 7) return [[34, 34], [66, 34], [50, 52], [34, 70], [66, 70], [34, 106], [66, 106]];
  if (n === 8) return [[34, 32], [66, 32], [50, 50], [34, 68], [66, 68], [50, 86], [34, 104], [66, 104]];
  if (n === 9) return [[34, 32], [66, 32], [34, 55], [66, 55], [50, 70], [34, 85], [66, 85], [34, 108], [66, 108]];
  if (n === 10) return [[34, 28], [66, 28], [50, 43], [34, 58], [66, 58], [34, 82], [66, 82], [50, 97], [34, 112], [66, 112]];
  return [];
}

for (const suit of SUITS) {
  const [symbol, color] = suitMeta[suit];
  for (const rank of RANKS) {
    const label = rank === 'T' ? '10' : rank;
    let body = '';
    if (/^[2-9]|^T/.test(rank)) {
      body = numberSymbolPositions(label).map(([x, y]) =>
        `<text x="${x}" y="${y}" font-size="${label === '10' ? 18 : 24}" text-anchor="middle" fill="${color}">${symbol}</text>`
      ).join('');
    } else if (rank === 'A') {
      body = `<text x="50" y="87" font-size="72" text-anchor="middle" fill="${color}" font-family="Georgia">${symbol}</text>`;
    } else {
      body = `<rect x="24" y="40" width="52" height="60" rx="26" fill="#e9ddbe" stroke="${color}" stroke-width="2"/>
        <circle cx="50" cy="57" r="10" fill="#f7ca73"/>
        <path d="M50 48l5 10-5 12-5-12z" fill="${color}"/>
        <text x="50" y="91" font-size="38" text-anchor="middle" fill="${color}" font-family="Georgia">${rank}</text>`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140">
      <rect x="1" y="1" width="98" height="138" rx="9" fill="#fffef9" stroke="#d8cfb7"/>
      <text x="10" y="25" font-size="22" font-weight="700" fill="${color}" font-family="Georgia">${label}</text>
      <text x="10" y="43" font-size="15" fill="${color}" font-family="Georgia">${symbol}</text>
      ${body}
      <g transform="rotate(180 50 70)">
        <text x="10" y="25" font-size="22" font-weight="700" fill="${color}" font-family="Georgia">${label}</text>
        <text x="10" y="43" font-size="15" fill="${color}" font-family="Georgia">${symbol}</text>
      </g>
    </svg>`;
    fs.writeFileSync(path.join(dir, `${rank}${suit}.svg`), svg);
  }
}

fs.writeFileSync(path.join(dir, 'back.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140">
  <rect x="1" y="1" width="98" height="138" rx="9" fill="#fff5d9" stroke="#b89b61"/>
  <rect x="7" y="7" width="86" height="126" rx="6" fill="#10243b" stroke="#cfad69" stroke-width="3"/>
  <pattern id="p" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <rect width="12" height="12" fill="#10243b"/><path d="M0 6h12" stroke="#d1ad69" stroke-width="2"/>
  </pattern><rect x="12" y="12" width="76" height="116" rx="4" fill="url(#p)" opacity=".8"/>
  <circle cx="50" cy="70" r="27" fill="#10243b" stroke="#e2c487" stroke-width="3"/>
  <text x="50" y="83" text-anchor="middle" font-size="42" fill="#f2cd83" font-family="Georgia">♠</text>
</svg>`);
