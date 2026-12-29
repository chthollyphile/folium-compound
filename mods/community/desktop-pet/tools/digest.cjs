'use strict';

// 使用 Folia 自带的 Electron 运行时和 modDigest.cjs 计算模组摘要。
// 用法：先用 PowerShell 设置 $env:ELECTRON_RUN_AS_NODE='1'，再：
// & 'D:\Program Files (x86)\Folia\Folia.exe' tools\digest.cjs <模组目录>

const path = require('node:path');
const asarPath = process.env.FOLIA_ASAR || 'D:/Program Files (x86)/Folia/resources/app.asar';
const { computeModDigest } = require(path.join(asarPath, 'electron/modSystem/modDigest.cjs'));

const target = process.argv[2] || path.resolve(__dirname, '..');
console.log(computeModDigest(path.resolve(target)));