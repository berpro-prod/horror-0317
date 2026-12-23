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
  wallMap: THREE.Texture;
  wallNormal: THREE.Texture;
  wallBump: THREE.Texture;
  wallRough: THREE.Texture;
  woodMap: THREE.Texture;
  woodNormal: THREE.Texture;
  woodBump: THREE.Texture;
  woodRough: THREE.Texture;
  floorMap: THREE.Texture;
  floorNormal: THREE.Texture;
  floorBump: THREE.Texture;
  floorRough: THREE.Texture;
  tileMap: THREE.Texture;
  tileNormal: THREE.Texture;
  tileBump: THREE.Texture;
  tileRough: THREE.Texture;
  linenMap: THREE.Texture;
  linenNormal: THREE.Texture;
  linenBump: THREE.Texture;
  linenRough: THREE.Texture;
  clockMap: THREE.CanvasTexture;
  phoneScreenMap: THREE.CanvasTexture;
  bookPageMap: THREE.CanvasTexture;
  framedArtMap: THREE.CanvasTexture;
  skyMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createBedroomTextures(): BedroomTextures {
  const rand = mulberry32(31700);
  const pbrBase = `${import.meta.env.BASE_URL}pbr/`;
  const loader = new THREE.TextureLoader();

  const loadPbrTexture = (
    filename: string,
    repeatX: number,
    repeatY: number,
    isColor: boolean
  ): THREE.Texture => {
    const tex = loader.load(`${pbrBase}${filename}`);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return tex;
  };

  // 1. Plaster wall PBR (CC0 Poly Haven 1K)
  const wallMap = loadPbrTexture('wall_map.jpg', 3, 2, true);
  const wallNormal = loadPbrTexture('wall_normal.jpg', 3, 2, false);
  const wallRough = loadPbrTexture('wall_rough.jpg', 3, 2, false);
  const wallBump = wallRough;

  // 2. Dark walnut wood PBR (CC0 Poly Haven 1K)
  const woodMap = loadPbrTexture('wood_map.jpg', 1, 1, true);
  const woodNormal = loadPbrTexture('wood_normal.jpg', 1, 1, false);
  const woodRough = loadPbrTexture('wood_rough.jpg', 1, 1, false);
  const woodBump = woodRough;

  // 3. Aged dark oak plank floor PBR (CC0 Poly Haven 1K)
  const floorMap = loadPbrTexture('floor_map.jpg', 3, 3, true);
  const floorNormal = loadPbrTexture('floor_normal.jpg', 3, 3, false);
  const floorRough = loadPbrTexture('floor_rough.jpg', 3, 3, false);
  const floorBump = floorRough;

  // 4. Hallway tile PBR (CC0 Poly Haven 1K)
  const tileMap = loadPbrTexture('tile_map.jpg', 2, 5, true);
  const tileNormal = loadPbrTexture('tile_normal.jpg', 2, 5, false);
  const tileRough = loadPbrTexture('tile_rough.jpg', 2, 5, false);
  const tileBump = tileRough;

  // 5. Linen bedding weave PBR (CC0 Poly Haven 1K)
  const linenMap = loadPbrTexture('linen_map.jpg', 2, 2, true);
  const linenNormal = loadPbrTexture('linen_normal.jpg', 2, 2, false);
  const linenRough = loadPbrTexture('linen_rough.jpg', 2, 2, false);
  const linenBump = linenRough;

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

  const uniqueTextures = new Set<THREE.Texture>([
    wallMap,
    wallNormal,
    wallRough,
    woodMap,
    woodNormal,
    woodRough,
    floorMap,
    floorNormal,
    floorRough,
    tileMap,
    tileNormal,
    tileRough,
    linenMap,
    linenNormal,
    linenRough,
    clockMap,
    phoneScreenMap,
    bookPageMap,
    framedArtMap,
    skyMap,
  ]);

  return {
    wallMap,
    wallNormal,
    wallBump,
    wallRough,
    woodMap,
    woodNormal,
    woodBump,
    woodRough,
    floorMap,
    floorNormal,
    floorBump,
    floorRough,
    tileMap,
    tileNormal,
    tileBump,
    tileRough,
    linenMap,
    linenNormal,
    linenBump,
    linenRough,
    clockMap,
    phoneScreenMap,
    bookPageMap,
    framedArtMap,
    skyMap,
    dispose: () => {
      uniqueTextures.forEach((t) => t.dispose());
    },
  };
}
