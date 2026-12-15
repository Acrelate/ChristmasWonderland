import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { download, modelFile } from './asset-files.mjs';

const asset = {
  url: 'https://dl.polyhaven.org/file/ph-assets/model.bin', size: 3,
  md5: '900150983cd24fb0d6963f7d28e17f72',
};

test('model includes and downloads are confined to expected paths and origin', async () => {
  for (const name of ['../a.bin', 'textures/../a.jpg', 'C:\\a.bin', 'textures\\a.jpg', 'a.html']) {
    assert.throws(() => modelFile('models', name), /filename/);
  }
  assert.equal(modelFile('models', 'textures/a.jpg'), join('models', 'textures', 'a.jpg'));
  await assert.rejects(download({ ...asset, url: 'https://example.com/a.bin' }, 'a.bin', assert.fail), /URL/);
});

test('interrupted and corrupt transfers preserve the old file, retry repairs it, valid cache skips fetch', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'wonderland-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = modelFile(dir, 'model.bin');
  writeFileSync(file, 'a');
  const broken = () => ({ ok: true, arrayBuffer: async () => { throw new Error('interrupted'); } });
  await assert.rejects(download(asset, file, broken), /interrupted/);
  for (const body of ['ab', 'bad']) {
    await assert.rejects(download(asset, file, () => new Response(body)), /integrity/);
  }
  assert.equal(readFileSync(file, 'utf8'), 'a');
  await download(asset, file, () => new Response('abc'));
  await download(asset, file, assert.fail);
  assert.equal(readFileSync(file, 'utf8'), 'abc');
  assert.deepEqual(readdirSync(dir), ['model.bin']);
});
