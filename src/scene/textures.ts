import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

// Seeded deterministic PRNG for rich procedural grain
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BedroomTextures {
  wallMap: THREE.CanvasTexture;
  wallBump: THREE.CanvasTexture;
  wallRough: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  woodRough: THREE.CanvasTexture;
  floorMap: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  floorRough: THREE.CanvasTexture;
  tileMap: THREE.CanvasTexture;
  tileBump: THREE.CanvasTexture;
  linenMap: THREE.CanvasTexture;
  linenBump: THREE.CanvasTexture;
  clockMap: THREE.CanvasTexture;
  phoneScreenMap: THREE.CanvasTexture;
  bookPageMap: THREE.CanvasTexture;
  framedArtMap: THREE.CanvasTexture;
  skyMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createBedroomTextures(): BedroomTextures {
  const rand = mulberry32(31700);

  // 1. Spanish gotelé plaster wall (512px crisp relief)
  const [wc, wctx] = makeCanvas(512, 512);
  const [wbc, wbctx] = makeCanvas(512, 512);
  const [wrc, wrctx] = makeCanvas(512, 512);
  wctx.fillStyle = '#2d2c2b';
  wctx.fillRect(0, 0, 512, 512);
  wbctx.fillStyle = '#707070';
  wbctx.fillRect(0, 0, 512, 512);
  wrctx.fillStyle = '#e0e0e0';
  wrctx.fillRect(0, 0, 512, 512);

  // Subtle vertical dampness / shadow gradient blotches
  for (let i = 0; i < 48; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 30 + rand() * 90;
    const g = wctx.createRadialGradient(x, y, 4, x, y, r);
    const v = 34 + Math.floor(rand() * 20);
    g.addColorStop(0, `rgba(${v},${v - 1},${v - 3},0.18)`);
    g.addColorStop(1, 'rgba(45,44,43,0)');
    wctx.fillStyle = g;
    wctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Authentic gotelé stipple droplets
  for (let i = 0; i < 9500; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 0.8 + rand() * 2.2;
    const b = 105 + Math.floor(rand() * 145);
    wbctx.fillStyle = `rgba(${b},${b},${b},0.65)`;
    wbctx.beginPath();
    wbctx.arc(x, y, r, 0, Math.PI * 2);
    wbctx.fill();

    const tone = 38 + Math.floor(rand() * 18);
    wctx.fillStyle = `rgba(${tone},${tone - 1},${tone - 2},0.35)`;
    wctx.beginPath();
    wctx.arc(x, y, r * 0.9, 0, Math.PI * 2);
    wctx.fill();

    const rv = 195 + Math.floor(rand() * 55);
    wrctx.fillStyle = `rgba(${rv},${rv},${rv},0.45)`;
    wrctx.fillRect(x, y, r, r);
  }
  const wallMap = finalizeTexture(wc, 3, 2, true);
  const wallBump = finalizeTexture(wbc, 3, 2, false);
  const wallRough = finalizeTexture(wrc, 3, 2, false);

  // 2. Dark walnut wood grain
  const [wdc, wdctx] = makeCanvas(512, 512);
  const [wdbc, wdbctx] = makeCanvas(512, 512);
  const [wdrc, wdrctx] = makeCanvas(512, 512);
  wdctx.fillStyle = '#2d1f16';
  wdctx.fillRect(0, 0, 512, 512);
  wdbctx.fillStyle = '#808080';
  wdbctx.fillRect(0, 0, 512, 512);
  wdrctx.fillStyle = '#b0b0b0';
  wdrctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y++) {
    const wave = Math.sin(y * 0.045) * 0.5 + Math.sin(y * 0.17) * 0.3 + (rand() - 0.5) * 0.4;
    const base = 42 + Math.floor(wave * 16);
    wdctx.fillStyle = `rgba(${base + 10},${Math.max(12, base - 4)},${Math.max(8, base - 14)},0.65)`;
    wdctx.fillRect(0, y, 512, 1.5);
    const bv = 128 + Math.floor(wave * 42);
    wdbctx.fillStyle = `rgba(${bv},${bv},${bv},0.55)`;
    wdbctx.fillRect(0, y, 512, 1.5);
    const rv = 155 + Math.floor((rand() - 0.5) * 45);
    wdrctx.fillStyle = `rgba(${rv},${rv},${rv},0.4)`;
    wdrctx.fillRect(0, y, 512, 2);
  }
  // Fine horizontal pores
  for (let i = 0; i < 650; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const len = 18 + rand() * 90;
    wdctx.fillStyle = `rgba(18,11,7,${0.25 + rand() * 0.35})`;
    wdctx.fillRect(x, y, len, 1);
    wdbctx.fillStyle = 'rgba(55,55,55,0.45)';
    wdbctx.fillRect(x, y, len, 1);
  }
  const woodMap = finalizeTexture(wdc, 1, 1, true);
  const woodBump = finalizeTexture(wdbc, 1, 1, false);
  const woodRough = finalizeTexture(wdrc, 1, 1, false);

  // 3. Aged dark oak plank floor
  const [fc, fctx] = makeCanvas(1024, 1024);
  const [fbc, fbctx] = makeCanvas(1024, 1024);
  const [frc, frctx] = makeCanvas(1024, 1024);
  fctx.fillStyle = '#241a13';
  fctx.fillRect(0, 0, 1024, 1024);
  fbctx.fillStyle = '#808080';
  fbctx.fillRect(0, 0, 1024, 1024);
  frctx.fillStyle = '#858585';
  frctx.fillRect(0, 0, 1024, 1024);
  const planks = 8;
  const ph = 1024 / planks;
  for (let row = 0; row < planks; row++) {
    const y0 = row * ph;
    const shade = 28 + Math.floor(rand() * 20);
    fctx.fillStyle = `rgb(${shade + 12},${shade + 2},${Math.max(10, shade - 8)})`;
    fctx.fillRect(0, y0, 1024, ph - 3);
    // Plank grain
    for (let g = 0; g < 90; g++) {
      const gy = y0 + rand() * (ph - 4);
      const a = 0.08 + rand() * 0.16;
      fctx.fillStyle = rand() > 0.5 ? `rgba(12,7,4,${a})` : `rgba(88,62,42,${a * 0.7})`;
      fctx.fillRect(0, gy, 1024, 1 + rand() * 2);
      fbctx.fillStyle = `rgba(${100 + Math.floor(rand() * 60)},${100 + Math.floor(rand() * 60)},${100 + Math.floor(rand() * 60)},0.25)`;
      fbctx.fillRect(0, gy, 1024, 1.5);
    }
    // Roughness variation per plank
    const pr = 90 + Math.floor(rand() * 75);
    frctx.fillStyle = `rgb(${pr},${pr},${pr})`;
    frctx.fillRect(0, y0, 1024, ph - 3);
    // Vertical seam
    const seamX = ((row * 371 + 140) % 900) + 60;
    fctx.fillStyle = '#0d0907';
    fctx.fillRect(seamX, y0, 3, ph);
    fbctx.fillStyle = '#181818';
    fbctx.fillRect(seamX, y0, 4, ph);
    // Horizontal seam
    fctx.fillStyle = '#0b0806';
    fctx.fillRect(0, y0 + ph - 3, 1024, 3);
    fbctx.fillStyle = '#101010';
    fbctx.fillRect(0, y0 + ph - 4, 1024, 4);
  }
  const floorMap = finalizeTexture(fc, 3, 3, true);
  const floorBump = finalizeTexture(fbc, 3, 3, false);
  const floorRough = finalizeTexture(frc, 3, 3, false);

  // 4. Authentic Spanish hydraulic tile for the dark hallway
  const [tc, tctx] = makeCanvas(512, 512);
  const [tbc, tbctx] = makeCanvas(512, 512);
  tctx.fillStyle = '#3b3731';
  tctx.fillRect(0, 0, 512, 512);
  tbctx.fillStyle = '#b0b0b0';
  tbctx.fillRect(0, 0, 512, 512);
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      const ox = tx * 256;
      const oy = ty * 256;
      const cx = ox + 128;
      const cy = oy + 128;
      // Inner border
      tctx.strokeStyle = '#1d1b18';
      tctx.lineWidth = 10;
      tctx.strokeRect(ox + 16, oy + 16, 224, 224);
      // Diamond rosette
      tctx.fillStyle = '#534538';
      tctx.beginPath();
      tctx.moveTo(cx, oy + 32);
      tctx.lineTo(ox + 224, cy);
      tctx.lineTo(cx, oy + 224);
      tctx.lineTo(ox + 32, cy);
      tctx.closePath();
      tctx.fill();
      tctx.strokeStyle = '#25211c';
      tctx.lineWidth = 6;
      tctx.stroke();
      tctx.fillStyle = '#686259';
      tctx.beginPath();
      tctx.arc(cx, cy, 28, 0, Math.PI * 2);
      tctx.fill();
      // Grout
      tctx.strokeStyle = '#0f0e0c';
      tctx.lineWidth = 6;
      tctx.strokeRect(ox + 3, oy + 3, 250, 250);
      tbctx.strokeStyle = '#202020';
      tbctx.lineWidth = 8;
      tbctx.strokeRect(ox + 4, oy + 4, 248, 248);
    }
  }
  const tileMap = finalizeTexture(tc, 2, 5, true);
  const tileBump = finalizeTexture(tbc, 2, 5, false);

  // 5. Linen bedding weave
  const [lc, lctx] = makeCanvas(512, 512);
  const [lbc, lbctx] = makeCanvas(512, 512);
  lctx.fillStyle = '#8b8780';
  lctx.fillRect(0, 0, 512, 512);
  lbctx.fillStyle = '#808080';
  lbctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 512; i += 4) {
    lctx.fillStyle = i % 8 === 0 ? 'rgba(255,250,245,0.06)' : 'rgba(20,18,16,0.06)';
    lctx.fillRect(0, i, 512, 2);
    lctx.fillRect(i, 0, 2, 512);
    lbctx.fillStyle = i % 8 === 0 ? 'rgba(180,180,180,0.22)' : 'rgba(80,80,80,0.22)';
    lbctx.fillRect(0, i, 512, 2);
    lbctx.fillRect(i, 0, 2, 512);
  }
  // Soft crease clouds
  for (let i = 0; i < 24; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 40 + rand() * 80;
    const g = lctx.createRadialGradient(x, y, 2, x, y, r);
    const bright = rand() > 0.5;
    g.addColorStop(0, bright ? 'rgba(220,215,208,0.14)' : 'rgba(30,28,26,0.18)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    lctx.fillStyle = g;
    lctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const linenMap = finalizeTexture(lc, 2, 2, true);
  const linenBump = finalizeTexture(lbc, 2, 2, false);

  // 6. Glowing red LED alarm clock "03:17"
  const [cc, cctx] = makeCanvas(512, 256);
  cctx.fillStyle = '#070303';
  cctx.fillRect(0, 0, 512, 256);
  cctx.shadowColor = '#ff1a2a';
  cctx.shadowBlur = 24;
  cctx.fillStyle = '#ff2636';
  cctx.font = 'bold 148px "IBM Plex Mono", monospace';
  cctx.textAlign = 'center';
  cctx.textBaseline = 'middle';
  cctx.fillText('03:17', 256, 134);
  cctx.shadowBlur = 0;
  cctx.fillStyle = 'rgba(255,60,70,0.65)';
  cctx.font = '600 18px "IBM Plex Mono", monospace';
  cctx.fillText('ALARMA · NO PROGRAMADA', 256, 218);
  const clockMap = finalizeTexture(cc, 1, 1, true);
  clockMap.wrapS = THREE.ClampToEdgeWrapping;
  clockMap.wrapT = THREE.ClampToEdgeWrapping;

  // 7. 3D Smartphone glowing lock screen texture
  const [pc, pctx] = makeCanvas(512, 1024);
  const pg = pctx.createLinearGradient(0, 0, 0, 1024);
  pg.addColorStop(0, '#070a10');
  pg.addColorStop(0.55, '#0b0e16');
  pg.addColorStop(1, '#120608');
  pctx.fillStyle = pg;
  pctx.fillRect(0, 0, 512, 1024);
  pctx.fillStyle = '#ffffff';
  pctx.font = '600 132px "IBM Plex Mono", monospace';
  pctx.textAlign = 'center';
  pctx.fillText('03:17', 256, 260);
  pctx.fillStyle = 'rgba(255,255,255,0.62)';
  pctx.font = '500 28px Inter, sans-serif';
  pctx.fillText('Miércoles · 23 dic', 256, 316);
  // Notification card
  pctx.fillStyle = 'rgba(255,255,255,0.12)';
  pctx.strokeStyle = 'rgba(255,70,80,0.55)';
  pctx.lineWidth = 3;
  pctx.beginPath();
  pctx.roundRect(38, 430, 436, 175, 28);
  pctx.fill();
  pctx.stroke();
  pctx.textAlign = 'left';
  pctx.fillStyle = '#ff5460';
  pctx.font = '700 22px "IBM Plex Mono", monospace';
  pctx.fillText('NÚMERO PROPIO · AHORA', 66, 482);
  pctx.fillStyle = '#ffffff';
  pctx.font = '600 32px Inter, sans-serif';
  pctx.fillText('No abras la puerta.', 66, 532);
  pctx.fillStyle = 'rgba(255,255,255,0.72)';
  pctx.font = '400 24px Inter, sans-serif';
  pctx.fillText('Mira las notas de voz.', 66, 574);
  // Touch cue
  pctx.textAlign = 'center';
  pctx.fillStyle = 'rgba(255,255,255,0.55)';
  pctx.font = '500 22px "IBM Plex Mono", monospace';
  pctx.fillText('TOCA PARA DESBLOQUEAR', 256, 910);
  const phoneScreenMap = finalizeTexture(pc, 1, 1, true);
  phoneScreenMap.wrapS = THREE.ClampToEdgeWrapping;
  phoneScreenMap.wrapT = THREE.ClampToEdgeWrapping;

  // 8. Open diary / book page texture
  const [bc, bctx] = makeCanvas(512, 512);
  bctx.fillStyle = '#dfd5c0';
  bctx.fillRect(0, 0, 512, 512);
  // Subtle aged vignette
  const bg = bctx.createRadialGradient(256, 256, 90, 256, 256, 360);
  bg.addColorStop(0, 'rgba(235,226,204,0)');
  bg.addColorStop(1, 'rgba(110,92,68,0.45)');
  bctx.fillStyle = bg;
  bctx.fillRect(0, 0, 512, 512);
  // Lines
  bctx.strokeStyle = 'rgba(90,105,120,0.32)';
  bctx.lineWidth = 1.5;
  for (let y = 70; y < 480; y += 30) {
    bctx.beginPath();
    bctx.moveTo(34, y);
    bctx.lineTo(478, y);
    bctx.stroke();
  }
  bctx.fillStyle = '#1b1a18';
  bctx.font = 'italic 26px Georgia, serif';
  bctx.fillText('03:17 — No es un sueño.', 46, 96);
  bctx.font = 'italic 21px Georgia, serif';
  bctx.fillText('Si suena el móvil con tu', 46, 156);
  bctx.fillText('propio número, no respondas', 46, 186);
  bctx.fillText('mirando el espejo del baño.', 46, 216);
  bctx.fillStyle = '#8b1e24';
  bctx.font = 'italic bold 24px Georgia, serif';
  bctx.fillText('Va cuatro minutos delante.', 46, 276);
  bctx.fillText('Solo aprende tu voz si', 46, 306);
  bctx.fillText('escuchas el audio entero.', 46, 336);
  const bookPageMap = finalizeTexture(bc, 1, 1, true);
  bookPageMap.wrapS = THREE.ClampToEdgeWrapping;
  bookPageMap.wrapT = THREE.ClampToEdgeWrapping;

  // 9. Framed monochrome hallway art
  const [ac, actx] = makeCanvas(256, 320);
  actx.fillStyle = '#111317';
  actx.fillRect(0, 0, 256, 320);
  const ag = actx.createLinearGradient(0, 0, 0, 320);
  ag.addColorStop(0, '#2c323b');
  ag.addColorStop(1, '#08090b');
  actx.fillStyle = ag;
  actx.fillRect(24, 24, 208, 272);
  actx.fillStyle = '#090a0c';
  actx.fillRect(88, 66, 80, 190);
  actx.fillStyle = 'rgba(200,215,235,0.22)';
  actx.fillRect(92, 70, 8, 182);
  const framedArtMap = finalizeTexture(ac, 1, 1, true);
  framedArtMap.wrapS = THREE.ClampToEdgeWrapping;
  framedArtMap.wrapT = THREE.ClampToEdgeWrapping;

  // 10. Night sky outside window blinds
  const [sc, sctx] = makeCanvas(512, 512);
  const sg = sctx.createLinearGradient(0, 0, 0, 512);
  sg.addColorStop(0, '#070e1c');
  sg.addColorStop(0.55, '#10203a');
  sg.addColorStop(0.88, '#1b2638');
  sg.addColorStop(1, '#2d241c');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 512, 512);
  // Distant dim Madrid rooftops + amber sodium glow
  sctx.fillStyle = '#06080d';
  sctx.fillRect(0, 340, 110, 172);
  sctx.fillRect(105, 310, 95, 202);
  sctx.fillRect(198, 355, 130, 157);
  sctx.fillRect(320, 295, 192, 217);
  // Tiny distant apartment windows
  sctx.fillStyle = 'rgba(255,205,130,0.45)';
  for (let i = 0; i < 18; i++) {
    sctx.fillRect(18 + rand() * 470, 320 + rand() * 140, 6, 9);
  }
  const skyMap = finalizeTexture(sc, 1, 1, true);
  skyMap.wrapS = THREE.ClampToEdgeWrapping;
  skyMap.wrapT = THREE.ClampToEdgeWrapping;

  return {
    wallMap,
    wallBump,
    wallRough,
    woodMap,
    woodBump,
    woodRough,
    floorMap,
    floorBump,
    floorRough,
    tileMap,
    tileBump,
    linenMap,
    linenBump,
    clockMap,
    phoneScreenMap,
    bookPageMap,
    framedArtMap,
    skyMap,
    dispose: () => {
      [
        wallMap, wallBump, wallRough,
        woodMap, woodBump, woodRough,
        floorMap, floorBump, floorRough,
        tileMap, tileBump,
        linenMap, linenBump,
        clockMap, phoneScreenMap, bookPageMap, framedArtMap, skyMap,
      ].forEach((t) => t.dispose());
    },
  };
}
