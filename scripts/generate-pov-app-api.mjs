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

async function callNeon(prompt, maxOutputTokens = 32768) {
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.18,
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
  const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
  if (!raw.trim()) throw new Error('Empty response');
  return stripFences(raw);
}

const existingApp = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
const typesTs = fs.readFileSync(path.join(ROOT, 'src/types.ts'), 'utf8');

console.log('Calling gemini-4-neon to create src/App.tsx (3D POV + Phone UI) & src/pov.css...');
const [appCode, povCss] = await Promise.all([
  callNeon(`Eres arquitecto principal de Three.js / React Three Fiber / UI de terror cinematográfico.
Actualiza \`src/App.tsx\` de **«03:17»** para convertirlo en una experiencia **POV 3D en primera persona a tope de gráficos** que mantiene **100 % intacta** la lógica interactiva del móvil (\`story-act1.json\`, mensajes, llamadas, galería EXIF, cámara, vídeo, cuentas atrás, muertes, rebobinado VHS y los 14 audios \`Leda\`).

Componentes 3D que ya existen (usa exactamente estas firmas):
- \`import { Canvas } from '@react-three/fiber';\`
- \`import * as THREE from 'three';\`
- \`import { BedroomScene, type InteractableId } from './scene/BedroomScene';\`
- \`import { type CameraMode, type LookTarget } from './scene/CameraDirector';\`
- \`import { CanvasFx } from './components/CanvasFx';\` (props: \`{ mode: 'normal' | 'tension' | 'glitch' | 'death' | 'rewind' }\`)
- \`import { audioEngine } from './game/audioEngine';\` (métodos: \`unlock()\`, \`setMuted(bool)\`, \`isMuted()\`, \`preloadClip(id)\`, \`playVoice(id, fxProfile, onEnded?)\`, \`stopVoice()\`, \`playRing()\`, \`stopRing()\`, \`playNotify()\`, \`playTap()\`, \`playCountdownTick()\`, \`playDeathGlitch()\`, \`playRewind()\`, \`playDoorKnock(count?)\`, \`playSwitchClick()\`, \`playDoorCreak()\`, \`playPageTurn()\`, \`playHeartbeat()\`, \`haptic(pattern)\`).
- \`story\` desde \`./game/story-act1.json\`.

\`BedroomScene\` props exactas:
\`{ cameraMode, lookTarget, onLookTargetHandled, onCutsceneEnd, onInteract, onHover, lampOn, ceilingOn, blindsOpen, doorAngle, wardrobeOpen, phoneBuzzing, showSilhouette, lightsFlicker, tension, shakeIntensity }\`.

Types en \`src/types.ts\`:
${typesTs}

Requisitos de experiencia POV 3D (OBLIGATORIOS):
1. **Canvas 3D SIEMPRE vivo a pantalla completa** (\`position: fixed; inset: 0;\`):
   \`<Canvas shadows="percentage" dpr={[1, 2]} camera={{ fov: 56, near: 0.08, far: 45 }} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08, powerPreference: 'high-performance' }}>\`
   Dentro: \`<BedroomScene ... />\`.
2. **Pantalla inicial flotante sobre el dormitorio 3D iluminado** (\`cameraMode === 'title'\`):
   - Título minimalista \`03:17\`, subtítulo *"Dormitorio · Madrid"*, input de **nombre de pila** (fallback \`"tú"\`), botón **«Despertar»**.
   - Al pulsar: \`audioEngine.unlock()\`, \`audioEngine.playTap()\`, precarga todos los \`audioClips\`, arranca \`cameraMode = 'waking'\` (apertura de párpados en CSS fade-in de 1.8s + incorporarse en la cama mirando hacia el móvil que vibra!).
3. **Al terminar \`waking\` (\`onCutsceneEnd('waking')\`):**
   - Pasa a \`cameraMode = 'free'\`, enciende \`phoneBuzzing = true\`, suena \`audioEngine.playNotify()\`, muestra un aviso sutil arriba: *"Tu móvil está vibrando en la mesilla"*.
4. **Interacción física en la habitación 3D (\`onInteract\`):**
   - \`phone\`: hace **zoom cinemático** (\`cameraMode = 'phone'\`), \`phoneBuzzing = false\`, abre la UI diegética del móvil (reutilizando \`lock\`, \`call\`, \`chat\`, \`camera\`, \`gallery\` con EXIF, \`video\`, \`death\` con rebobinado VHS, \`cliffhanger\`, batería ficticia, hora real y **audios \`Leda\`**!). Incluye botón claro **«Mirar habitación»** (o tecla \`ESC\`) que devuelve a \`cameraMode = 'free'\`.
   - \`lamp\`: alterna \`lampOn\` + \`audioEngine.playSwitchClick()\`.
   - \`switch\`: alterna \`ceilingOn\` + \`audioEngine.playSwitchClick()\`.
   - \`blinds\`: alterna \`blindsOpen\` + feedback sutil.
   - \`book\`: \`audioEngine.playPageTurn()\` + abre un **overlay diegético de diario manuscrito** (puedes cerrarlo con un clic) y si es la primera vez dispara **Cinemática #1 (\`cutscene_knock\`)** 1.2s después de cerrarlo!
   - \`wardrobe\`: alterna \`wardrobeOpen\` + \`audioEngine.playDoorCreak()\`.
   - \`door\`: si nunca ocurrió \`knockDone\`, dispara **Cinemática #1 (\`cutscene_knock\`)**; si ya ocurrió \`knockDone\` y no ocurrió \`hallwayDone\`, dispara **Cinemática #2 (\`cutscene_hallway\`)**! Si ya ocurrieron ambas, da feedback inquietante (*"El pestillo tiembla desde el otro lado."*).
   - \`mirror\`: \`audioEngine.playHeartbeat()\` + pulso de \`tension\` + aviso *"No te quedes mirándolo."*
5. **Dos secuestros de cámara automáticos (el jugador pierde el control):**
   - **Cinemática #1 (\`cutscene_knock\`):** cierra el móvil si estaba abierto, \`cameraMode = 'cutscene_knock'\`, dispara **\`audioEngine.playDoorKnock(3)\`** + \`shakeIntensity = 0.08\` + badge rojo sutil **«SIN CONTROL»**, hace un leve \`doorAngle = 0.06\` + voice clip \`aud_09_parasite_peephole\` (o \`aud_01_intro_note\` si no existe) cuando termina vuelve a \`free\` y deja \`knockDone = true\`.
   - **Cinemática #2 (\`cutscene_hallway\`):** cierra el móvil si estaba abierto, \`cameraMode = 'cutscene_hallway'\`, \`lightsFlicker = true\`, apaga \`ceilingOn = false\`, abre la puerta lentamente (\`doorAngle = 0.58\`), activa \`showSilhouette = true\`, dispara \`audioEngine.playDoorCreak()\` + \`audioEngine.playHeartbeat()\` + clip \`aud_11_parasite_sync\`, sube \`tension = 0.95\`; al terminar vuelve a \`free\`, deja \`doorAngle = 0.22\`, \`lightsFlicker = false\`, \`hallwayDone = true\` y avisa *"Mira el móvil ahora."*.
   - Además, mientras avanza en el móvil: cuando el jugador entra por primera vez al nodo **3º** de la historia, dispara automáticamente \`cutscene_knock\` (si no ocurrió aún) para que el susto ocurra de forma orgánica estilo *Unhinged*!
6. **HUD minimalista POV (\`cameraMode === 'free'\`):**
   - Punto central sutil (crosshair) + etiqueta en español al hacer hover sobre cualquier objeto 3D (\`Móvil\`, \`Lámpara\`, \`Interruptor\`, \`Diario\`, \`Puerta\`, \`Persiana\`, \`Armario\`, \`Espejo\`).
   - Chips rápidos abajo-centro para mirar al instante (muy cómodo en portátil y móvil): \`Mesilla\`, \`Puerta\`, \`Ventana\`, \`Armario\`, y un botón destacado **\`Móvil\`** (con punto rojo pulsante si \`phoneBuzzing\`).
   - Botón superior derecho: silencio (\`Volume2\`/\`VolumeX\`), menú compacto para probar **\`Golpes puerta\`** / **\`Silueta pasillo\`** / **\`Reiniciar\`** (muy útil para el usuario que quiere probar las cinemáticas!).
7. **Estética limpia:** reutiliza las clases existentes de \`src/styles.css\` para el interior del móvil (\`.phone-overlay\`, \`.lock-screen\`, \`.call-screen\`, \`.chat-screen\`, \`.camera-screen\`, \`.gallery-grid\`, \`.exif-modal\`, \`.video-screen\`, \`.death-screen\`, \`.cliffhanger-screen\`, \`.countdown-bar\`, \`.choice-btn\`, etc.) y añade clases \`pov-*\` que estilaremos en \`src/pov.css\`.
8. **TypeScript estricto:** \`strict: true\`, \`noUnusedLocals: true\`, \`noUnusedParameters: true\`. Cero \`any\`.

Referencia del \`App.tsx\` anterior (para conservar exactamente la interpolación \`{{NAME}}\` y lógica de modos del móvil):
\`\`\`tsx
${existingApp.slice(0, 12000)}
\`\`\`

Devuelve SOLO el código TSX puro de \`src/App.tsx\`.`, 32768),
  callNeon(`Devuelve SOLO código CSS puro y COMPLETO (sin markdown fences, sin explicación) para \`src/pov.css\` de **«03:17 — Edición POV 3D»**.
Estiliza de forma cinematográfica, minimalista y elegante (vidrio oscuro muy sutil, IBM Plex Mono + Inter, rojo #ff2d3b, bordes rgba(255,255,255,0.14)):
- \`.pov-root\` (fixed inset 0, background #030305, overflow hidden)
- \`.pov-canvas-wrap\` (position fixed, inset 0, z-index 1)
- \`.pov-eyelids\` (capa de despertar cinemático que abre párpados con animación suave fade-out de 2.2s)
- \`.pov-title-overlay\` (flotando sobre el dormitorio 3D, gradient scrim suave, título \`03:17\` en grande, input de nombre minimalista y botón \`Despertar\`)
- \`.pov-topbar\` (esquina superior izquierda/derecha con indicador \`03:17\`, batería %, botón silencio y controles compactos)
- \`.pov-crosshair\` y \`.pov-hover-pill\` (punto central y etiqueta del objeto 3D bajo el cursor)
- \`.pov-hijack-banner\` (indicador rojo sutil \`SIN CONTROL\` durante las cinemáticas de cámara)
- \`.pov-toast\` (aviso diegético flotante en la parte superior central)
- \`.pov-dock\` (barra inferior compacta con chips \`Mesilla\`, \`Puerta\`, \`Ventana\`, \`Armario\` y botón principal \`Móvil\` con punto rojo pulsante \`.has-alert\`)
- \`.pov-phone-backdrop\` + \`.pov-phone-frame\` (cuando el jugador abre el móvil en 3D, muestra el chasis del teléfono centrado con entrada suave scale/fade y botón \`Mirar habitación\` arriba)
- \`.pov-diary-modal\` (hoja de diario manuscrito aged paper con botón cerrar)
- \`.pov-mini-menu\` (desplegable discreto superior derecho para probar las 2 cinemáticas o reiniciar)
Asegúrate de que en móvil (\`<= 600px\`) el teléfono ocupe pantalla completa y el dock inferior respete \`env(safe-area-inset-bottom)\`.`, 16384),
]);

fs.writeFileSync(path.join(ROOT, 'src/App.tsx'), appCode, 'utf8');
fs.writeFileSync(path.join(ROOT, 'src/pov.css'), povCss, 'utf8');

// Ensure main.tsx imports ./pov.css
const mainPath = path.join(ROOT, 'src/main.tsx');
let mainSrc = fs.readFileSync(mainPath, 'utf8');
if (!mainSrc.includes('./pov.css')) {
  mainSrc = mainSrc.replace('./styles.css', './styles.css";\nimport "./pov.css');
  // Safer replacement for single quotes
  if (!mainSrc.includes('./pov.css')) {
    mainSrc = mainSrc.replace("'./styles.css'", "'./styles.css';\nimport './pov.css'");
  }
  fs.writeFileSync(mainPath, mainSrc, 'utf8');
}

console.log(`SUCCESS: App.tsx (${appCode.length} chars) | pov.css (${povCss.length} chars)`);
