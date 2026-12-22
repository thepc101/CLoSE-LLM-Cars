import fs from 'node:fs';
const f = 'src/car/vehicles.ts';
let s = fs.readFileSync(f, 'utf8');
const rep = (a, b) => {
  if (!s.includes(a)) { console.log('MISS', a.slice(0, 60)); return; }
  s = s.replace(a, b);
};

// spec fields
rep(`  /** world scale applied to the source model */
  scale: number;`, `  /** world scale applied to the source model */
  scale: number;
  /** palette column that paints the body (rows 4-7 in Kenney's colormap) */
  paintCol: number;
  /** palette columns used for window glass (rows 8-11) */
  winCols: number[];`);
rep(`    file: 'suv',
    scale: 1.5,`, `    file: 'suv',
    scale: 1.5,
    paintCol: 7,
    winCols: [7],`);
rep(`    file: 'van',
    scale: 1.55,`, `    file: 'van',
    scale: 1.55,
    paintCol: 15,
    winCols: [7, 13],`);
rep(`    file: 'suv-luxury',
    scale: 1.58,`, `    file: 'suv-luxury',
    scale: 1.58,
    paintCol: 9,
    winCols: [7],`);

// paint texture with paint column
rep(`function paintTexture(hex: string): THREE.CanvasTexture {
  const cached = paintTexCache.get(hex);
  if (cached) return cached;`, `function paintTexture(hex: string, paintCol: number): THREE.CanvasTexture {
  const cacheKey = paintCol + ':' + hex;
  const cached = paintTexCache.get(cacheKey);
  if (cached) return cached;`);
const a = s.indexOf("  // Kenney's palette paints the body with the white swatch in column 13, rows 8-11.");
const b = s.indexOf("  // the tan swatch (columns 14-15 rows 8-11) paints exhaust / tow trim: make it dark charcoal");
if (a < 0 || b < 0) throw new Error('paint block markers');
s = s.slice(0, a) + `  // Each vehicle paints its body with one gradient column (rows 4-7).
  // Only that swatch is recoloured; glass, tyres, chrome and lights keep their palette colours.
  const x0 = Math.floor((c.width * paintCol) / 16);
  const x1 = Math.floor((c.width * (paintCol + 1)) / 16);
  const y0 = Math.floor((c.height * 4) / 16);
  const y1 = Math.floor((c.height * 8) / 16);
  let maxLum = 1;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * c.width + x) * 4;
      const lum = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      if (lum > maxLum) maxLum = lum;
    }
  }
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * c.width + x) * 4;
      const lum = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      const f = 0.5 + 0.52 * (lum / maxLum);
      d[i] = Math.min(255, pr * f);
      d[i + 1] = Math.min(255, pg * f);
      d[i + 2] = Math.min(255, pb * f);
    }
  }
` + s.slice(b);
rep(`  paintTexCache.set(hex, tex);`, `  paintTexCache.set(cacheKey, tex);`);

// window detection by columns
rep(`function splitWindowFaces(inst: THREE.Object3D, glassMat: THREE.Material): void {`, `function splitWindowFaces(inst: THREE.Object3D, glassMat: THREE.Material, winCols: number[]): void {`);
const c = s.indexOf("      // glass swatches in Kenney's palette: pale blue/purple gradients (top left),");
const d = s.indexOf("      return (cy <= 3 && cx <= 5) || (cx >= 6 && cx <= 11 && cy >= 8 && cy <= 11) || (cx >= 14 && cy >= 4 && cy <= 7);");
if (c < 0 || d < 0) throw new Error('win markers');
s = s.slice(0, c) + `      // window swatches: the grey-blue gradient columns (rows 8-11) of this vehicle model
      return winCols.includes(cx) && cy >= 8 && cy <= 11;
    };` + s.slice(d + "      return (cy <= 3 && cx <= 5) || (cx >= 6 && cx <= 11 && cy >= 8 && cy <= 11) || (cx >= 14 && cy >= 4 && cy <= 7);\n    };".length);
rep(`  splitWindowFaces(inst, mats.glass);`, `  splitWindowFaces(inst, mats.glass, spec.winCols);`);
rep(`  const tex = paintTexture(paintHex);`, `  const tex = paintTexture(paintHex, spec.paintCol);`);
rep(`export function setVehiclePaint(model: VehicleModel, paintHex: string): void {
  const tex = paintTexture(paintHex);`, `export function setVehiclePaint(model: VehicleModel, paintHex: string): void {
  const tex = paintTexture(paintHex, model.spec.paintCol);`);
fs.writeFileSync(f, s, 'utf8');
console.log('patched vehicles');
