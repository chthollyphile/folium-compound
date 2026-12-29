'use strict';

// 桌面宠物：本地 JSON 存档的读取、损坏备份与原子写入。
// 供配置、陪伴档案与听歌统计共用，避免各模块重复实现 .bad 备份与 .tmp 替换逻辑。

const fs = require('node:fs');
const path = require('node:path');

function readJsonFile(dataDir, fileName) {
  if (!dataDir) return undefined;
  const file = path.join(dataDir, fileName);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error && error.code !== 'ENOENT') {
      try {
        fs.copyFileSync(file, `${file}.bad`);
      } catch {
        // 备份损坏存档失败不影响回退默认值
      }
    }
    return undefined;
  }
}

function writeJsonFile(dataDir, fileName, value) {
  if (!dataDir) return false;
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, fileName);
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(temp, file);
  return true;
}

module.exports = { readJsonFile, writeJsonFile };