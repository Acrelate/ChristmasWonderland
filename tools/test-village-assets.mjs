import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const base = new URL('../public/', import.meta.url);
const json = url => JSON.parse(readFileSync(url, 'utf8'));
const manifest = json(new URL('assets-manifest.json', base));

function checkFile(parent, path) {
  for (const part of path.split('/')) {
    assert.ok(readdirSync(parent).includes(part), parent.href + part);
    parent = new URL(part + '/', parent);
  }
  const size = statSync(new URL(parent.href.slice(0, -1))).size;
  assert.ok(size > 0);
  return size;
}

test('each local model has complete buffers and image references with matching case', () => {
  for (const id of Object.keys(manifest.models)) {
    const parent = new URL('models/' + id + '/', base);
    checkFile(base, 'models/' + id + '/' + id + '_1k.gltf');
    const model = json(new URL(id + '_1k.gltf', parent));
    for (const { uri, byteLength } of [...model.buffers, ...model.images]) {
      const file = new URL(uri, parent);
      assert.ok(file.href.startsWith(parent.href), uri);
      assert.ok(manifest.models[id].files.includes(uri), id + '/' + uri);
      const size = checkFile(parent, uri);
      if (byteLength) assert.equal(size, byteLength, uri);
    }
  }
});

test('all declared exterior textures are present', () => {
  for (const { files } of Object.values(manifest.textures)) {
    for (const file of files) checkFile(base, 'materials/' + file);
  }
});
