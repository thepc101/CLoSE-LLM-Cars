import fs from 'node:fs';
const rw = (f, fn) => {
  let s = fs.readFileSync(f, 'utf8');
  const out = fn(s);
  if (out === s) console.log('WARN no change', f);
  fs.writeFileSync(f, out, 'utf8');
};

// (b) terrain palette
rw('src/world/terrain.ts', (s) => {
  s = s.replace("let r = lerp(0.36, 0.25, moist * 0.6 + cn * 0.4);\n    let g = lerp(0.46, 0.42, moist * 0.7 + cn * 0.3);\n    let b = lerp(0.2, 0.2, cn);", "let r = lerp(0.42, 0.32, moist * 0.6 + cn * 0.4);\n    let g = lerp(0.54, 0.48, moist * 0.7 + cn * 0.3);\n    let b = lerp(0.25, 0.22, cn);");
  s = s.replace("r = lerp(r, 0.56, dry * 0.55);\n    g = lerp(g, 0.52, dry * 0.55);\n    b = lerp(b, 0.3, dry * 0.55);", "r = lerp(r, 0.68, dry * 0.5);\n    g = lerp(g, 0.62, dry * 0.5);\n    b = lerp(b, 0.38, dry * 0.5);");
  s = s.replace("r = lerp(r, 0.23, forest * 0.55);\n    g = lerp(g, 0.3, forest * 0.55);\n    b = lerp(b, 0.17, forest * 0.55);", "r = lerp(r, 0.30, forest * 0.5);\n    g = lerp(g, 0.41, forest * 0.5);\n    b = lerp(b, 0.23, forest * 0.5);");
  s = s.replace("const rr = lerp(0.42, 0.52, cn);\n    const rg = lerp(0.39, 0.47, cn);\n    const rb = lerp(0.35, 0.42, cn);", "const rr = lerp(0.53, 0.63, cn);\n    const rg = lerp(0.49, 0.59, cn);\n    const rb = lerp(0.44, 0.53, cn);");
  s = s.replace("r = lerp(r, 0.55, alpine * 0.6 * (1 - rockT * 0.4));\n    g = lerp(g, 0.53, alpine * 0.6 * (1 - rockT * 0.4));\n    b = lerp(b, 0.5, alpine * 0.6 * (1 - rockT * 0.4));", "r = lerp(r, 0.66, alpine * 0.6 * (1 - rockT * 0.4));\n    g = lerp(g, 0.64, alpine * 0.6 * (1 - rockT * 0.4));\n    b = lerp(b, 0.60, alpine * 0.6 * (1 - rockT * 0.4));");
  s = s.replace("r = lerp(r, 0.68, sandT);\n    g = lerp(g, 0.61, sandT);\n    b = lerp(b, 0.47, sandT);", "r = lerp(r, 0.80, sandT);\n    g = lerp(g, 0.72, sandT);\n    b = lerp(b, 0.56, sandT);");
  s = s.replace("r = lerp(r, 0.46, wetT * 0.6);\n    g = lerp(g, 0.42, wetT * 0.6);\n    b = lerp(b, 0.34, wetT * 0.6);", "r = lerp(r, 0.56, wetT * 0.6);\n    g = lerp(g, 0.51, wetT * 0.6);\n    b = lerp(b, 0.42, wetT * 0.6);");
  s = s.replace("r = lerp(r, 0.52, shoulder * 0.8);\n    g = lerp(g, 0.46, shoulder * 0.8);\n    b = lerp(b, 0.36, shoulder * 0.8);", "r = lerp(r, 0.63, shoulder * 0.8);\n    g = lerp(g, 0.56, shoulder * 0.8);\n    b = lerp(b, 0.44, shoulder * 0.8);");
  return s;
});

// (b2) terrain shader brightness + horizon ring sink
rw('src/world/terrainMesh.ts', (s) => {
  s = s.replace("diffuseColor.rgb *= 0.80 + 0.40 * tdet;", "diffuseColor.rgb *= 0.88 + 0.24 * tdet;");
  s = s.replace("float strata = k_noise(vec2(vWPos.y * 0.21 + tdet * 1.6, (vWPos.x + vWPos.z) * 0.035));\n        diffuseColor.rgb *= mix(1.0, 0.76 + 0.46 * strata, vMat.x);", "float strata = k_noise(vec2(vWPos.y * 0.21 + tdet * 1.6, (vWPos.x + vWPos.z) * 0.035));\n        diffuseColor.rgb *= mix(1.0, 0.86 + 0.28 * strata, vMat.x);");
  s = s.replace("const sink = 1 - smoothstep(1700, 3000, d);\n        y -= sink * 140;", "const sink = 1 - smoothstep(1680, 1950, d);\n        y -= sink * 170;");
  s = s.replace("const sink = 1 - smoothstep(1700, 3000, d);\n        const rock = smoothstep(0.34, 0.62, slope) * (1 - sink);", "const sink = 1 - smoothstep(1680, 1950, d);\n        const rock = smoothstep(0.34, 0.62, slope) * (1 - sink);");
  s = s.replace("private N = 64;\n  private size = 24000;", "private N = 96;\n  private size = 24000;");
  return s;
});

// (c) road palette
rw('src/world/roadMesh.ts', (s) => {
  s = s.replace("col = mix(sc(vec3(0.255, 0.27, 0.30)), sc(vec3(0.31, 0.325, 0.355)), grain);", "col = mix(sc(vec3(0.30, 0.315, 0.345)), sc(vec3(0.36, 0.375, 0.405)), grain);");
  s = s.replace("col = mix(col, sc(vec3(0.285, 0.295, 0.32)), patchN * 0.6);", "col = mix(col, sc(vec3(0.335, 0.35, 0.38)), patchN * 0.6);");
  s = s.replace("col *= mix(1.0, 0.62, wetEff);", "col *= mix(1.0, 0.72, wetEff);");
  return s;
});

// (d) grass tuning
rw('src/world/grass.ts', (s) => {
  s = s.replace("radius = 34;", "radius = 31;");
  s = s.replace("this.grassCap = 760;\n    this.flowerCap = 130;", "this.grassCap = 560;\n    this.flowerCap = 70;");
  s = s.replace("const sc = 0.85 + rng.float() * 0.55 + clump * 0.15;\n      const sy = (0.8 + rng.float() * 0.45) * sc;", "const sc = 0.78 + rng.float() * 0.42 + clump * 0.12;\n      const sy = (0.72 + rng.float() * 0.32) * sc;");
  s = s.replace("const v = 0.82 + rng.float() * 0.3;\n      gc[gn * 3] = v * (0.86 + dry * 0.24);\n      gc[gn * 3 + 1] = v * (0.9 + dry * 0.08);\n      gc[gn * 3 + 2] = v * (0.82 + (1 - dry) * 0.1);", "const v = 0.78 + rng.float() * 0.22;\n      gc[gn * 3] = v * (0.86 + dry * 0.18);\n      gc[gn * 3 + 1] = v * (0.9 + dry * 0.05);\n      gc[gn * 3 + 2] = v * (0.84 + (1 - dry) * 0.08);");
  return s;
});

// (e) weather: no petal confetti
rw('src/world/weather.ts', (s) => {
  s = s.replace(/    \/\/ petals \/ leaves by biome[\s\S]*?      cB\.multiplyScalar\(dark\);\n    \}/, "    // drifting petals were removed: keep the air calm and readable\n    this.petals.visible = false;");
  return s;
});

// (f) interior tuning + plates + camera fov
rw('src/car/vehicles.ts', (s) => {
  s = s.replace("    eyeY,\n    eyeZ,\n    dashZ: eyeZ + 0.82,\n    beltY: eyeY - 0.46,", "    eyeY,\n    eyeZ,\n    dashZ: eyeZ + 0.92,\n    beltY: eyeY - 0.45,");
  s = s.replace("const eyeY = (bMaxY - minY) * s - Math.max(0.3, 0.17 * hRaw * s);", "const eyeY = (bMaxY - minY) * s - Math.max(0.32, 0.155 * hRaw * s);");
  s = s.replace("const cabHalfW = halfW * 0.6;", "const cabHalfW = halfW * 0.6;");
  s = s.replace("intDark: std({ color: '#2c2f35', roughness: 0.86, emissive: '#15171b', emissiveIntensity: 1 }),", "intDark: std({ color: '#41454d', roughness: 0.86, emissive: '#2b2e34', emissiveIntensity: 1 }),");
  s = s.replace("intTan: std({ color: '#9a6c49', roughness: 0.8, emissive: '#2a1c12', emissiveIntensity: 1 }),", "intTan: std({ color: '#b07e57', roughness: 0.8, emissive: '#573a26', emissiveIntensity: 1 }),");
  s = s.replace("intLight: std({ color: '#c6c1b2', roughness: 0.86, emissive: '#34322d', emissiveIntensity: 1 }),", "intLight: std({ color: '#d8d3c5', roughness: 0.86, emissive: '#5c584f', emissiveIntensity: 1 }),");
  s = s.replace("intAccent: std({ color: '#d9d3c4', roughness: 0.62, metalness: 0.15, emissive: '#2b2926', emissiveIntensity: 1 }),", "intAccent: std({ color: '#e6e0d1', roughness: 0.62, metalness: 0.15, emissive: '#55514a', emissiveIntensity: 1 }),");
  s = s.replace("chrome: std({ color: '#dfe3e8', roughness: 0.18, metalness: 0.9, envMap, envMapIntensity: 1.1 }),", "chrome: std({ color: '#dfe3e8', roughness: 0.18, metalness: 0.9, envMap, envMapIntensity: 1.1, emissive: '#3a3d42', emissiveIntensity: 1 }),");
  s = s.replace("inn.box(0.085, len + 0.05, 0.1, [sx * (I.cabHalfW - 0.04), (I.beltY + I.roofY) / 2, dashZ - 0.12], intDark, [ang, 0, 0], 0.03);", "inn.box(0.062, len + 0.05, 0.085, [sx * (I.cabHalfW - 0.02), (I.beltY + I.roofY) / 2, dashZ - 0.1], intDark, [ang, 0, 0], 0.02);");
  s = s.replace("inn.box(I.cabHalfW * 2 - 0.08, 0.09, 0.12, [0, I.roofY - 0.085, dashZ - 0.28], intDark, [0, 0, 0], 0.03);", "inn.box(I.cabHalfW * 2 - 0.06, 0.07, 0.1, [0, I.roofY - 0.07, dashZ - 0.3], intDark, [0, 0, 0], 0.025);");
  s = s.replace("inn.box(0.25, 0.062, 0.035, [0, I.roofY - 0.165, dashZ - 0.33], intDark, [0, 0, 0], 0.02);\n    inn.box(0.225, 0.046, 0.012, [0, I.roofY - 0.165, dashZ - 0.351], mats.chrome, [0, 0, 0], 0.008);\n    inn.cyl(0.012, 0.012, 0.09, [0, I.roofY - 0.105, dashZ - 0.33], intDark, [0.4, 0, 0], 6);", "inn.box(0.2, 0.052, 0.03, [0, I.roofY - 0.15, dashZ - 0.36], intDark, [0, 0, 0], 0.018);\n    inn.box(0.18, 0.038, 0.012, [0, I.roofY - 0.15, dashZ - 0.378], mats.chrome, [0, 0, 0], 0.008);\n    inn.cyl(0.011, 0.011, 0.075, [0, I.roofY - 0.1, dashZ - 0.36], intDark, [0.4, 0, 0], 6);");
  s = s.replace("inn.box(0.3, 0.025, 0.13, [sx * 0.3, roofY - 0.135, cabFrontTopZ - 0.1], mats.intLight", "inn.box(0.3, 0.025, 0.13, [sx * 0.3, roofY - 0.135, cabFrontTopZ - 0.1], mats.intLight");
  s = s.replace("const dome = new THREE.PointLight(0xffe2c0, 0.55, 3.4, 1.5);", "const dome = new THREE.PointLight(0xffe2c0, 1.1, 3.6, 1.4);");
  return s;
});
rw('src/car/camera.ts', (s) => {
  s = s.replace("cam.fov = 68;\n      if (Math.abs(cam.fov - 68) > 0.01) {\n        cam.fov = 68;\n        cam.updateProjectionMatrix();\n      }", "cam.fov = 64;\n      if (Math.abs(cam.fov - 64) > 0.01) {\n        cam.fov = 64;\n        cam.updateProjectionMatrix();\n      }");
  return s;
});
console.log('patched');
