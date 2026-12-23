import fs from 'node:fs';
import path from 'node:path';

const API_KEY = process.env.GEMINI_AIZA_KEY;
if (!API_KEY) {
  console.error('Missing GEMINI_AIZA_KEY');
  process.exit(1);
}

const MODEL = 'gemini-4-neon';
const OUT = '/home/antigravity/horror-0317/scripts/blender/build_and_bake_0317.py';

const prompt = `Write a COMPLETE, rock-solid, self-contained **Blender 4.0.2 Python script** (\`build_and_bake_0317.py\`) runnable headless via:
\`blender --background --python scripts/blender/build_and_bake_0317.py\`

Return ONLY pure Python code (no markdown fences, no explanations).

Requirements (Blender 4.0.2 API strict compatibility — NO deprecated 3.x properties like \`mesh.use_auto_smooth\` or \`Principled BSDF\` \`Specular\` instead of \`Specular IOR Level\`!):
1. **Env vars for CPU test vs Colab 4K GPU bake:**
   - \`OUT_DIR\` (default: \`./public/models\`)
   - \`BAKE_RES\` (int, default \`1024\`; Colab will pass \`4096\`)
   - \`BAKE_SAMPLES\` (int, default \`24\`; Colab will pass \`128\`)
   - \`PREVIEW_RES\` (int, default \`1280\` -> 1280x720)
   - \`CYCLES_DEVICE\` (default \`CPU\`; Colab passes \`CUDA\` or \`OPTIX\` — configure Cycles preferences safely in try/except and fall back to CPU if no GPU is found!)
2. **Clear default scene**, set **Cycles** renderer, \`view_transform = 'AgX'\` (or fallback \`'Filmic'\`), \`look = 'AgX - Medium High Contrast'\` (safe try/except), \`use_denoising = False\` (safe headless across builds without OpenImageDenoise; OR enable only if supported in try/except).
3. **Architecture matching our Three.js Madrid bedroom (Blender Z-up, 1 unit = 1m):**
   - Bedroom: X \`[-2.3, 2.3]\`, Y \`[-2.6, 2.6]\` (where **Y = +2.6 is the door wall facing the hallway**, and **Y = -2.6 is the headboard wall** — wait: use clean Blender coords where bed headboard is near \`Y = -2.1\`, door is on wall \`Y = +2.6\`, window is on wall \`X = +2.3\`, wardrobe on wall \`X = -2.3\`, height Z \`[0, 2.75]\`!).
   - Build walls with real window cutout on right wall (\`X = +2.3\`, Y \`[-0.45, 0.95]\`, Z \`[0.85, 2.25]\`) and real doorway cutout on front wall (\`Y = +2.6\`, X \`[-0.48, 0.48]\`, Z \`[0.0, 2.15]\`) — construct wall segments explicitly around openings so ZERO boolean glitches occur!
   - **Hallway** beyond door: Y \`[2.6, 7.2]\`, X \`[-0.85, 0.85]\`, Z \`[0, 2.75]\`, patterned floor material, back wall, side walls, ceiling.
   - **Baseboards** around bedroom perimeter & **ceiling crown molding**.
   - **Bed** (dark walnut frame + paneled headboard + thick mattress + wrinkled duvet via slight math displacement + 2 beveled pillows + folded charcoal throw blanket) at \`X = 0.0, Y = -1.55\`.
   - **Nightstand** (dark walnut, glossy clearcoat varnish \`Coat Weight = 0.85\`, \`Roughness = 0.22\`, drawer seam + brass knob) at \`X = -1.18, Y = -1.25\`.
   - **Bedside lamp** (brass base + stem + translucent warm lampshade emitting warm amber glow) + **POINT light** (` + '`2700K`' + `, warm amber \`(1.0, 0.66, 0.34)\`, energy \`55\`, radius \`0.09\`)!
   - **Digital alarm clock \`03:17\`** (black body + glowing crimson screen face pointing toward the bed) + small red **POINT light** (energy \`2.5\`, color \`(1.0, 0.08, 0.12)\`) casting red sheen across the varnished nightstand!
   - **Crystal water glass** (hollow cylinder or lathe-like cup with glossy glass material) + **open diary book** on nightstand.
   - **Smartphone** (dark beveled slab with dim glowing blue-white screen) on nightstand.
   - **Window frame + real slatted Spanish persiana (12 horizontal slats)** slightly angled so moonlight cuts crisp **Venetian-blind stripes** onto the bed and floor!
   - **Radiator** under window (series of vertical white-painted metal fins).
   - **Slightly ajar wooden paneled door** on left hinge at \`X = -0.48, Y = 2.6\`, brass handle, dark frame.
   - **Half-open walnut wardrobe** on left wall (\`X = -1.92, Y = 1.05\`), **desk + simple chair** at \`X = 1.55, Y = 1.55\`, **tall framed mirror** on left wall.
4. **Option B Hyper-Contrast Chiaroscuro Lighting (zero crushed blacks!):**
   - World shader: very dim deep night blue \`(0.018, 0.032, 0.065)\`, strength \`0.45\`.
   - **Moonlight SPOT** outside window at \`X = 4.6, Y = -0.35, Z = 2.9\` aiming down across the bed \`(0.0, -0.8, 0.6)\`: crisp teal-blue \`(0.55, 0.78, 1.0)\`, energy \`1400\`, \`spot_size = math.radians(52)\`, \`spot_blend = 0.25\`, \`shadow_soft_size = 0.06\` (razor-crisp blind stripes!).
   - **Bedside lamp POINT** (` + '`2700K`' + `, warm amber, energy \`65\`).
   - **Hallway cold fill AREA/POINT** at \`X = 0.0, Y = 4.8, Z = 2.35\`: cold cyan-blue \`(0.45, 0.72, 0.92)\`, energy \`38\` spilling softly through the open doorway!
   - **Subtle crimson accent** from clock \`03:17\`.
5. **Beauty Preview Render (\`preview_0317_cycles.png\`):**
   - Camera at \`(1.45, 1.85, 1.58)\` looking at \`(-0.25, -1.25, 0.72)\`, lens \`26mm\`, showing the bed, bedside lamp, clock \`03:17\`, moonlight stripes, doorway, and window blinds in ONE breathtaking hero frame!
   - Save \`os.path.join(OUT_DIR, 'preview_0317_cycles.png')\`.
6. **UV2 Lightmap Unwrap + Cycles Bake (\`lightmap_0317.png\` & \`ao_0317.png\`):**
   - Select all static opaque architectural/furniture meshes (skip lamp emitter & glass if needed, or bake all static opaque meshes cleanly into a shared non-overlapping \`LightmapUV\` atlas using \`bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.008)\`).
   - Create an image \`lightmap_0317\` of size \`BAKE_RES x BAKE_RES\`, wire an **unconnected** active \`ShaderNodeTexImage\` targeting \`lightmap_0317\` in each static mesh's material (selected as active node!).
   - Bake \`bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=4)\` and save to \`os.path.join(OUT_DIR, 'lightmap_0317.png')\`.
   - Bake \`bpy.ops.object.bake(type='AO', margin=4)\` into \`ao_0317\` and save to \`os.path.join(OUT_DIR, 'ao_0317.png')\`.
   - Remove the temporary unconnected bake nodes afterward so materials stay clean.
7. **Export GLB:**
   - \`bpy.ops.export_scene.gltf(filepath=os.path.join(OUT_DIR, 'bedroom_0317_baked.glb'), export_format='GLB', export_yup=True, export_apply=True)\`.
   - Print clear timing & file sizes summary at the end.`;

console.log('Calling gemini-4-neon to write scripts/blender/build_and_bake_0317.py...');
const resp = await fetch(
  `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(API_KEY)}`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.15, maxOutputTokens: 32768 },
    }),
  }
);
if (!resp.ok) {
  console.error('HTTP ERROR', resp.status, await resp.text());
  process.exit(1);
}
const data = await resp.json();
let raw = (data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '').trim();
const m = raw.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/);
raw = (m ? m[1] : raw).trim() + '\n';
fs.writeFileSync(OUT, raw, 'utf8');
console.log(`SUCCESS: wrote ${OUT} (${raw.length} chars)`);
