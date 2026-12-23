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
        generationConfig: { temperature: 0.12, maxOutputTokens },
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

function applyEdits(relPath, edits) {
  const full = path.join(ROOT, relPath);
  let src = fs.readFileSync(full, 'utf8');
  let ok = 0;
  for (const e of edits || []) {
    if (!e.find || !src.includes(e.find)) {
      console.warn(`  [${relPath}] SKIP (not found): ${JSON.stringify(e.find || '').slice(0, 90)}`);
      continue;
    }
    src = src.replace(e.find, () => e.replace);
    ok++;
  }
  fs.writeFileSync(full, src, 'utf8');
  console.log(`  [${relPath}] Applied ${ok}/${(edits || []).length} edits`);
}

async function fixAtmosphere() {
  const src = fs.readFileSync(path.join(ROOT, 'src/scene/AtmosphereFx.tsx'), 'utf8');
  const out = await callNeonText(`Fix ALL audit bugs in \`src/scene/AtmosphereFx.tsx\` and return ONLY pure complete TSX (no markdown fences, no explanation):
1. Fix both inverted \`smoothstep(edge0, edge1, x)\` calls in GLSL:
   - \`float vert = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));\`
   - \`float horiz = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.8, 1.0, vUv.x));\`
2. Fix volumetric ray plane orientation so the moonlight beams slant diagonally FROM the right window (\`x = 2.24, y = 1.65\`) DOWN across the bedroom/bed (\`x = 0.0, y = 0.6\`) instead of lying parallel to the window wall. Use e.g. \`rotation={[0, 0, -0.52]}\` or appropriate XY/XYZ rotation with clean width/height so beams visibly cross the room!
3. Give BOTH \`<shaderMaterial>\` instances refs (\`rayMat1Ref\`, \`rayMat2Ref\`) and update \`uTime\` and \`uOpacity\` on BOTH in \`useFrame\` so the second beam is never frozen.
4. Keep \`strict: true\`, \`noUnusedLocals: true\`, \`noUnusedParameters: true\`.

Current file:
${src}`, 8192);
  fs.writeFileSync(path.join(ROOT, 'src/scene/AtmosphereFx.tsx'), out, 'utf8');
  console.log(`  [AtmosphereFx.tsx] Rewritten (${out.length} chars)`);
}

async function fixBedroomScene() {
  const lines = fs.readFileSync(path.join(ROOT, 'src/scene/BedroomScene.tsx'), 'utf8').split('\n');
  // Extract only the exact sections around doorHingeRef, window collider, and wardrobe interior
  const grab = (re, ctx = 14) => {
    const out = [];
    lines.forEach((l, i) => {
      if (re.test(l)) {
        const s = Math.max(0, i - ctx);
        const e = Math.min(lines.length - 1, i + ctx);
        out.push(`--- lines ${s + 1}-${e + 1} ---\n` + lines.slice(s, e + 1).join('\n'));
      }
    });
    return out.join('\n\n');
  };
  const excerpt = [
    grab(/doorHingeRef\.current\.rotation\.y/, 8),
    grab(/visible=\{false\}/, 8),
    grab(/0\.56,\s*2\.08,\s*1\.18/, 10),
  ].join('\n\n');

  const res = await callNeonJSON(`Apply ONLY these 3 surgical P0 fixes to \`src/scene/BedroomScene.tsx\`:
1. In \`useFrame\`, change the door hinge target angle from \`doorAngle\` to \`-doorAngle\` so the door opens inward into the bedroom (+Z) instead of clipping through the frame into the hallway (-Z).
2. On the invisible blinds collider mesh (\`visible={false}\`), remove \`visible={false}\` and set \`<meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />\` so \`THREE.Raycaster\` still hits it when the blinds are raised.
3. On the wardrobe interior black box (\`boxGeometry args={[0.56, 2.08, 1.18]}\`), add \`side={THREE.BackSide}\` to \`<meshBasicMaterial color="#020204" />\` so the hanging rod and coats inside remain visible.

Exact excerpts from \`src/scene/BedroomScene.tsx\`:
\`\`\`tsx
${excerpt}
\`\`\`

Return STRICT JSON:
{ "edits": [{ "find": "exact substring from excerpts", "replace": "replacement substring" }] }`, 8192);
  applyEdits('src/scene/BedroomScene.tsx', res.edits);
}

async function fixAudioEngine() {
  const src = fs.readFileSync(path.join(ROOT, 'src/game/audioEngine.ts'), 'utf8');
  const out = await callNeonText(`Fix ALL audit bugs in \`src/game/audioEngine.ts\` and return ONLY pure complete TypeScript (no markdown fences, no explanation):
1. All 5 horror foley SFX (\`playDoorKnock\`, \`playSwitchClick\`, \`playDoorCreak\`, \`playPageTurn\`, \`playHeartbeat\`) MUST call \`const ctx = this.ensureContext(); if (!ctx || !this.masterGain || this.muted) return;\` and connect their final gain node to \`this.masterGain\` (NOT \`ctx.destination\`). Lower \`playDoorKnock\` peak gain to ~0.6 so it doesn't clip.
2. Make \`playDoorKnock(count = 3)\` build its haptic pattern dynamically based on \`count\`.
3. In \`playVoice\`, call \`const ctx = this.ensureContext();\` SYNCHRONOUSLY at the very top of the method BEFORE any \`await\` (Safari/iOS autoplay fix). Also attach \`el.onerror\` and in the \`catch\` of \`el.play()\`, call \`if (this.voiceEl === el) this.stopVoice(); onEnded?.();\` so callers never hang in a playing state and \`voiceLfo\` never leaks.
4. Fix \`ringNodes\` memory leak: use \`Set<OscillatorNode>\` and remove/disconnect each oscillator inside \`osc.onended\`.
5. Deduplicate concurrent \`preloadClip\` calls with \`private preloadPromises = new Map<string, Promise<void>>()\`.
6. Keep ALL existing exports and public method signatures 100% unchanged. \`strict: true\`, \`noUnusedLocals: true\`, \`noUnusedParameters: true\`.

Current file:
${src}`, 16384);
  fs.writeFileSync(path.join(ROOT, 'src/game/audioEngine.ts'), out, 'utf8');
  console.log(`  [audioEngine.ts] Rewritten (${out.length} chars)`);
}

async function fixPovCss() {
  const css = fs.readFileSync(path.join(ROOT, 'src/pov.css'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  const usedPovClasses = [...new Set([...app.matchAll(/["'`]([^"'`]*pov-[a-z0-9-]+[^"'`]*)["'`]/g)].flatMap((m) => m[1].split(/\s+/)))].filter((c) => c.startsWith('pov-') || c === 'phone-frame').sort();
  const out = await callNeonText(`Fix ALL CSS audit issues in \`src/pov.css\` and return ONLY pure complete CSS (no markdown fences, no explanation):
1. Ensure EVERY single class actually used in \`src/App.tsx\` is styled cleanly with proper \`position: fixed\` / \`z-index\` ABOVE \`.pov-canvas-wrap\` (\`z-index: 1\`):
   Classes used in App.tsx: ${usedPovClasses.join(', ')}
   In particular make sure:
   - \`.pov-top-controls\`: fixed top-right, z-index 25, flex row gap 8px.
   - \`.pov-menu-wrap\`, \`.pov-menu-dropdown\`, \`.pov-menu-item\`: clean dark glass dropdown menu.
   - \`.pov-hijack-badge\`, \`.pov-hijack-dot\`: red pulsing SIN CONTROL pill fixed top-center, z-index 30.
   - \`.pov-notice\`: crisp top-center floating toast, z-index 28, pointer-events none.
   - \`.pov-quick-bar\`, \`.pov-chip\`, \`.pov-chip.is-phone\`, \`.pov-chip.is-buzzing\`, \`.pov-buzz-dot\`: fixed bottom-center pill dock respecting \`env(safe-area-inset-bottom)\`, z-index 24.
   - \`.pov-crosshair\`, \`.pov-crosshair.is-active\`, \`.pov-crosshair-dot\`, \`.pov-hover-label\`: crosshair centered fixed, hover label positioned cleanly below it with \`white-space: nowrap; transform: translateX(-50%)\`.
   - \`.pov-diary-overlay\`: fixed inset 0, z-index 40, dark backdrop blur, centered card; style \`.pov-diary-head\`, \`.pov-diary-time\`, \`.pov-diary-done\`.
   - \`.pov-phone-overlay\`: fixed inset 0, z-index 35, flex column centered, dark backdrop; \`.pov-phone-toolbar\` above \`.phone-frame\` (NOT overlapping the phone status bar on mobile!); \`.pov-look-room-btn\` clean pill button; \`.phone-frame\` max 400px x 820px (full width/flex-1 on \`<= 600px\`).
   - \`.pov-name-field\` flex column clean width; \`.pov-wake-btn\` inline-flex centered with gap 8px.
2. Move \`touch-action: none\` off \`.pov-root\` and put it ONLY on \`.pov-canvas-wrap\`. Set \`user-select: text; -webkit-user-select: text;\` on inputs and \`font-size: 16px\` on \`.pov-title-overlay input\` (prevents iOS auto-zoom).
3. Keep all existing polished styles for \`.pov-title-overlay\`, \`.pov-eyelids\`, etc. Clean, valid CSS with all braces closed.

Current \`src/pov.css\`:
${css}`, 24576);
  fs.writeFileSync(path.join(ROOT, 'src/pov.css'), out, 'utf8');
  console.log(`  [pov.css] Rewritten (${out.length} chars)`);
}

async function fixAppTsx() {
  const lines = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8').split('\n');
  const slice = (start, end) => lines.slice(start - 1, end).map((l, i) => `${start + i}: ${l}`).join('\n');
  const grepBlocks = (re, ctx = 6) => {
    const seen = new Set();
    lines.forEach((l, i) => {
      if (re.test(l)) {
        for (let j = Math.max(0, i - ctx); j <= Math.min(lines.length - 1, i + ctx); j++) seen.add(j);
      }
    });
    const sorted = [...seen].sort((a, b) => a - b);
    const out = [];
    let prev = -2;
    for (const idx of sorted) {
      if (idx > prev + 1) out.push('...');
      out.push(`${idx + 1}: ${lines[idx]}`);
      prev = idx;
    }
    return out.join('\n');
  };

  const excerpt = [
    '=== getImageSrc ===\n' + grepBlocks(/const getImageSrc|startsWith\("images\/"\)/, 4),
    '=== handleClosePhone / ESC / timers ===\n' + grepBlocks(/(handleClosePhone|autoKnockTimerRef|Escape|triggerKnockCutscene|triggerHallwayCutscene|handleRewind|handleInteract\()/, 5),
    '=== gallery / EXIF / alt ===\n' + grepBlocks(/(item\.title|selectedGallery\.title|alt=\{)/, 3),
    '=== haptic duplicates ===\n' + grepBlocks(/playDoorKnock|audioEngine\.haptic/, 2),
  ].join('\n\n').slice(0, 26000);

  const res = await callNeonJSON(`Apply ONLY these targeted, type-safe surgical fixes to \`src/App.tsx\` (exact \`find\` substring WITHOUT line numbers):
1. In \`getImageSrc\`: change \`return \`/\${img.filename}\`;\` to \`return \`\${import.meta.env.BASE_URL}\${img.filename}\`;\`.
2. In \`handleClosePhone\`: return early if \`isRewinding || currentNode.appMode === 'death'\` (same for \`ESC\` if it closes phone directly).
3. In \`useEffect\` for \`autoKnockTimerRef\`: add cleanup \`return () => { if (autoKnockTimerRef.current !== null) { window.clearTimeout(autoKnockTimerRef.current); autoKnockTimerRef.current = null; } };\`.
4. Wrap \`item.title\` and \`selectedGallery.title\` in \`t(...)\` where they appear uninterpolated in gallery/EXIF UI (including \`aria-label\` and \`alt\`).
5. Remove redundant \`audioEngine.haptic(...)\` calls immediately following \`audioEngine.playDoorKnock(...)\`.
6. When \`handleInteract('phone')\` opens the phone on a \`call\` node with no \`audioClipId\`, stop any leftover cutscene voice with \`audioEngine.stopVoice()\`.

Excerpts (line numbers shown for reference ONLY — do NOT include line numbers in \`find\` or \`replace\`!):
\`\`\`tsx
${excerpt}
\`\`\`

Return STRICT JSON:
{ "edits": [{ "find": "exact substring from src/App.tsx without line numbers", "replace": "replacement substring" }] }`, 12288);
  applyEdits('src/App.tsx', res.edits);
}

const args = process.argv.slice(2);
const group = args[0] || 'all';
if (group === 'all' || group === '3d') {
  console.log('=== Batch 1: AtmosphereFx.tsx, BedroomScene.tsx, audioEngine.ts ===');
  await Promise.all([fixAtmosphere(), fixBedroomScene(), fixAudioEngine()]);
}
if (group === 'all' || group === 'app') {
  console.log('=== Batch 2: pov.css, App.tsx ===');
  await Promise.all([fixPovCss(), fixAppTsx()]);
}
