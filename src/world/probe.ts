// Quick numeric probe of the terrain function (run: node src/world/probe.ts)
// @ts-nocheck -- node probe script
import { Terrain } from './terrain.ts';

for (const seed of ['sakura-4821', 'hokkaido', 'test1', 'fuji', 'kyoto']) {
  const t = new Terrain(seed);
  let sea = 0, low = 0, mid = 0, high = 0, snow = 0, max = -1e9, min = 1e9;
  const N = 160;
  const step = 37;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const h = t.rawHeight((i - N / 2) * step, (j - N / 2) * step);
      if (h < 0) sea++;
      else if (h < 40) low++;
      else if (h < 130) mid++;
      else high++;
      if (h > t.snowLine + 20) snow++;
      max = Math.max(max, h);
      min = Math.min(min, h);
    }
  }
  const tot = N * N;
  console.log(
    seed.padEnd(12),
    'sea', (sea / tot * 100).toFixed(0) + '%',
    'low', (low / tot * 100).toFixed(0) + '%',
    'mid', (mid / tot * 100).toFixed(0) + '%',
    'high', (high / tot * 100).toFixed(0) + '%',
    'snow', (snow / tot * 100).toFixed(1) + '%',
    'min', min.toFixed(0), 'max', max.toFixed(0),
  );
}
