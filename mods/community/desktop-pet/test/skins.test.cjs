'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const root = path.resolve(__dirname, '..');
const skins = require('../lib/skins.cjs');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-pet-skins-'));
}

function writeFixture(dir, name, buffer) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, buffer);
  return file;
}

let crcTable = null;
function crc32(buffer) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = crcTable[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const kind = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([kind, data])), 0);
  return Buffer.concat([length, kind, data, crc]);
}

function makePng(width = 512, height = 512, rgba = [180, 150, 120, 255]) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const offset = y * stride;
    raw[offset] = 0;
    for (let x = 0; x < width; x += 1) {
      const p = offset + 1 + x * 4;
      raw[p] = rgba[0];
      raw[p + 1] = rgba[1];
      raw[p + 2] = rgba[2];
      raw[p + 3] = rgba[3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

test('导入 PNG 单图形象：保存在数据目录，模式为单图且内容保持不变', () => {
  const dataDir = tempDir();
  const fixtureDir = tempDir();
  try {
    const source = writeFixture(fixtureDir, 'photo.png', makePng(512, 512, [190, 140, 110, 255]));
    const meta = skins.importSingleImage(dataDir, source, { name: '我的照片' });
    assert.match(meta.id, /^custom-[a-z0-9]+$/);
    assert.equal(meta.name, '我的照片');
    assert.equal(meta.builtin, false);
    assert.equal(meta.mode, 'single');
    assert.deepEqual(meta.assets, { idle: 'image.png' });
    assert.equal(meta.assets.idle.includes('/'), false);

    const skinDir = skins.customSkinDir(dataDir, meta.id);
    assert.equal(fs.existsSync(path.join(skinDir, 'skin.json')), true);
    assert.deepEqual(
      fs.readFileSync(path.join(skinDir, meta.assets.idle)),
      fs.readFileSync(source),
    );
    const list = skins.listCustomSkins(dataDir);
    assert.equal(list.length, 1);
    assert.equal(list[0].id, meta.id);
    assert.equal(list[0].name, '我的照片');

    // 同名再导入会自动加序号，避免列表中重名
    const second = skins.importSingleImage(dataDir, source, { name: '我的照片' });
    assert.equal(second.name, '我的照片 2');
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(fixtureDir, { recursive: true, force: true });
  }
});

test('支持 GIF / APNG / WebP，并拒绝扩展名与内容不一致或损坏的图片', () => {
  const dataDir = tempDir();
  const fixtureDir = tempDir();
  try {
    const gif = writeFixture(
      fixtureDir,
      'cat.gif',
      Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'),
    );
    const pngBuffer = makePng(256, 256, [120, 170, 210, 255]);
    const apng = writeFixture(fixtureDir, 'anim.apng', pngBuffer);
    const webp = writeFixture(
      fixtureDir,
      'dog.webp',
      Buffer.concat([
        Buffer.from('RIFF'),
        Buffer.from([0x16, 0, 0, 0]),
        Buffer.from('WEBPVP8X'),
        Buffer.from([0x0a, 0, 0, 0]),
        Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
      ]),
    );

    const a = skins.importSingleImage(dataDir, gif, { name: 'GIF 形象' });
    const b = skins.importSingleImage(dataDir, apng, { name: 'APNG 形象' });
    const c = skins.importSingleImage(dataDir, webp, { name: 'WebP 形象' });
    assert.match(a.assets.idle, /\.gif$/);
    assert.match(b.assets.idle, /\.png$/); // APNG 归一化为 .png，浏览器可正常播放动画
    assert.match(c.assets.idle, /\.webp$/);
    assert.equal(skins.getAssetMime(a.assets.idle), 'image/gif');
    assert.equal(skins.getAssetMime(b.assets.idle), 'image/png');
    assert.equal(skins.getAssetMime(c.assets.idle), 'image/webp');

    const textFile = writeFixture(fixtureDir, 'fake.png', Buffer.from('not an image'));
    assert.throws(() => skins.importSingleImage(dataDir, textFile), /有效|不一致/);
    const mismatch = writeFixture(fixtureDir, 'mismatch.gif', pngBuffer);
    assert.throws(() => skins.importSingleImage(dataDir, mismatch), /不一致/);
    assert.throws(
      () => skins.importSingleImage(dataDir, path.join(fixtureDir, 'missing.png')),
      /找不到/,
    );
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(fixtureDir, { recursive: true, force: true });
  }
});

test('图片校验限制像素尺寸、像素总量与动图帧数，防止超大图片拖垮渲染进程', () => {
  const dataDir = tempDir();
  const fixtureDir = tempDir();
  try {
    const pngBuffer = makePng(512, 512, [160, 120, 90, 255]);
    const source = writeFixture(fixtureDir, 'idle.png', pngBuffer);
    const ok = skins.validateImageFile(source);
    assert.equal(ok.width, 512);
    assert.equal(ok.height, 512);
    assert.equal(ok.frames, 1);

    const oversized = Buffer.from(pngBuffer);
    oversized.writeUInt32BE(skins.MAX_IMAGE_DIMENSION + 1, 16);
    const hugePng = writeFixture(fixtureDir, 'huge.png', oversized);
    assert.throws(() => skins.importSingleImage(dataDir, hugePng), /尺寸过大/);

    function gifWithFrames(width, height, frameCount) {
      const parts = [Buffer.from('GIF89a')];
      const screen = Buffer.alloc(7);
      screen.writeUInt16LE(width, 0);
      screen.writeUInt16LE(height, 2);
      screen[4] = 0;
      parts.push(screen);
      for (let i = 0; i < frameCount; i += 1) {
        const descriptor = Buffer.alloc(10);
        descriptor[0] = 0x2c;
        parts.push(descriptor);
        parts.push(Buffer.from([0x02, 0x00])); // LZW min code size + 0 length data block
      }
      parts.push(Buffer.from([0x3b]));
      return Buffer.concat(parts);
    }

    const tooManyFrames = writeFixture(
      fixtureDir,
      'frames.gif',
      gifWithFrames(10, 10, skins.MAX_IMAGE_FRAMES + 2),
    );
    assert.throws(() => skins.importSingleImage(dataDir, tooManyFrames), /帧数过多/);

    const tooLargeAnimated = writeFixture(
      fixtureDir,
      'heavy.gif',
      gifWithFrames(4096, 4096, 5),
    );
    assert.throws(() => skins.importSingleImage(dataDir, tooLargeAnimated), /总像素量过大/);

    const brokenHeader = writeFixture(fixtureDir, 'short.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]));
    assert.throws(() => skins.importSingleImage(dataDir, brokenHeader), /无法读取图片尺寸/);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(fixtureDir, { recursive: true, force: true });
  }
});

test('内置噜噜仅提供 3D 元数据，复制自定义形象生成独立副本且名称自动去重', () => {
  const dataDir = tempDir();
  const fixtureDir = tempDir();
  try {
    assert.deepEqual(skins.BUILTIN_SKINS, [{ id: 'lulu', name: '噜噜' }]);
    assert.equal(skins.copyBuiltinSkin, undefined, '不再提供复制内置形象');
    const builtin = skins.getBuiltinSkin(root, 'lulu');
    assert.equal(builtin.mode, '3d');
    assert.deepEqual(builtin.assets, {});
    assert.equal(skins.getBuiltinSkin(root, 'xiaohe'), null);

    const source = writeFixture(fixtureDir, 'mine.png', makePng(256, 256, [210, 160, 90, 255]));
    const single = skins.importSingleImage(dataDir, source, { name: '我的形象' });
    skins.convertToStates(dataDir, single.id);

    const first = skins.copyCustomSkin(dataDir, single.id);
    assert.equal(first.name, '我的形象 副本');
    assert.equal(first.mode, 'states');
    assert.deepEqual(Object.keys(first.assets).sort(), ['happy', 'idle', 'play', 'sleep']);
    const dir = skins.customSkinDir(dataDir, first.id);
    for (const state of skins.STATES) {
      const dest = path.join(dir, first.assets[state]);
      assert.deepEqual(fs.readFileSync(dest), fs.readFileSync(source));
    }

    const second = skins.copyCustomSkin(dataDir, single.id);
    assert.equal(second.name, '我的形象 副本 2');
    assert.notEqual(second.id, first.id);

    const renamed = skins.renameCustomSkin(dataDir, first.id, '  我的新名字  ');
    assert.equal(renamed.name, '我的新名字');
    assert.equal(skins.getSkinName(dataDir, first.id), '我的新名字');
    assert.throws(() => skins.copyCustomSkin(dataDir, 'nope'), /找不到/);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(fixtureDir, { recursive: true, force: true });
  }
});

test('单图转换为按状态替换，按状态设置图片、清除后回退待机并清理旧文件', () => {
  const dataDir = tempDir();
  const fixtureDir = tempDir();
  try {
    const idlePng = writeFixture(fixtureDir, 'idle.png', makePng(256, 256, [180, 140, 100, 255]));
    const playPng = writeFixture(fixtureDir, 'play.png', makePng(256, 256, [100, 170, 200, 255]));
    const single = skins.importSingleImage(dataDir, idlePng, { name: '单图' });
    const states = skins.convertToStates(dataDir, single.id);
    assert.equal(states.mode, 'states');
    assert.deepEqual(states.assets, {
      idle: single.assets.idle,
      play: single.assets.idle,
      sleep: single.assets.idle,
      happy: single.assets.idle,
    });

    const updated = skins.setStateAsset(dataDir, single.id, 'play', playPng);
    assert.notEqual(updated.assets.play, updated.assets.idle);
    const dir = skins.customSkinDir(dataDir, single.id);
    assert.equal(fs.existsSync(path.join(dir, updated.assets.play)), true);
    assert.equal(fs.existsSync(path.join(dir, updated.assets.idle)), true);

    const cleared = skins.clearStateAsset(dataDir, single.id, 'play');
    assert.equal(cleared.assets.play, undefined);
    assert.equal(cleared.assets.idle, single.assets.idle);
    assert.equal(fs.existsSync(path.join(dir, updated.assets.play)), false);
    assert.throws(() => skins.clearStateAsset(dataDir, single.id, 'idle'), /不能清除/);
    assert.throws(
      () => skins.setStateAsset(dataDir, single.id, 'bad', playPng),
      /未知的状态/,
    );
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(fixtureDir, { recursive: true, force: true });
  }
});

test('单图模式支持直接更换图片并删除旧图', () => {
  const dataDir = tempDir();
  const fixtureDir = tempDir();
  try {
    const firstPng = writeFixture(fixtureDir, 'first.png', makePng(200, 200, [190, 120, 120, 255]));
    const secondPng = writeFixture(fixtureDir, 'second.png', makePng(200, 200, [120, 190, 150, 255]));
    const created = skins.importSingleImage(dataDir, firstPng, { name: '换图' });
    const oldFile = created.assets.idle;
    const replaced = skins.replaceSingleImage(dataDir, created.id, secondPng);
    assert.equal(replaced.mode, 'single');
    assert.notEqual(replaced.assets.idle, oldFile);
    const dir = skins.customSkinDir(dataDir, created.id);
    assert.equal(fs.existsSync(path.join(dir, oldFile)), false);
    assert.deepEqual(fs.readFileSync(path.join(dir, replaced.assets.idle)), fs.readFileSync(secondPng));
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(fixtureDir, { recursive: true, force: true });
  }
});

test('皮肤列表、循环切换、删除与损坏目录容错', () => {
  const dataDir = tempDir();
  const fixtureDir = tempDir();
  try {
    const png = writeFixture(fixtureDir, 'custom.png', makePng(256, 256, [130, 150, 210, 255]));
    const custom = skins.importSingleImage(dataDir, png, { name: '自定义' });
    const badDir = path.join(dataDir, 'skins', 'custom-badbadbad');
    fs.mkdirSync(badDir, { recursive: true });
    fs.writeFileSync(path.join(badDir, 'skin.json'), '{broken json', 'utf8');

    const entries = skins.getAllSkinEntries(dataDir);
    assert.deepEqual(entries.map((entry) => entry.id), ['lulu', custom.id]);
    assert.equal(skins.isValidSkinId(dataDir, 'xiaohe'), false, '已删除的小核形象不应再有效');
    assert.equal(skins.isValidSkinId(dataDir, 'lulu'), true);
    assert.equal(skins.isValidSkinId(dataDir, custom.id), true);
    assert.equal(skins.isValidSkinId(dataDir, 'custom-badbadbad'), false);
    assert.equal(skins.isValidSkinId(dataDir, 'unknown'), false);

    assert.equal(skins.cycleSkinId(dataDir, 'lulu'), custom.id);
    assert.equal(skins.cycleSkinId(dataDir, custom.id), 'lulu');
    assert.equal(skins.cycleSkinId(dataDir, 'custom-badbadbad'), 'lulu');

    assert.throws(() => skins.deleteCustomSkin(dataDir, 'lulu'), /无效/);
    assert.equal(skins.deleteCustomSkin(dataDir, custom.id), true);
    assert.equal(skins.listCustomSkins(dataDir).length, 0);
    assert.equal(fs.existsSync(skins.customSkinDir(dataDir, custom.id)), false);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(fixtureDir, { recursive: true, force: true });
  }
});