// Fetches the CC0 photographs, scans and models the village uses from Poly Haven
// (https://polyhaven.com, licence CC0). Run: node tools/fetch-assets.mjs
// Existing files are kept, so the script is safe to re-run.
import { createWriteStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'public');
const api = 'https://api.polyhaven.com';

// 1k glTF builds: geometry, PBR maps and the shared .bin, laid out as the glTF references them.
const models = [
  'street_lamp_01', 'street_lamp_02', 'Lantern_01', 'wooden_lantern_01', 'barrel_stove',
  'painted_wooden_bench', 'modular_street_seating', 'wooden_crate_01', 'wooden_crate_02',
  'wine_barrel_01', 'wooden_barrels_01', 'wicker_basket_01', 'wooden_stool_01',
  'wooden_picnic_table', 'tree_stump_01', 'wooden_ladder', 'wooden_bucket_01',
  'CheeseBox_01', 'wooden_axe_03', 'vintage_oil_lamp',
];
// Surface sets. Each map is the 1k JPG of the named channel.
const textures = {
  distressed_painted_planks: ['Diffuse', 'nor_gl'],
  brown_planks_03: ['Diffuse', 'nor_gl'],
  clay_plaster: ['Diffuse', 'nor_gl'],
  blue_plaster_wall: ['Diffuse', 'nor_gl'],
  roof_slates_02: ['Diffuse', 'nor_gl'],
  pine_bark: ['Diffuse', 'nor_gl'],
};

const json = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
};

async function download(url, target) {
  if (existsSync(target) && statSync(target).size > 0) return 'kept';
  await mkdirSync(dirname(target), { recursive: true });
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const { Readable } = await import('node:stream');
  const { pipeline } = await import('node:stream/promises');
  await pipeline(Readable.fromWeb(response.body), createWriteStream(target));
  return 'fetched';
}

async function all(entries, worker, label) {
  let done = 0;
  const results = [];
  await Promise.all(entries.map(async ([name, item]) => {
    try {
      results.push([name, await worker(name, item)]);
    } catch (error) {
      results.push([name, `FAILED ${error.message}`]);
    }
    console.log(`[${++done}/${entries.length}] ${label}`);
  }));
  return results;
}

const manifest = { licence: 'CC0', source: 'https://polyhaven.com', models: {}, textures: {} };

if (process.argv.includes('--models')) {
  const results = await all(models.map(id => [id, id]), async (id) => {
    const { gltf } = (await json(`${api}/files/${id}`)).gltf['1k'];
    const dir = join(publicDir, 'models', id);
    const files = [];
    for (const [name, file] of Object.entries(gltf.include)) {
      await download(file.url, join(dir, name));
      files.push(name);
    }
    await download(gltf.url, join(dir, `${id}_1k.gltf`));
    manifest.models[id] = { page: `https://polyhaven.com/a/${id}`, files };
    return files.length + ' files';
  }, 'model');
  for (const [id, result] of results) console.log(id.padEnd(26), result);
}

if (process.argv.includes('--textures')) {
  const results = await all(Object.entries(textures), async (id, channels) => {
    const sets = await json(`${api}/files/${id}`);
    const names = [];
    for (const channel of channels) {
      const suffix = channel === 'Diffuse' ? 'diff' : channel;
      const name = `${id}_${suffix}_1k.jpg`;
      await download(sets[channel]['1k'].jpg.url, join(publicDir, 'materials', name));
      names.push(name);
    }
    manifest.textures[id] = { page: `https://polyhaven.com/a/${id}`, files: names };
    return names.length + ' maps';
  }, 'texture');
  for (const [id, result] of results) console.log(id.padEnd(26), result);
}

// Merge with the previous manifest so models and textures can be fetched separately.
const manifestPath = join(publicDir, 'assets-manifest.json');
const { readFileSync } = await import('node:fs');
const previous = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
writeFileSync(manifestPath, JSON.stringify({
  licence: manifest.licence,
  source: manifest.source,
  models: { ...previous.models, ...manifest.models },
  textures: { ...previous.textures, ...manifest.textures },
}, null, 2) + '\n');
console.log('manifest written');
