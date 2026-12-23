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
          temperature: 0.2,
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

const cameraPrompt = `Devuelve SOLO código TypeScript/TSX puro y COMPLETO (sin markdown extra, sin explicación) para \`src/scene/CameraDirector.tsx\` de un thriller de terror en primera persona en React Three Fiber (\`three@^0.187.0\`, \`@react-three/fiber@^9.8.2\`, \`strict: true\`, \`noUnusedLocals: true\`, \`noUnusedParameters: true\`).

Exporta:
- \`export type CameraMode = 'title' | 'waking' | 'free' | 'phone' | 'cutscene_knock' | 'cutscene_hallway';\`
- \`export type LookTarget = 'door' | 'nightstand' | 'window' | 'wardrobe' | null;\`
- \`export interface CameraDirectorProps { mode: CameraMode; lookTarget: LookTarget; onLookTargetHandled: () => void; onCutsceneEnd: (finishedMode: CameraMode) => void; shakeIntensity: number; }\`
- \`export function CameraDirector(props: CameraDirectorProps): null\`

Coordenadas del dormitorio español (1 unidad = 1m):
- Habitación: x [-2.3..2.3], z [-2.6..2.6], y [0..2.75].
- Ojos sentados en la cama: \`[0.0, 1.32, 1.65]\` mirando hacia la puerta (\`[0.0, 1.15, -2.55]\`).
- Mesilla izquierda con móvil 3D: \`[-1.12, 0.64, 1.18]\`.
- Puerta principal (al frente): \`[0.0, 1.05, -2.58]\`.
- Ventana con persiana (derecha): \`[2.24, 1.42, -0.22]\`.
- Armario entreabierto (izquierda): \`[-1.92, 1.25, -1.05]\`.

Comportamiento exacto en \`useFrame\` + \`useEffect\`:
1. \`title\`: cámara lenta respirando ligeramente desde \`[0.45, 1.45, 1.85]\` mirando hacia \`[-0.55, 0.92, -0.5]\`.
2. \`waking\` (duración 4.8s): empieza tumbado en \`[0.0, 0.92, 2.02]\` mirando arriba al gotelé/techo \`[0.25, 2.15, -0.4]\` con roll \`-0.08\`, se incorpora suavemente hacia \`[0.0, 1.32, 1.65]\`, mira un segundo la persiana y termina mirando el móvil brillante en \`[-1.12, 0.68, 1.18]\`; al acabar llama \`onCutsceneEnd('waking')\`.
3. \`free\`: rotación POV suave por arrastre de ratón o toque (\`pointerdown\`/\`pointermove\`/\`pointerup\` en \`gl.domElement\`), con yaw clamp \`[-2.05, 2.05]\`, pitch clamp \`[-0.78, 0.68]\`, inercia suave y ligera respiración senoidal. Si \`lookTarget\` cambia, interpola suavemente el ángulo hacia ese objeto y llama \`onLookTargetHandled()\`.
4. \`phone\`: zoom cinemático suave hacia \`[-0.86, 0.88, 1.40]\` mirando directamente al móvil \`[-1.12, 0.64, 1.18]\`.
5. \`cutscene_knock\` (duración 3.8s, sin control del jugador): giro brusco hacia la puerta \`[0.0, 1.12, -2.58]\` con micro-shake en los impactos y ligero *dolly zoom* hacia \`[0.0, 1.28, 1.18]\`; al terminar llama \`onCutsceneEnd('cutscene_knock')\`.
6. \`cutscene_hallway\` (duración 5.2s, sin control del jugador): se bloquea sobre la puerta entreabierta mirando a la silueta al fondo del pasillo \`[0.0, 1.22, -4.6]\`, avanza lentamente a \`[0.0, 1.26, 0.55]\` con tensión y ligero roll; al terminar llama \`onCutsceneEnd('cutscene_hallway')\`.
7. Suma \`shakeIntensity\` (decaimiento suave) en la posición para los golpes de puerta/sustos.

Importante: usa \`camera.rotation.order = 'YXZ'\` en modo libre y limpia todos los event listeners al desmontar.`;

const scenePrompt = `Devuelve SOLO código TypeScript/TSX puro y COMPLETO (sin markdown extra, sin explicación) para \`src/scene/BedroomScene.tsx\` de **«03:17»** (dormitorio español ultra-detallado + pasillo oscuro visible tras la puerta, a **TOPE de gráficos Three.js** para portátil/PC).

Imports reales ya existentes:
- \`import { createBedroomTextures } from './textures';\` (exports: \`wallMap, wallBump, wallRough, woodMap, woodBump, woodRough, floorMap, floorBump, floorRough, tileMap, tileBump, linenMap, linenBump, clockMap, phoneScreenMap, bookPageMap, framedArtMap, skyMap, dispose\`)
- \`import { AtmosphereFx } from './AtmosphereFx';\` (props: \`{ blindsOpen: boolean; tension: number }\`)
- \`import { CameraDirector, type CameraMode, type LookTarget } from './CameraDirector';\`
- \`import { Environment, Lightformer, ContactShadows } from '@react-three/drei';\`
- \`import { EffectComposer, Bloom, Vignette, Noise, ChromaticAberration, ToneMapping } from '@react-three/postprocessing';\`
- \`import { BlendFunction, ToneMappingMode } from 'postprocessing';\`
- \`import { useFrame, useThree } from '@react-three/fiber';\`
- \`import * as THREE from 'three';\`

Exporta:
\`\`\`ts
export type InteractableId = 'phone' | 'lamp' | 'switch' | 'book' | 'door' | 'blinds' | 'wardrobe' | 'mirror';
export interface BedroomSceneProps {
  cameraMode: CameraMode;
  lookTarget: LookTarget;
  onLookTargetHandled: () => void;
  onCutsceneEnd: (finishedMode: CameraMode) => void;
  onInteract: (id: InteractableId) => void;
  onHover: (id: InteractableId | null) => void;
  lampOn: boolean;
  ceilingOn: boolean;
  blindsOpen: boolean;
  doorAngle: number; // 0 = cerrada, >0 = entreabierta hacia el pasillo
  wardrobeOpen: boolean;
  phoneBuzzing: boolean;
  showSilhouette: boolean;
  lightsFlicker: boolean;
  tension: number; // 0..1
  shakeIntensity: number;
}
export function BedroomScene(props: BedroomSceneProps): React.JSX.Element
\`\`\`

Construye una escena **espectacular, realista y con sombras reales**:
1. **Arquitectura española (4.6 × 5.2 × 2.75 m):** suelo de parquet PBR oscuro con \`roughnessMap\`/\`bumpMap\`, 4 paredes con **gotelé procedural**, rodapiés de madera, moldura de techo, enchufe e **interruptor de pared** interactivo junto a la puerta (\`x: 0.68, y: 1.18, z: -2.56\`).
2. **Pasillo oscuro tras la puerta (\`z: -2.6 .. -7.6\`):** suelo de **azulejo hidráulico español**, paredes estrechas, luz fría tenue + piloto rojo lejano al fondo, y **silueta humana alta y pálida** (\`visible={showSilhouette}\`) que respira suavemente en la oscuridad.
3. **Cama principal (\`[0, 0, 1.55]\`):** somier y cabecero de nogal acolchado, colchón, sábana/edredón arrugado de lino PBR, manta doblada oscura y 2 almohadas mullidas.
4. **Mesilla izquierda (\`[-1.15, 0, 1.18]\`):** cajonera con tiradores metálicos, **lámpara de noche interactiva** (pantalla de tela emisiva + \`pointLight\` cálido \`castShadow\`), **despertador digital LED rojo \`03:17\`** (con bloom!), **vaso de agua cristalino** (\`MeshPhysicalMaterial\` con transmission/IOR), **diario/libro abierto interactivo** (\`bookPageMap\`) y el **móvil 3D interactivo** (\`[-1.12, 0.64, 1.18]\`) inclinado ligeramente con \`phoneScreenMap\` emisivo que vibra/pulsa cuando \`phoneBuzzing\` es true!
5. **Puerta de madera interactiva (\`x: 0, z: -2.58\`)**: bisagra en \`x: -0.48\`, gira suavemente hacia \`doorAngle\`, marco con moldura, picaporte metálico, cerradura y rendija inferior dejando pasar luz fría del pasillo.
6. **Ventana + persiana española (\`x: 2.26, y: 1.42, z: -0.22\`)**: fondo nocturno de Madrid (\`skyMap\`), lamas horizontales que suben/bajan suavemente según \`blindsOpen\`, radiador bajo la ventana y **\`spotLight\` de luz de luna fría (shadow-mapSize \`[2048, 2048]\`)** cruzando la cama.
7. **Lámpara de techo interactiva (\`[0, 2.68, -0.2]\`)**, **armario de madera entreabierto (\`[-1.92, 0, -1.05]\`)** con puerta interactiva que deja ver su interior negro, **espejo vertical en la pared izquierda (\`[-2.24, 1.42, 0.25]\`)** con marco metálico y cristal reflectante, **escritorio + silla + libros apilados** en la esquina delantera derecha, y **cuadro monocromo** (\`framedArtMap\`).
8. **Hover táctil/ratón:** usa \`onPointerOver\`/\`onPointerOut\`/\`onClick\` con \`e.stopPropagation()\` en los 8 objetos interactivos y cambia \`document.body.style.cursor\` con limpieza.
9. **Entorno PBR & Postprocesado al TOPE:**
   - \`<Environment resolution={256} frames={1}>\` con \`<Lightformer>\`s (luna fría derecha, lámpara cálida izquierda, halo frío pasillo).
   - \`<ContactShadows opacity={0.55} scale={8} blur={2.4} far={3} />\`.
   - \`<AtmosphereFx blindsOpen={blindsOpen} tension={tension} />\`.
   - \`<EffectComposer multisampling={4}>\` con \`<Bloom mipmapBlur luminanceThreshold={0.85} intensity={0.65} />\`, \`<ChromaticAberration blendFunction={BlendFunction.NORMAL} offset={new THREE.Vector2(...)} />\`, \`<Noise opacity={0.045} />\`, \`<Vignette eskil={false} offset={0.28} darkness={0.78} />\`, \`<ToneMapping mode={ToneMappingMode.ACES_FILMIC} />\`.
   - Parpadeo dramático de luces cuando \`lightsFlicker\` es true.
   - Usa \`THREE.PCFSoftShadowMap\` en el canvas padre (no hace falta crear Canvas aquí).

Asegúrate de usar \`strict: true\`, cero variables sin usar, \`dispose()\` de las texturas en \`useEffect\`, y TypeScript 100% limpio para \`three@^0.187.0\` + \`@react-three/postprocessing@^3.2.2\`.`;

console.log('Calling gemini-4-neon in parallel for CameraDirector.tsx & BedroomScene.tsx...');
const [camCode, sceneCode] = await Promise.all([
  callNeon(cameraPrompt, 32768),
  callNeon(scenePrompt, 32768),
]);

fs.writeFileSync(path.join(ROOT, 'src/scene/CameraDirector.tsx'), camCode, 'utf8');
fs.writeFileSync(path.join(ROOT, 'src/scene/BedroomScene.tsx'), sceneCode, 'utf8');
console.log(`SUCCESS: CameraDirector.tsx (${camCode.length} chars) | BedroomScene.tsx (${sceneCode.length} chars)`);
