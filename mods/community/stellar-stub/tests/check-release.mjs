// Run from a Folia checkout with its development dependencies installed.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { unzipSync, zipSync } from 'fflate';
import { checkFoliumMod } from '../../../dev/folium/check.mjs';

const root = resolve(import.meta.dirname, '..');
const { manifest, problems, warnings } = checkFoliumMod(root);
assert.deepEqual([...problems, ...warnings], [], 'Folium validation failed');
assert.equal(manifest.id, basename(root));
assert.equal(manifest.folium, 2);
assert.match(manifest.folia, /^>=\d+\.\d+\.\d+$/, 'Declare only a minimum desktop version');
assert.deepEqual(manifest.contexts, ['main', 'export']);
assert.equal(manifest.client, 'client.mjs');
assert.equal(manifest.preview, 'preview.jpg');
assert.equal(manifest.main, null);
assert.deepEqual(manifest.permissions, []);
assert.deepEqual(manifest.experimental, []);
for (const key of ['author', 'description', 'repository', 'bugs']) {
  assert.ok(manifest[key]?.trim(), `Missing mod.json field: ${key}`);
}

// Folia's market catalog truncates these fields even when the manifest is valid.
assert.ok(manifest.author.length <= 120, 'Market author exceeds 120 characters');
assert.ok(manifest.description.length <= 2000, 'Market description exceeds 2000 characters');

// The market takes the whole source folder, not just the local installation ZIP.
const sizes = new Map();
function collect(dir = '') {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const path = dir + entry.name;
    assert.ok(!entry.isSymbolicLink(), `Symbolic link: ${path}`);
    assert.notEqual(entry.name, 'folium.sig.json', 'Do not submit a signature');
    if (entry.isDirectory()) collect(path + '/');
    else sizes.set(path, statSync(join(root, path)).size);
  }
}
collect();
assert.ok(sizes.get(manifest.preview) <= 1024 * 1024, 'Preview exceeds 1 MiB');
assert.ok(sizes.get('README.md') <= 256 * 1024, 'Market README exceeds 256 KiB');

const paths = ['mod.json', manifest.client, manifest.preview,
  ...[...sizes.keys()].filter(path => path.startsWith('src/') && path.endsWith('.mjs')).sort()];
const files = Object.fromEntries(paths.map(path => [path, readFileSync(join(root, path))]));
const output = `releases/${manifest.id}-${manifest.version}.zip`;
const pack = process.argv.includes('--pack');
const archive = pack ? zipSync(files, { level: 9, mtime: new Date(2000, 0, 1) }) : readFileSync(join(root, output));
sizes.set(output, archive.length);
const total = [...sizes.values()].reduce((sum, size) => sum + size, 0);
assert.ok(sizes.size <= 300, `Market source exceeds 300 files: ${sizes.size}`);
assert.ok(total <= 24 * 1024 * 1024, `Market source exceeds 24 MiB: ${total} bytes`);

const unpacked = unzipSync(archive);
assert.deepEqual(Object.keys(unpacked).sort(), [...paths].sort(), 'Unexpected ZIP contents');
for (const path of paths) assert.ok(files[path].equals(unpacked[path]), `Stale ZIP entry: ${path}`);
if (pack) {
  mkdirSync(join(root, 'releases'), { recursive: true });
  writeFileSync(join(root, output), archive);
}
console.log(`Source: ${sizes.size} files, ${total} bytes. ${output}: ${paths.length} files, ${archive.length} bytes.`);
