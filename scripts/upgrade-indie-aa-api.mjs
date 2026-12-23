import fs from 'node:fs';
import path from 'node:path';

const API_KEY = process.env.GEMINI_AIZA_KEY;
if (!API_KEY) {
  console.error('Missing GEMINI_AIZA_KEY');
  process.exit(1);
}

const MODEL = 'gemini-4-neon';
const ROOT = '/home/antigravity/horror-0317';

function stripFences(raw) {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/);
  return (match ? match[1] : trimmed).trim() + '\n';
}

async function callNeonText(prompt, maxOutputTokens = 24576) {
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.14, maxOutputTokens },
      }),
    }
  );
  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`HTTP ${resp.status}: ${err.slice(0, 400)}`);
  }
  const data = await resp.json();
  const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
  if (!raw.trim()) throw new Error('Empty text response');
  return stripFences(raw);
}

async function callNeonJSON(prompt, maxOutputTokens = 16384) {
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens,
          responseMimeType: 'application/json',
        },
      }),
    }
  );
  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`HTTP ${resp.status}: ${err.slice(0, 400)}`);
  }
  const data = await resp.json();
  const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
  if (!raw.trim()) throw new Error('Empty JSON response');
  return JSON.parse(raw);
}

async function upgradeTextures() {
  const src = fs.readFileSync(path.join(ROOT, 'src/scene/textures.ts'), 'utf8');
  const out = await callNeonText(`Upgrade \`src/scene/textures.ts\` to load the REAL CC0 Poly Haven 1K PBR textures we just downloaded into \`\${import.meta.env.BASE_URL}pbr/\`:
- \`wall_map.jpg\`, \`wall_normal.jpg\`, \`wall_rough.jpg\`
- \`wood_map.jpg\`, \`wood_normal.jpg\`, \`wood_rough.jpg\`
- \`floor_map.jpg\`, \`floor_normal.jpg\`, \`floor_rough.jpg\`
- \`tile_map.jpg\`, \`tile_normal.jpg\`, \`tile_rough.jpg\`
- \`linen_map.jpg\`, \`linen_normal.jpg\`, \`linen_rough.jpg\`

Return ONLY pure complete TypeScript (no markdown fences, no explanation):
- Keep ALL existing interface keys (\`wallMap\`, \`wallBump\`, \`wallRough\`, \`woodMap\`, \`woodBump\`, \`woodRough\`, \`floorMap\`, \`floorBump\`, \`floorRough\`, \`tileMap\`, \`tileBump\`, \`linenMap\`, \`linenBump\`, \`clockMap\`, \`phoneScreenMap\`, \`bookPageMap\`, \`framedArtMap\`, \`skyMap\`, \`dispose\`) so existing imports don't break!
- Note: assign the loaded \`*_normal.jpg\` (linear colorSpace, \`THREE.NoColorSpace\`) to \`wallNormal\`, \`woodNormal\`, \`floorNormal\`, \`tileNormal\`, \`linenNormal\` AND also add \`tileRough\` (make them all \`THREE.Texture\` on \`BedroomTextures\`).
- Keep \`wallBump\`, \`woodBump\`, \`floorBump\`, \`tileBump\`, \`linenBump\` pointing to the loaded textures (or roughness/normal) for backwards compatibility.
- Use \`THREE.TextureLoader\` with \`RepeatWrapping\`, \`anisotropy = 8\`, \`SRGBColorSpace\` ONLY on \`*_map.jpg\`, and \`NoColorSpace\` on \`*_normal.jpg\` and \`*_rough.jpg\`.
- Keep repeats sensible for a 4.6x5.2m bedroom: wall (3,2), wood (1,1), floor (3,3), tile (2,5), linen (2,2).
- Keep the crisp CanvasTexture generators for \`clockMap\`, \`phoneScreenMap\`, \`bookPageMap\`, \`framedArtMap\`, and \`skyMap\` verbatim from the current file.
- Dispose all textures cleanly in \`dispose()\`.
- Strict TypeScript (\`strict: true\`, \`noUnusedLocals: true\`, \`noUnusedParameters: true\`).

Current file:
${src}`, 16384);
  fs.writeFileSync(path.join(ROOT, 'src/scene/textures.ts'), out, 'utf8');
  console.log(`  [textures.ts] Upgraded (${out.length} chars)`);
}

async function upgradeCameraDirector() {
  const src = fs.readFileSync(path.join(ROOT, 'src/scene/CameraDirector.tsx'), 'utf8');
  const out = await callNeonText(`Upgrade \`src/scene/CameraDirector.tsx\` to add **FULL FREE WALKING** (WASD / Arrow keys + mobile virtual joystick prop) with smooth collision bounds for the Madrid bedroom & hallway!
Return ONLY pure complete TSX (no markdown fences, no explanation):
- Add optional props to \`CameraDirectorProps\`:
  - \`doorOpen?: boolean;\` (when \`true\`, player can walk straight through the doorway \`x: [-0.38..0.38], z: [-6.8..-2.25]\` into the hallway!)
  - \`moveInputRef?: { current: { x: number; y: number } };\` (normalized mobile virtual joystick vector: x = strafe -1..1, y = forward -1..1)
- Inside \`mode === 'free'\`:
  - Track \`KeyW\`, \`KeyA\`, \`KeyS\`, \`KeyD\`, \`ArrowUp\`, \`ArrowDown\`, \`ArrowLeft\`, \`ArrowRight\` on \`window\` (ignore when an \`<input>\` or \`<textarea>\` is focused!).
  - Combine keyboard + \`moveInputRef?.current\` and move the player's horizontal position (\`playerPosRef\`) along the camera's forward/right XZ plane at ~\`2.15 m/s\` with gentle walking head-bob (\`sin(walkPhase) * 0.032\`) when moving.
  - Keep eye height smoothly standing around \`1.56 m\` once the player starts walking away from the bed (initial seated/standing transition smoothly interpolated from \`[0, 1.38, 1.45]\`).
  - Clamp position cleanly inside:
    - Bedroom: \`x ∈ [-1.85, 1.85], z ∈ [-2.18, 2.05]\`
    - Avoid bed center (\`x ∈ [-0.88, 0.88], z ∈ [0.62, 2.25]\`) gently sliding around it once outside the bed zone.
    - When \`doorOpen\` is true and \`Math.abs(x) < 0.40 && z <= -2.18\`, allow walking into the hallway down to \`z >= -6.6, x ∈ [-0.45, 0.45]\`!
  - **CRITICAL:** Keep the \`setPointerCapture\` fix (only capture pointer AFTER dragging \`> 6px\` so clicks on the 3D phone & objects work 100% cleanly!).
  - **CRITICAL:** Keep ALL existing modes (\`title\`, \`waking\`, \`free\`, \`phone\`, \`cutscene_knock\`, \`cutscene_hallway\`) working smoothly. During \`cutscene_knock\` / \`cutscene_hallway\`, save the player's exact position and **return control seamlessly right where they stood**!
- Strict TypeScript (\`strict: true\`, \`noUnusedLocals: true\`, \`noUnusedParameters: true\`).

Current file:
${src}`, 24576);
  fs.writeFileSync(path.join(ROOT, 'src/scene/CameraDirector.tsx'), out, 'utf8');
  console.log(`  [CameraDirector.tsx] Upgraded (${out.length} chars)`);
}

async function patchBedroomScene() {
  const lines = fs.readFileSync(path.join(ROOT, 'src/scene/BedroomScene.tsx'), 'utf8').split('\n');
  const slice = (s, e) => lines.slice(s - 1, e).join('\n');
  const excerpt = [
    '=== IMPORTS ===\n' + slice(1, 20),
    '=== PROPS & CAMERA DIRECTOR ===\n' + slice(20, 48) + '\n...\n' + slice(368, 415),
    '=== HALLWAY FLOOR ===\n' + lines.filter((l, i) => i >= 540 && i <= 630 && /tileMap|hallway/i.test(l) || (i >= 550 && i <= 595)).join('\n'),
  ].join('\n\n').slice(0, 14000);

  const res = await callNeonJSON(`Apply surgical Indie AA upgrades to \`src/scene/BedroomScene.tsx\`:
1. Import \`MeshReflectorMaterial\` from \`@react-three/drei\`.
2. Add optional prop \`moveInputRef?: { current: { x: number; y: number } };\` to \`BedroomSceneProps\` and pass \`doorOpen={doorAngle > 0.2}\` and \`moveInputRef={moveInputRef}\` to \`<CameraDirector />\`.
3. Replace the \`<Environment resolution={256} frames={1}>...<Lightformer>...</Environment>\` block with the real CC0 Poly Haven HDRI:
   \`<Environment files={\`\${import.meta.env.BASE_URL}pbr/env_night.hdr\`} environmentIntensity={0.48} />\`
   (keeping \`ambientLight\`, \`hemisphereLight\`, and \`spotLight\` moonlight intact!).

Excerpts from \`src/scene/BedroomScene.tsx\`:
\`\`\`tsx
${excerpt}
\`\`\`

Return STRICT JSON:
{ "edits": [{ "find": "exact substring from excerpts", "replace": "replacement substring" }] }`, 12288);

  let src = fs.readFileSync(path.join(ROOT, 'src/scene/BedroomScene.tsx'), 'utf8');
  let ok = 0;
  for (const e of res.edits || []) {
    if (!e.find || !src.includes(e.find)) {
      console.warn(`  [BedroomScene.tsx] SKIP: ${JSON.stringify(e.find || '').slice(0, 80)}`);
      continue;
    }
    src = src.replace(e.find, () => e.replace);
    ok++;
  }
  fs.writeFileSync(path.join(ROOT, 'src/scene/BedroomScene.tsx'), src, 'utf8');
  console.log(`  [BedroomScene.tsx] Applied ${ok}/${(res.edits || []).length} edits`);
}

console.log('Running parallel Indie AA upgrades via gemini-4-neon...');
await Promise.all([upgradeTextures(), upgradeCameraDirector(), patchBedroomScene()]);
console.log('DONE!');
