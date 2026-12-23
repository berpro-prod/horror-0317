import fs from 'node:fs';
import path from 'node:path';

const OUT = '/home/antigravity/horror-0317/public/pbr';
fs.mkdirSync(OUT, { recursive: true });

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} on ${url}`);
  return r.json();
}

async function download(url, dest) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} downloading ${url}`);
  const buf = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(dest, buf);
  return buf.length;
}

async function pickTexture(queryCat, preferKeywords, slotName) {
  const list = await getJson(`https://api.polyhaven.com/assets?t=textures&c=${encodeURIComponent(queryCat)}`);
  const ids = Object.keys(list);
  let chosen = ids.find((id) => preferKeywords.some((k) => id.includes(k))) || ids[0];
  console.log(`[${slotName}] picked Poly Haven texture: ${chosen}`);
  const files = await getJson(`https://api.polyhaven.com/files/${chosen}`);

  const pickMap = (candidates) => {
    for (const key of candidates) {
      const node = files[key]?.['1k'];
      if (node?.jpg?.url) return { url: node.jpg.url, ext: 'jpg' };
      if (node?.png?.url) return { url: node.png.url, ext: 'png' };
    }
    return null;
  };

  const diffuse = pickMap(['Diffuse', 'diff', 'albedo', 'col']);
  const normal = pickMap(['nor_gl', 'Normal', 'nor_dx']);
  const rough = pickMap(['Rough', 'roughness']);

  let bytes = 0;
  if (diffuse) bytes += await download(diffuse.url, path.join(OUT, `${slotName}_map.${diffuse.ext}`));
  if (normal) bytes += await download(normal.url, path.join(OUT, `${slotName}_normal.${normal.ext}`));
  if (rough) bytes += await download(rough.url, path.join(OUT, `${slotName}_rough.${rough.ext}`));
  console.log(`  saved ${slotName}: ${(bytes / 1024).toFixed(0)} KB (map=${!!diffuse}, normal=${!!normal}, rough=${!!rough})`);
  return { slotName, id: chosen, mapExt: diffuse?.ext, normalExt: normal?.ext, roughExt: rough?.ext };
}

async function pickHdri() {
  const list = await getJson('https://api.polyhaven.com/assets?t=hdris&c=indoor');
  const ids = Object.keys(list);
  const chosen = ids.find((id) => ['brown_photostudio', 'dim_hallway', 'old_room', 'abandoned_hallway', 'empty_room', 'living_room', 'apartment', 'bedroom', 'hallway', 'studio_small'].some((k) => id.includes(k))) || ids[0];
  console.log(`[hdri] picked Poly Haven HDRI: ${chosen}`);
  const files = await getJson(`https://api.polyhaven.com/files/${chosen}`);
  const hdrUrl = files.hdri?.['1k']?.hdr?.url;
  if (!hdrUrl) throw new Error('No 1k hdr URL found for ' + chosen);
  const bytes = await download(hdrUrl, path.join(OUT, 'env_night.hdr'));
  console.log(`  saved env_night.hdr: ${(bytes / 1024).toFixed(0)} KB`);
  return { id: chosen, file: 'env_night.hdr' };
}

const results = await Promise.all([
  pickTexture('plaster', ['painted_plaster', 'plastered_wall', 'beige_wall', 'rough_plaster', 'white_plaster'], 'wall'),
  pickTexture('wood', ['dark_wood', 'walnut', 'wood_table', 'fine_grained_wood', 'rosewood', 'oak'], 'wood'),
  pickTexture('floor', ['dark_wooden', 'wood_floor', 'herringbone', 'parquet', 'plank_flooring'], 'floor'),
  pickTexture('tiles', ['patterned', 'ceramic', 'checkered', 'square_tiles', 'floor_tiles', 'vintage'], 'tile'),
  pickTexture('fabric', ['linen', 'fabric_pattern', 'cotton', 'woven', 'blanket'], 'linen'),
  pickHdri(),
]);

fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(results, null, 2), 'utf8');
console.log('ALL CC0 PBR TEXTURES & HDRI DOWNLOADED!');
