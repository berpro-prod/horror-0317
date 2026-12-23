import fs from 'node:fs';
import path from 'node:path';

const API_KEY = process.env.GEMINI_AIZA_KEY;
if (!API_KEY) {
  console.error('Missing GEMINI_AIZA_KEY');
  process.exit(1);
}

const MODEL = 'gemini-4-neon';
const OUT_DIR = '/home/antigravity/horror-0317';

async function callNeonJSON(prompt, maxOutputTokens = 16384, temperature = 0.65) {
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature,
          maxOutputTokens,
          responseMimeType: 'application/json',
        },
      }),
    }
  );
  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`API ERROR ${resp.status}: ${err.slice(0, 600)}`);
  }
  const data = await resp.json();
  const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '';
  if (!raw.trim()) throw new Error('Empty API response');
  return JSON.parse(raw);
}

console.log('Step 1/2: Generating Bible, Characters, 8 Images, 2 Gallery Items & 16 Leda Audio Clips...');
const part1 = await callNeonJSON(`Eres guionista director de terror interactivo estilo Black Mirror: Bandersnatch y Unhinged.
Crea la **Parte 1** (biblia + assets) de **«03:17»**, thriller de terror absoluto en primera persona que **simula ser el propio móvil del jugador**, en **español de España (es-ES)** seco, tenso y con la misma mística íntima y serena que *Protocolo Kintsugi*.

Premisa: De madrugada, en tu propio piso, te llegan mensajes, notas de voz y llamadas **desde tu propio número** y **grabadas dentro de tu casa**, con unos minutos de adelanto. Algo aprende a copiar tu cara y tu voz. Usa \`{{NAME}}\` para el nombre de pila del jugador (sin forzar género).

**IMPORTANTE SOBRE VOCES:** Todas las voces (\`future_self\`, \`parasite\`, \`marta\`) usan la voz femenina **` + '`Leda`' + `** de \`gemini-3.8-flash-tts\` con la misma mística serena, íntima y magnética de *Protocolo Kintsugi*. Diferenciamos el origen con \`fxProfile\`: \`"clean_phone"\`, \`"voice_note"\`, \`"parasite_subtle"\`, \`"parasite_glitch"\`.

Devuelve SOLO JSON válido y conciso con esta estructura exacta:
{
  "title": "03:17",
  "subtitle": "Llamada entrante: Tú",
  "bible": {
    "logline": "1-2 frases potentes",
    "setting": "Descripción concisa del piso a las 03:17",
    "rulesOfTheParasite": ["regla 1", "regla 2", "regla 3"],
    "actOutline": {
      "act1": "resumen Acto I (~8-10 min)",
      "act2": "resumen Acto II (~10 min)",
      "act3": "resumen Acto III (~10 min)",
      "trueEndingCondition": "cómo se desbloquea el único final verdadero difícil"
    }
  },
  "characters": [
    { "id": "future_self", "displayName": "Tú (Desconocido)", "phoneLabel": "Móvil · {{NAME}}", "voice": "Leda", "role": "..." },
    { "id": "parasite", "displayName": "{{NAME}}", "phoneLabel": "NÚMERO PROPIO", "voice": "Leda", "role": "..." },
    { "id": "marta", "displayName": "Marta", "phoneLabel": "Marta · Casa", "voice": "Leda", "role": "..." }
  ],
  "images": [
    // Exactamente 8 imágenes verticales (9:16) found-footage amateur nocturnas, sin texto dentro de la foto.
    // IDs recomendados: lock_bg, hallway_dark, peephole_figure, kitchen_shadow, bathroom_mirror, bedroom_door, floor_feet, rooftop_final
    {
      "id": "...",
      "filename": "<id>.jpg",
      "caption": "texto corto",
      "exif": { "time": "03:17:04", "device": "Cámara principal · f/1.8", "location": "...", "note": "..." },
      "prompt": "Concise photorealistic 9:16 vertical English prompt, amateur smartphone night photo, found footage horror, zero text, grainy low light"
    }
  ],
  "audioClips": [
    // Exactamente 14 clips cortos (1-3 frases cada uno, MUY inquietantes, es-ES natural).
    // Incluye al menos 1 lapsus verbal sutil del parásito.
    {
      "id": "...",
      "speaker": "future_self" | "parasite" | "marta",
      "voice": "Leda",
      "style": "Matiz breve en español de España",
      "fxProfile": "clean_phone" | "voice_note" | "parasite_subtle" | "parasite_glitch",
      "text": "..."
    }
  ],
  "galleryItems": [
    // Exactamente 2 fotos clave con metadatos EXIF donde el jugador detecta un fallo imposible (p. ej. hora 03:22 antes de que ocurra).
    {
      "id": "gal_1",
      "imageId": "...",
      "title": "IMG_0317.JPG",
      "timestamp": "Hoy, 03:22",
      "location": "Pasillo · 0 m",
      "clueId": "clue_future_exif",
      "clueHint": "..."
    }
  ]
}`, 16384, 0.7);

console.log(`  Part 1 OK: images=${part1.images?.length}, audioClips=${part1.audioClips?.length}, galleryItems=${part1.galleryItems?.length}`);

const imageIds = part1.images.map((i) => i.id);
const clipIds = part1.audioClips.map((c) => `${c.id} (${c.speaker}/${c.fxProfile})`);
const galIds = part1.galleryItems.map((g) => g.id);

console.log('Step 2/2: Generating Act I 12-node branching graph...');
const part2 = await callNeonJSON(`Eres arquitecto de narrativa interactiva para **«03:17»**.
Construye **SOLO el grafo del Acto I** (12 nodos exactos) usando exclusivamente estos IDs reales ya creados:
- **imageIds:** ${JSON.stringify(imageIds)}
- **audioClips:** ${JSON.stringify(clipIds)}
- **galleryItems:** ${JSON.stringify(galIds)}
- **biblia:** ${part1.bible.logline}

Requisitos obligatorios del grafo:
- \`startNodeId\`: \`"lock_0317"\`
- Exactamente **12 nodos** todos alcanzables desde \`lock_0317\` (cero nodos huérfanos).
- Exactamente **2 muertes rápidas**: \`death_door\` y \`death_mirror\` (\`appMode: "death"\`), cada una con \`checkpointId\` apuntando al cruce de decisión inmediatamente anterior para rebobinar estilo Bandersnatch.
- Exactamente **1 final de Acto I**: \`act1_cliffhanger\` (\`appMode: "cliffhanger"\`).
- Al menos **3 nodos con cuenta atrás corta** (\`countdownSeconds\`: 7, 8 o 9) y \`timeoutNextId\` apuntando a un nodo válido.
- Al menos 1 nodo \`"gallery"\`, 1 \`"camera"\`, 2 \`"call"\`, 2 \`"chat"\`, 1 \`"video"\` y el nodo \`"lock"\`.
- Mensajes, títulos y botones cortos y eléctricos en \`es-ES\`, usando \`{{NAME}}\` cuando proceda.
- Cada \`choice\` indica \`batteryDelta\` (negativo si gasta batería: -3 a -12) y \`trustDelta\`.

Devuelve SOLO JSON válido:
{
  "startNodeId": "lock_0317",
  "nodes": [
    {
      "id": "...",
      "appMode": "lock" | "call" | "chat" | "camera" | "gallery" | "video" | "death" | "cliffhanger",
      "title": "...",
      "headerTime": "03:17",
      "batteryDelta": 0,
      "imageId": "uno de imageIds",
      "speakerId": "future_self" | "parasite" | "marta" | null,
      "audioClipId": "id exacto sin parentesis o null",
      "checkpointId": "id del cruce",
      "countdownSeconds": 0,
      "timeoutNextId": null,
      "messages": [
        { "from": "marta" | "parasite" | "future_self" | "system" | "you", "text": "...", "time": "03:17", "delayMs": 0, "audioClipId": null, "imageId": null }
      ],
      "bodyText": "...",
      "subtitle": "...",
      "choices": [
        { "id": "...", "label": "...", "sublabel": "...", "nextId": "...", "batteryDelta": -4, "trustDelta": 0, "setFlag": null, "danger": false }
      ]
    }
  ]
}`, 16384, 0.6);

const combined = {
  ...part1,
  startNodeId: part2.startNodeId,
  nodes: part2.nodes,
};

// Graph validation
const nodeMap = new Map(combined.nodes.map((n) => [n.id, n]));
const imgSet = new Set(combined.images.map((i) => i.id));
const clipSet = new Set(combined.audioClips.map((c) => c.id));
const warnings = [];
for (const n of combined.nodes) {
  if (n.imageId && !imgSet.has(n.imageId)) warnings.push(`node ${n.id} unknown imageId ${n.imageId}`);
  if (n.audioClipId && !clipSet.has(n.audioClipId)) warnings.push(`node ${n.id} unknown audioClipId ${n.audioClipId}`);
  if (n.checkpointId && !nodeMap.has(n.checkpointId)) warnings.push(`node ${n.id} unknown checkpointId ${n.checkpointId}`);
  if (n.timeoutNextId && !nodeMap.has(n.timeoutNextId)) warnings.push(`node ${n.id} unknown timeoutNextId ${n.timeoutNextId}`);
  for (const c of n.choices || []) {
    if (!nodeMap.has(c.nextId)) warnings.push(`node ${n.id} choice ${c.id} unknown nextId ${c.nextId}`);
  }
  for (const m of n.messages || []) {
    if (m.audioClipId && !clipSet.has(m.audioClipId)) warnings.push(`node ${n.id} msg unknown audioClipId ${m.audioClipId}`);
    if (m.imageId && !imgSet.has(m.imageId)) warnings.push(`node ${n.id} msg unknown imageId ${m.imageId}`);
  }
}

fs.writeFileSync(path.join(OUT_DIR, 'src/game/story-act1.json'), JSON.stringify(combined, null, 2), 'utf8');
fs.writeFileSync(
  path.join(OUT_DIR, 'BIBLE.md'),
  `# 03:17 — Biblia Narrativa\n\n**Logline:** ${combined.bible?.logline}\n\n**Escenario:** ${combined.bible?.setting}\n\n## Reglas del Parásito\n${(combined.bible?.rulesOfTheParasite || []).map((r) => `- ${r}`).join('\n')}\n\n## Estructura 3 Actos (~30 min)\n- **Acto I:** ${combined.bible?.actOutline?.act1}\n- **Acto II:** ${combined.bible?.actOutline?.act2}\n- **Acto III:** ${combined.bible?.actOutline?.act3}\n- **Final Verdadero:** ${combined.bible?.actOutline?.trueEndingCondition}\n`,
  'utf8'
);

console.log(`SUCCESS: nodes=${combined.nodes.length}, images=${combined.images.length}, audioClips=${combined.audioClips.length}, galleryItems=${combined.galleryItems.length}`);
if (warnings.length) {
  console.warn('WARNINGS:', warnings);
} else {
  console.log('GRAPH VALIDATION: 0 broken links!');
}
