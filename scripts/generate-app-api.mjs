import fs from 'node:fs';
import path from 'node:path';

const API_KEY = process.env.GEMINI_AIZA_KEY;
if (!API_KEY) {
  console.error('Missing GEMINI_AIZA_KEY');
  process.exit(1);
}

const MODEL = 'gemini-4-neon';
const ROOT = '/home/antigravity/horror-0317';
const story = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/game/story-act1.json'), 'utf8'));

function stripFences(raw) {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/);
  return (match ? match[1] : trimmed).trim() + '\n';
}

async function callNeonText(prompt, maxOutputTokens = 16384) {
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

const write = (rel, content) => {
  const full = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  console.log(`  Wrote ${rel} (${content.length} chars)`);
};

const schemaSummary = `Esquema exacto de src/game/story-act1.json:
- title: string, subtitle: string
- bible: { logline: string, setting: string, rulesOfTheParasite: string[], actOutline: { act1, act2, act3, trueEndingCondition } }
- characters: Array<{ id: 'future_self' | 'parasite' | 'marta', displayName: string, phoneLabel: string, voice: string, role: string }>
- images: Array<{ id: string, filename: string, caption: string, exif: { time: string, device: string, location: string, note: string }, prompt: string }>
- audioClips: Array<{ id: string, speaker: 'future_self' | 'parasite' | 'marta', voice: string, style: string, fxProfile: 'clean_phone' | 'voice_note' | 'parasite_subtle' | 'parasite_glitch', text: string }>
- galleryItems: Array<{ id: string, imageId: string, title: string, timestamp: string, location: string, clueId: string, clueHint: string }>
- startNodeId: string
- nodes: Array<{
    id: string,
    appMode: 'lock' | 'call' | 'chat' | 'camera' | 'gallery' | 'video' | 'death' | 'cliffhanger',
    title: string,
    headerTime: string,
    batteryDelta: number,
    imageId: string | null,
    speakerId: 'future_self' | 'parasite' | 'marta' | null,
    audioClipId: string | null,
    checkpointId: string | null,
    countdownSeconds: number,
    timeoutNextId: string | null,
    messages: Array<{ from: 'marta' | 'parasite' | 'future_self' | 'system' | 'you', text: string, time: string, delayMs: number, audioClipId: string | null, imageId: string | null }>,
    bodyText: string,
    subtitle: string,
    choices: Array<{ id: string, label: string, sublabel?: string, nextId: string, batteryDelta: number, trustDelta: number, setFlag: string | null, danger: boolean }>
  }>`;

console.log('Generating Part A (4 files in parallel via gemini-4-neon)...');
const [typesTs, audioEngineTs, canvasFxTsx, mainTsx] = await Promise.all([
  callNeonText(`Devuelve SOLO el código TypeScript puro (sin explicación, sin markdown extra) para \`src/types.ts\` de «03:17».
Debe exportar las interfaces exactas del JSON + \`GameState\`:
${schemaSummary}
Además exporta \`GameState\`: { playerName: string, currentNodeId: string, battery: number, trust: number, deaths: number, flags: Record<string, boolean>, inspectedClues: string[], history: string[], muted: boolean, started: boolean }.
Usa \`strict: true\`.`, 4096),
  callNeonText(`Devuelve SOLO el código TypeScript puro (sin explicación) para \`src/game/audioEngine.ts\` de «03:17».
Requisitos (\`strict: true\`, \`noUnusedLocals: true\`, \`noUnusedParameters: true\`):
- Exporta \`const audioEngine = new AudioEngine()\` y el tipo \`FxProfile = 'clean_phone' | 'voice_note' | 'parasite_subtle' | 'parasite_glitch'\`.
- Métodos públicos:
  - \`unlock(): void\` (crea/reanuda \`AudioContext\`, inicia un hum seco muy sutil de casa de madrugada ~58Hz + aire filtrado sin música épica).
  - \`setMuted(muted: boolean): void\`, \`isMuted(): boolean\`.
  - \`preloadClip(clipId: string): Promise<void>\` (fetch \`/audio/\${clipId}.mp3\` -> Blob -> ObjectURL en cache Map; ignora errores).
  - \`playVoice(clipId: string, fxProfile: FxProfile, onEnded?: () => void): Promise<void>\` (usa Blob URL si existe, espera \`readyState >= 3\` / \`canplay\` con timeout 1200ms, fija \`currentTime = 0\`, \`preservesPitch = true\`, \`playbackRate = 1.0\`, enruta por Web Audio según \`fxProfile\`: \`clean_phone\` bandpass 300-3400Hz, \`voice_note\` cálido cercano, \`parasite_subtle\` eco micro-desfasado 28ms, \`parasite_glitch\` bandpass tenso + delay metálico 45ms + LFO; fallback limpio a HTMLAudioElement directo si \`createMediaElementSource\` falla).
  - \`stopVoice(): void\`.
  - \`playRing(): void\`, \`stopRing(): void\` (tono real de llamada en bucle).
  - \`playNotify(): void\`, \`playTap(): void\`, \`playCountdownTick(): void\`, \`playDeathGlitch(): void\`, \`playRewind(): void\`.
  - \`haptic(pattern: number | number[]): void\` (con guard seguro para \`navigator.vibrate\`).`, 8192),
  callNeonText(`Devuelve SOLO el código TSX puro (sin explicación) para \`src/components/CanvasFx.tsx\` de «03:17».
Props: \`{ mode: 'normal' | 'tension' | 'glitch' | 'death' | 'rewind' }\`.
Dibuja un \`<canvas>\` fijo \`pointer-events: none\` (dpr cap 1.5 para móvil) con grano fílmico nocturno muy sutil, scanlines VHS ligeras, y en modos \`glitch\`/\`death\`/\`rewind\` estática intensa, franjas de tracking VHS y desplazamiento cromático estilo *Bandersnatch*.
Strict TypeScript, sin variables sin usar.`, 4096),
  callNeonText(`Devuelve SOLO el código TSX puro (sin explicación) para \`src/main.tsx\` usando React 19 \`createRoot\`, \`StrictMode\`, importando \`./styles.css\` y \`App\` de \`./App\`.`, 1024),
]);

write('src/types.ts', typesTs);
write('src/game/audioEngine.ts', audioEngineTs);
write('src/components/CanvasFx.tsx', canvasFxTsx);
write('src/main.tsx', mainTsx);

console.log('Generating Part B (App.tsx + styles.css in parallel via gemini-4-neon)...');
const [appTsx, stylesCss] = await Promise.all([
  callNeonText(`Devuelve SOLO el código TSX puro (sin explicación) para \`src/App.tsx\` de **«03:17»** (thriller *Unhinged / Bandersnatch* mobile-first en tu propio móvil).

Usa exactamente estos imports y APIs ya generadas:
\`\`\`ts
// src/types.ts
${typesTs}

// src/game/audioEngine.ts (firmas)
${audioEngineTs.split('\n').filter((l) => /export|^\s+(unlock|setMuted|isMuted|preloadClip|playVoice|stopVoice|playRing|stopRing|playNotify|playTap|playCountdownTick|playDeathGlitch|playRewind|haptic)\(/.test(l)).join('\n')}
\`\`\`
\`story\` se importa con \`import storyData from './game/story-act1.json'\` y se castea a \`StoryData\` (\`const story = storyData as unknown as StoryData;\`).
Los modos presentes en \`story.nodes\` son: ${JSON.stringify([...new Set(story.nodes.map((n) => n.appMode))])}.

Requisitos obligatorios:
1. **Chasis mobile-first:** en móvil (\`<=520px\`) \`100dvh\` pantalla completa; en portátil (\`>520px\`) marco de smartphone 390×844 centrado sobre negro absoluto.
2. **Setup inicial («Configurando tu móvil…»):** pide solo tu nombre de pila (opcional, fallback \`"tú"\`), aviso de audio, botón **«Desbloquear»** que llama \`audioEngine.unlock()\`, \`audioEngine.playTap()\`, precarga todos los \`audioClips\` en segundo plano y arranca en \`story.startNodeId\`. Reemplaza \`{{NAME}}\` en todos los textos/títulos/mensajes.
3. **Barra de estado real:** hora real del dispositivo (actualizada cada 20s) + indicador de señal + **batería ficticia de supervivencia** (empieza en **84%**, baja con \`batteryDelta\`, rojo parpadeante si < 20%) + botón silencio (\`Volume2\`/\`VolumeX\`).
4. **Renderizado diegético para TODOS los \`appMode\`:**
   - \`lock\`: pantalla de bloqueo con imagen \`/images/\${img.filename}\`, hora gigante \`03:17\`, notificación push con el nombre, botón/acciones.
   - \`call\`: llamada entrante/activa, onda animada mientras suena \`Leda\`, subtítulo íntimo abajo, botones rojos/verdes de responder/colgar/decisión.
   - \`chat\`: burbujas reales tipo WhatsApp nocturno, aparición escalonada según \`delayMs\`, botones de reproducción de notas de voz (\`audioClipId\`), miniaturas de imágenes.
   - \`camera\`: visor de cámara con \`REC ● 03:17\`, retícula, efecto *handheld* (breathing), botón de flash/linterna táctil, decisiones urgentes abajo.
   - \`gallery\`: cuadrícula de \`story.galleryItems\`; al pulsar una foto se abre modal ampliado con metadatos **EXIF** (donde el jugador detecta la hora imposible y guarda \`clueId\` en \`inspectedClues\`).
   - \`video\`: reproductor found-footage con barra falsa de progreso, timestamp VHS, *handheld shake*, subtítulos de voz \`Leda\` y botones abajo.
   - \`death\`: **«SEÑAL PERDIDA»** con estática Canvas (\`mode="death"\`), contador \`Intento #N\`, vibración y botón **«Rebobinar al último cruce»** que activa \`mode="rewind"\` durante **900 ms** con \`audioEngine.playRewind()\` y regresa a \`checkpointId\`.
   - \`cliffhanger\`: cierre del **Acto I** con estadísticas (batería restante, muertes, pistas EXIF descubiertas, confianza) y botón para reiniciar.
5. **Decisiones con cuenta atrás corta (\`countdownSeconds > 0\`):** barra roja que se vacía, \`playCountdownTick()\` y vibración en los últimos 3s, navegación automática a \`timeoutNextId\` al llegar a 0.
6. **TypeScript estricto:** \`strict: true\`, \`noUnusedLocals: true\`, \`noUnusedParameters: true\`. Cero \`any\`. Usa iconos de \`lucide-react\`.`, 16384),
  callNeonText(`Devuelve SOLO el código CSS puro (sin explicación) para \`src/styles.css\` de **«03:17»** (iOS dark mode ultra-realista + estética Netflix Unhinged / Bandersnatch).
Asegúrate de estilizar con máxima calidad cinematográfica y mobile-first:
- Fondo negro absoluto \`#030305\`, \`body\` centrado en escritorio con chasis de móvil elegante (\`.phone-shell\` max 410px, height \`min(860px, 96dvh)\`, border-radius 40px, borde sutil, sombra profunda) y en móvil (\`<=520px\`) \`100vw x 100dvh\`, \`border-radius: 0\`, \`padding-top: env(safe-area-inset-top)\`, \`padding-bottom: env(safe-area-inset-bottom)\`.
- Tipografías: \`Inter\` para UI y \`IBM Plex Mono\` para horas/EXIF/REC/batería.
- Barra de estado (\`.status-bar\`), pantalla de configuración (\`.setup-screen\`), pantalla de bloqueo (\`.lock-screen\`), llamada (\`.call-screen\`), chat nocturno (\`.chat-screen\`, \`.bubble\`), visor de cámara (\`.camera-screen\`, \`.rec-dot\`, animación \`@keyframes handheld\`), galería (\`.gallery-grid\`, modal EXIF \`.exif-modal\`), vídeo found-footage (\`.video-screen\`), muerte/rebobinado VHS (\`.death-screen\`, \`.rewind-flash\`), cliffhanger (\`.cliffhanger-screen\`).
- Barra de cuenta atrás tensa (\`.countdown-bar\`), botones de decisión con acento rojo en \`.choice-btn.is-danger\`, ondas de audio (\`.voice-wave\`), animación de batería baja (\`.battery-low\`).
- Asegúrate de usar clases descriptivas estándar, muy buen contraste, transiciones suaves y cero desbordamientos en móvil.`, 12288),
]);

write('src/App.tsx', appTsx);
write('src/styles.css', stylesCss);
console.log('ALL 6 FILES GENERATED CLEANLY BY GEMINI-4-NEON!');
