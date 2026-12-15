import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// The include keys come from the API, not from the local asset list.
export function modelFile(dir, name) {
  if (!/^(?:[\w-]+\.bin|textures\/[\w-]+\.jpg)$/.test(name)) {
    throw new Error('Unexpected model filename: ' + name);
  }
  return join(dir, name);
}

export function writeAtomic(target, data) {
  mkdirSync(dirname(target), { recursive: true });
  const temp = target + '.' + randomUUID() + '.part';
  try {
    writeFileSync(temp, data, { flag: 'wx' });
    renameSync(temp, target);
  } finally {
    rmSync(temp, { force: true });
  }
}

export async function download({ url, size, md5 }, target, request = fetch) {
  const source = new URL(url);
  if (source.origin !== 'https://dl.polyhaven.org' || !source.pathname.startsWith('/file/ph-assets/')) {
    throw new Error('Unexpected download URL: ' + url);
  }
  // Poly Haven publishes MD5 for transfer integrity, not authentication.
  const valid = bytes => bytes.length > 0 && bytes.length === size &&
    createHash('md5').update(bytes).digest('hex') === md5;
  if (existsSync(target) && valid(readFileSync(target))) return;
  const response = await request(source, { redirect: 'error', signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (!valid(data)) throw new Error('Asset integrity check failed: ' + url);
  writeAtomic(target, data);
}
