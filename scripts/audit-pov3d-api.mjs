import fs from 'node:fs';
import path from 'node:path';

const API_KEY = process.env.GEMINI_AIZA_KEY;
if (!API_KEY) {
  console.error('Missing GEMINI_AIZA_KEY');
  process.exit(1);
}

const MODEL = 'gemini-4-neon';
const ROOT = '/home/antigravity/horror-0317';
const ARTIFACT_DIR = '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5d07bfdf-5110-4aec-b40b-2686ecd3e5c9';

function read(rel, maxChars = 68000) {
  const s = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  return s.length > maxChars ? s.slice(0, maxChars) + '\n... [truncated]' : s;
}

async function callNeon(prompt, maxOutputTokens = 24576) {
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.15,
          maxOutputTokens,
        },
      }),
    }
  );
  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`HTTP ${resp.status}: ${err.slice(0, 400)}`);
  }
  const data = await resp.json();
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
  if (!text.trim()) throw new Error('Empty response');
  return text;
}

const bundle3D = [
  '## src/scene/AtmosphereFx.tsx\n```tsx\n' + read('src/scene/AtmosphereFx.tsx') + '\n```',
  '## src/scene/CameraDirector.tsx\n```tsx\n' + read('src/scene/CameraDirector.tsx') + '\n```',
  '## src/scene/textures.ts\n```ts\n' + read('src/scene/textures.ts') + '\n```',
  '## src/scene/BedroomScene.tsx\n```tsx\n' + read('src/scene/BedroomScene.tsx') + '\n```',
].join('\n\n');

const bundleApp = [
  '## src/game/audioEngine.ts\n```ts\n' + read('src/game/audioEngine.ts') + '\n```',
  '## src/App.tsx\n```tsx\n' + read('src/App.tsx') + '\n```',
  '## src/pov.css\n```css\n' + read('src/pov.css') + '\n```',
].join('\n\n');

console.log(`Bundle 3D: ${(Buffer.byteLength(bundle3D, 'utf8') / 1024).toFixed(1)} KB`);
console.log(`Bundle App: ${(Buffer.byteLength(bundleApp, 'utf8') / 1024).toFixed(1)} KB`);

const prompt3D = `Eres un auditor senior de Three.js 0.187, React Three Fiber 9.8, Postprocessing 6.39, GLSL y dirección de arte de terror en primera persona.

Audita el código 3D de **«03:17 v2 — Edición POV 3D Cinematográfico»** (solo lectura, NO inventes nada que no esté en el código). Redacta en español de España (es-ES), claro, técnico y accionable:

1. **Puntuación por área (1–10):** Arquitectura/detalle 3D, Iluminación/Sombras/PBR, Atmósfera/GLSL/Postprocesado, Cámaras y Cinemáticas (despertar + 2 secuestros), Interacción/Hitboxes/Rendimiento.
2. **Hallazgos priorizados (\`P0\` críticos, \`P1\` importantes, \`P2\` pulido)** con **archivo, línea aproximada o símbolo exacto, problema real y corrección concreta**.
   Revisa con lupa:
   - Orden de argumentos en \`smoothstep(edge0, edge1, x)\` en GLSL (\`AtmosphereFx.tsx\` — ¿algún \`smoothstep\` invertido?).
   - \`BedroomScene.tsx\`: ¿alguna oclusión, objeto flotando/atravesando otro, bisagra de puerta abriendo hacia el lado erróneo, luz de luna bloqueada por la pared/persiana, \`ContactShadows\` o \`Environment\` mal configurados, \`new THREE.Vector2()\` recreado en cada render dentro de \`ChromaticAberration\`, memory leaks de geometrías/materiales/texturas?
   - \`CameraDirector.tsx\`: ¿saltos bruscos al pasar entre \`waking\`, \`free\`, \`phone\`, \`cutscene_knock\` y \`cutscene_hallway\`? ¿El jugador puede ver fuera de la habitación o atravesar una pared? ¿Los \`lookTarget\` apuntan bien a cada objeto? ¿Funciona bien en ratón y táctil?
   - \`textures.ts\`: \`colorSpace\`, repeticiones, legibilidad de \`clockMap\`, \`phoneScreenMap\` y \`bookPageMap\`.
3. **Top 3 mejoras de impacto visual** para acercarlo aún más a un «acabado de sueño» AAA.

---
${bundle3D}`;

const promptApp = `Eres un auditor senior de React 19, TypeScript estricto, Web Audio API, narrativa interactiva y UX de terror mobile-first/escritorio.

Audita la capa de aplicación, audio y CSS de **«03:17 v2 — Edición POV 3D Cinematográfico»** (solo lectura, NO inventes nada que no esté en el código). Redacta en español de España (es-ES), claro, técnico y accionable:

1. **Puntuación por área (1–10):** Integración 3D ↔ Móvil, Audio/Web Audio/SFX/Leda, Lógica narrativa/Cinemáticas automáticas, UX/HUD/Responsive (` + '`pov.css`' + `), Rendimiento y Limpieza de efectos.
2. **Hallazgos priorizados (\`P0\` críticos, \`P1\` importantes, \`P2\` pulido)** con **archivo, símbolo/función exacta, problema real y corrección concreta**.
   Revisa con lupa:
   - Sincronización entre \`cameraMode\`, móvil abierto/cerrado, \`phoneBuzzing\`, diario abierto y los 2 secuestros de cámara (\`cutscene_knock\`, \`cutscene_hallway\`).
   - Posibles bugs de doble reproducción de audio, \`audioEngine.playVoice\` vs \`new Audio\` residual, memory leaks de \`setTimeout\`/\`setInterval\`, \`AudioContext\` sin desbloquear en móvil/Safari, \`{{NAME}}\` sin interpolar.
   - ¿El \`Countdown\`, las muertes y el **rebobinado VHS** funcionan limpiamente cuando el móvil está abierto sobre el 3D?
   - ¿Algún conflicto CSS, solapamiento en móvil/portátil, problema de z-index, o clases faltantes/huérfanas en \`pov.css\`?
3. **Top 3 mejoras de inmersión y terror** (rápidas y de alto impacto).

---
${bundleApp}`;

const [report3D, reportApp] = await Promise.all([
  callNeon(prompt3D, 24576),
  callNeon(promptApp, 24576),
]);

const combined = `# Auditoría Técnica API (\`gemini-4-neon\`) — \`03:17 v2 (POV 3D)\`

> Auditoría de **solo lectura** realizada íntegramente mediante la API sobre el commit \`c566707\` ([horror-0317](https://github.com/berpro-prod/horror-0317)). No se ha modificado ningún archivo del proyecto.

---

# Parte I — Escena 3D, Cámaras, PBR, GLSL y Postprocesado

${report3D}

---

# Parte II — Integración App, Audio/Leda, Narrativa y CSS/UX

${reportApp}
`;

const outPath = path.join(ARTIFACT_DIR, 'auditoria_0317_pov3d.md');
fs.writeFileSync(outPath, combined, 'utf8');
console.log(`SUCCESS: wrote ${outPath} (${combined.length} chars)`);
