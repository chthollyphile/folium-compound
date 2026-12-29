'use strict';

// 桌面散步的固定动 / 停节拍：不再随机决定是否触发，也不再随机小跑。
// 激活后先静止，再按「移动 2 秒（走路，约 90px）→ 静止 20 秒」循环；
// 阶段二固定序列：每走 3 次后第 4 次改为小跑（1.5 秒约 120px，80px/s），随后重新计数。
const ROAM = Object.freeze({
  INITIAL_DELAY_MS: 8000,
  MOVE_DURATION_MS: 2000,
  JOG_DURATION_MS: 1500,
  REST_DURATION_MS: 20000,
  RESUME_DELAY_MS: 5000,
  SPEED_PX_PER_SEC: 45,
  JOG_SPEED_PX_PER_SEC: 80,
  JOG_EVERY: 4,
  EDGE_PAD: 8,
});

function modeForMove(completedWalks = 0) {
  const n = Number.isFinite(Number(completedWalks)) ? Math.max(0, Math.floor(Number(completedWalks))) : 0;
  return (n % ROAM.JOG_EVERY) === ROAM.JOG_EVERY - 1 ? 'jog' : 'walk';
}

function specForMode(mode = 'walk') {
  if (mode === 'jog') {
    return { mode: 'jog', durationMs: ROAM.JOG_DURATION_MS, speedPxPerSec: ROAM.JOG_SPEED_PX_PER_SEC };
  }
  return { mode: 'walk', durationMs: ROAM.MOVE_DURATION_MS, speedPxPerSec: ROAM.SPEED_PX_PER_SEC };
}

function planRoam({ boundsX, size, workArea, direction = 1, mode = 'walk' } = {}) {
  const area = workArea && typeof workArea === 'object' ? workArea : null;
  const areaX = Number(area && area.x);
  const areaWidth = Number(area && area.width);
  const sizeN = Math.max(1, Math.round(Number(size) || 0));
  const x0 = Math.round(Number(boundsX));
  if (!area || !Number.isFinite(areaX) || !Number.isFinite(areaWidth)) return null;
  if (!Number.isFinite(x0) || areaWidth <= sizeN) return null;

  const minX = Math.round(areaX + ROAM.EDGE_PAD);
  const maxX = Math.round(areaX + areaWidth - sizeN - ROAM.EDGE_PAD);
  if (maxX - minX < 24) return null;

  const startX = Math.max(minX, Math.min(maxX, x0));
  const roomLeft = Math.floor(startX - minX);
  const roomRight = Math.floor(maxX - startX);

  let dir = Number(direction) < 0 ? -1 : 1;
  let room = dir === 1 ? roomRight : roomLeft;
  if (room < 1) {
    dir = -dir;
    room = dir === 1 ? roomRight : roomLeft;
  }
  if (room < 1) return null;

  const spec = specForMode(mode);
  const desired = Math.round((spec.speedPxPerSec * spec.durationMs) / 1000);
  const distance = Math.min(room, desired);
  if (distance < 1) return null;
  const targetX = startX + dir * distance;

  return {
    direction: dir,
    nextDirection: -dir,
    startX,
    targetX,
    distance,
    durationMs: spec.durationMs,
    mode: spec.mode,
  };
}

module.exports = { ROAM, modeForMove, specForMode, planRoam };