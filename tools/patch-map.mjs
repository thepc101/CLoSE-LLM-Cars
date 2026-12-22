import fs from 'node:fs';
const rw = (f, fn) => {
  let s = fs.readFileSync(f, 'utf8');
  const out = fn(s);
  if (out === s) console.log('WARN no change', f);
  fs.writeFileSync(f, out, 'utf8');
};

rw('src/ui/ui.ts', (s) => {
  const start = s.indexOf('  /** Draw the road ribbon ahead');
  const end = s.indexOf('\n}\n\nfunction escapeAttr');
  if (start < 0 || end < 0) throw new Error('ui markers');
  const next = `  /** Draw the real road ribbon ahead. left/right are edge points [lateral, ahead] in metres. */
  drawRoadMap(left: Array<[number, number]>, right: Array<[number, number]>, carLat: number, landmarks: Array<[number, number]>): void {
    const c = this.hudRoad;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = 260;
    const H = 126;
    if (c.width !== W * dpr || c.height !== H * dpr) {
      c.width = W * dpr;
      c.height = H * dpr;
    }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (left.length < 2) return;
    const scale = 106 / 135; // pixels per metre, 135 m ahead fills the widget
    const cx = W / 2;
    const baseY = H - 12;
    const X = (lat: number): number => cx + Math.max(-52, Math.min(52, lat * scale));
    const Y = (ahead: number): number => baseY - Math.max(0, ahead) * scale;

    // ribbon polygon
    const trace = (): void => {
      g.beginPath();
      left.forEach((p, i) => {
        const x = X(p[0]);
        const y = Y(p[1]);
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      for (let i = right.length - 1; i >= 0; i--) g.lineTo(X(right[i][0]), Y(right[i][1]));
      g.closePath();
    };
    g.save();
    g.shadowColor = 'rgba(255,255,255,0.55)';
    g.shadowBlur = 12;
    g.fillStyle = 'rgba(250,250,248,0.9)';
    trace();
    g.fill();
    g.restore();
    // centre guide ticks
    g.strokeStyle = 'rgba(30,34,40,0.35)';
    g.lineWidth = 1;
    g.setLineDash([4, 6]);
    g.beginPath();
    for (let i = 0; i < left.length; i++) {
      const x = X((left[i][0] + right[i][0]) / 2);
      const y = Y((left[i][1] + right[i][1]) / 2);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    g.setLineDash([]);

    // landmarks: small dark pin with a white ring
    for (const [lat, ahead] of landmarks) {
      const x = X(lat);
      const y = Y(ahead);
      g.beginPath();
      g.arc(x, y, 3.2, 0, Math.PI * 2);
      g.fillStyle = 'rgba(22,25,30,0.92)';
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = 'rgba(255,255,255,0.95)';
      g.stroke();
    }

    // car marker (sits in its own lane)
    const px = X(carLat);
    const py = baseY;
    g.beginPath();
    g.arc(px, py, 4.4, 0, Math.PI * 2);
    g.fillStyle = 'rgba(20,23,28,0.95)';
    g.fill();
    g.beginPath();
    g.arc(px, py, 2.6, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,255,255,0.98)';
    g.fill();
  }`;
  return s.slice(0, start) + next + s.slice(end);
});

rw('src/game.ts', (s) => {
  const start = s.indexOf('  // ── HUD map');
  const end = s.indexOf('  // ── main loop');
  if (start < 0 || end < 0) throw new Error('game markers');
  const next = `  // ── HUD map ────────────────────────────────────────────────────────────────
  private updateHud(): void {
    const c = this.car;
    const st = c.status();
    this.ui.setHud(st.speedKmh, this.tripOdo);
    // build the real road ribbon ahead in the car's heading frame
    const cy = Math.cos(c.yaw);
    const sy = Math.sin(c.yaw);
    const s0 = clamp(c.arcS, 0, Math.max(0, this.road.lengthS - 150));
    const left: Array<[number, number]> = [];
    const right: Array<[number, number]> = [];
    let latShift = 0;
    let fwdShift = 0;
    for (let d = 0; d <= 132; d += 4) {
      const f = this.road.frameAt(s0 + d);
      const dx = f.x - c.pos.x;
      const dz = f.z - c.pos.z;
      const cx = -dx * cy + dz * sy;
      const fw = dx * sy + dz * cy;
      if (d === 0) {
        latShift = cx;
        fwdShift = fw;
      }
      const w = HALF_W + 0.35;
      const nl = { x: -f.nx, z: -f.nz };
      const xl = cx + (nl.x * cy + nl.z * sy) * w;
      const xr = cx - (nl.x * cy + nl.z * sy) * w;
      void nl;
      left.push([xl - latShift, fw - fwdShift]);
      right.push([xr - latShift, fw - fwdShift]);
    }
    const lms: Array<[number, number]> = [];
    for (const lm of this.scenery.landmarks) {
      if (lm.s < s0 - 4 || lm.s > s0 + 132) continue;
      const dx = lm.x - c.pos.x;
      const dz = lm.z - c.pos.z;
      const lat = -dx * cy + dz * sy - latShift;
      const ahead = dx * sy + dz * cy - fwdShift;
      if (ahead > 3 && ahead < 132) lms.push([lat, ahead]);
    }
    void _unusedRibbonProj;
    this.ui.drawRoadMap(left, right, -latShift, lms);
  }

`;
  return s.slice(0, start) + next + s.slice(end);
});
// add dummy to satisfy the replaced void reference
let gsrc = fs.readFileSync('src/game.ts', 'utf8');
gsrc = gsrc.replace('    void _unusedRibbonProj;\n', '');
fs.writeFileSync('src/game.ts', gsrc, 'utf8');
console.log('done');
