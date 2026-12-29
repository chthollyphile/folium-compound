'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { readJsonFile, writeJsonFile } = require('../lib/json-store.cjs');

test('JSON 存档工具：原子写入、正常读回、缺失回退且无目录时静默跳过', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-json-store-'));
  try {
    assert.equal(writeJsonFile('', 'config.json', { ok: true }), false);
    assert.equal(readJsonFile('', 'config.json'), undefined);
    assert.equal(readJsonFile(dir, 'missing.json'), undefined);

    assert.equal(writeJsonFile(dir, 'sample.json', { ok: true, list: [1, 2] }), true);
    assert.equal(fs.existsSync(path.join(dir, 'sample.json.tmp')), false);
    assert.deepEqual(readJsonFile(dir, 'sample.json'), { ok: true, list: [1, 2] });
    assert.equal(fs.readFileSync(path.join(dir, 'sample.json'), 'utf8'), '{\n  "ok": true,\n  "list": [\n    1,\n    2\n  ]\n}\n');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('JSON 存档工具：损坏文件备份为 .bad 并返回 undefined', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-json-store-bad-'));
  try {
    const file = path.join(dir, 'sample.json');
    fs.writeFileSync(file, '{broken', 'utf8');
    assert.equal(readJsonFile(dir, 'sample.json'), undefined);
    assert.equal(fs.existsSync(`${file}.bad`), true);
    assert.equal(fs.readFileSync(`${file}.bad`, 'utf8'), '{broken');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});