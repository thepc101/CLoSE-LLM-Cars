// ASCII terrain map probe: node src/world/map.ts [seed] [step] [size]
// @ts-nocheck -- node probe script
import { Terrain } from './terrain.ts';

const seed = process.argv[2] ?? 'sakura-4821';
const step = Number(process.argv[3] ?? 120);
const size = Number(process.argv[4] ?? 56);
const t = new Terrain(seed);
let out = '';
for (let j = 0; j < size; j++) {
  let row = '';
  for (let i = 0; i < size; i++) {
    const x = (i - size / 2) * step;
    const z = (j - size / 2) * step;
    const h = t.rawHeight(x, z);
    let ch: string;
    if (h < 0) ch = '~';
    else if (h < 3) ch = '.';
    else if (h < 20) ch = ':';
    else if (h < 45) ch = '-';
    else if (h < 80) ch = '+';
    else if (h < 130) ch = '*';
    else if (h < 185) ch = '#';
    else ch = '^';
    row += ch;
  }
  out += row + '\n';
}
console.log(out);
