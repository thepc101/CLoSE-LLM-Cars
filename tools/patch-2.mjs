import fs from 'node:fs';
const rw = (f, fn) => {
  let s = fs.readFileSync(f, 'utf8');
  const out = fn(s);
  if (out === s) console.log('WARN no change', f);
  fs.writeFileSync(f, out, 'utf8');
};

// 1) paint texture: only recolor the white paint swatch (column 13, rows 8-11)
rw('src/car/vehicles.ts', (s) => {
  const start = s.indexOf('  // Kenney\'s palette paints the body');
  const end = s.indexOf('  g.putImageData(id, 0, 0);');
  if (start < 0 || end < 0) throw new Error('paint markers');
  const next = `  // Kenney's palette paints the body with the white swatch in column 13, rows 8-11.
  // Only that swatch is recoloured; glass, tyres, chrome and lights keep their colours.
  const x0 = Math.floor((c.width * 13) / 16);
  const x1 = Math.floor((c.width * 14) / 16);
  const y0 = Math.floor((c.height * 8) / 16);
  const y1 = Math.floor((c.height * 12) / 16);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * c.width + x) * 4;
      const lum = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
      const f = 0.58 + 0.46 * lum;
      d[i] = Math.min(255, pr * f);
      d[i + 1] = Math.min(255, pg * f);
      d[i + 2] = Math.min(255, pb * f);
    }
  }
`;
  return s.slice(0, start) + next + s.slice(end);
});

// 2) remove photo mode from the UI
rw('src/ui/ui.ts', (s) => {
  s = s.replace(/\s*<button class="pause-btn" id="p-photo">photo mode<\/button>/, '');
  s = s.replace(/\s*<div id="photo-hint" class="hidden">[^<]*<\/div>/, '');
  s = s.replace("    this.root.querySelector('#p-photo')!.addEventListener('click', () => this.actions.photo());\n", '');
  s = s.replace("    this.photoHint = this.root.querySelector('#photo-hint')!;\n", '');
  s = s.replace("  private photoHint!: HTMLElement;\n", '');
  s = s.replace("  showPhotoHint(on: boolean): void {\n    this.photoHint.classList.toggle('hidden', !on);\n  }\n", "  showPhotoHint(_on: boolean): void {}\n");
  return s;
});

// 3) simplify settings copy (no text sludge)
rw('src/ui/ui.ts', (s) => {
  const a = s.indexOf("        <div class=\"settings-section\"><span>notes</span></div>");
  const b = s.indexOf("        <div class=\"settings-section\"><span>display</span></div>");
  if (a > 0 && b > a) {
    s = s.slice(0, a) + s.slice(b);
  }
  const c = s.indexOf("        <div class=\"keys-grid\">\n          <div class=\"k\">low</div>");
  const d = s.indexOf("      `;\n    } else if (this.settingsTab === 'audio')");
  if (c > 0 && d > c) s = s.slice(0, c) + s.slice(d);
  const e = s.indexOf("        <div class=\"keys-grid\">\n          <div class=\"k\">engine</div>");
  const f = s.indexOf("      `;\n    } else {\n      html = `\n        <div class=\"settings-section\"><span>driving</span></div>");
  if (e > 0 && f > e) s = s.slice(0, e) + s.slice(f);
  // controls tab: drop the camera/photo section, keep driving keys
  const g = s.indexOf("        <div class=\"settings-section\"><span>camera and photo</span></div>");
  const h = s.indexOf("      `;\n    }\n    this.settingsBody.innerHTML = html;");
  if (g > 0 && h > g) s = s.slice(0, g) + "        <div class=\"settings-section\"><span>view</span></div>\n        <div class=\"keys-grid\">\n          <div class=\"k\">c</div><div class=\"v\">Chase or cockpit view</div>\n          <div class=\"k\">mouse drag</div><div class=\"v\">Look around</div>\n          <div class=\"k\">esc</div><div class=\"v\">Pause menu</div>\n        </div>\n" + s.slice(h);
  return s;
});

// 4) main.ts: P no longer opens photo mode
rw('src/main.ts', (s) => {
  s = s.replace(/    case 'KeyP':[\s\S]*?      break;\n    case 'KeyC':/, "    case 'KeyC':");
  return s;
});
console.log('done');
