// 相同的世界坐标贯穿微距、接力与俯拍，两个绘制后端共用这套机位和倒牌角度。
import { clamp, mix, smooth } from './score.mjs';

export const COLS = 16;
export const ROWS = 31;
export const SIDE = COLS * 2;
export const W = SIDE / ROWS - 0.022;
export const H = 1.976;
export const D = 0.295;
const PITCH = 1.34;
const BRIDGE = 11;
const HALF_PI = Math.PI / 2;
const CHAIN_REST = Math.acos(D / PITCH);
const { cos, sin, atan2 } = Math;

function bend(x) {
    return (1.55 * sin(x * 0.187) + 0.65 * sin(x * 0.342)) * smooth(-3, -13, x);
}
function heading(x) {
    return atan2(bend(x + 0.1) - bend(x - 0.1), 0.2);
}

// 每张牌绕底部前棱转动，接触下一张时减速，最后相互搭靠。
function tilt(phase) {
    if (phase <= 0) return 0;
    if (phase >= 9) return CHAIN_REST;
    // 前一张牌的顶棱紧贴下一张背面，两张之间的法向距离等于牌厚。
    const contacts = Math.floor(phase);
    let angle = Math.asin((PITCH - D) / H) * (phase - contacts);
    for (let i = 0; i < contacts; i++) {
        angle += Math.asin((PITCH * Math.cos(angle) - D) / H);
    }
    return angle;
}

export function cameraFor(frame, count, aspect) {
    const { u, follow, t } = frame;
    const up = smooth(0.025, 0.84, u);
    const turn = smooth(0.07, 0.80, u);
    const x = (follow - count - BRIDGE + 0.32) * PITCH;
    const yaw = (0.602 + heading(x) * 0.86 + 0.09 * sin(t * 0.28)) * (1 - turn);
    const pitch = mix(0.302 + 0.066 * sin(t * 0.245 + 0.3), HALF_PI, smooth(0.005, 0.90, u));
    const close = Math.max(5.65, 4.45 / aspect);
    const full = SIDE / Math.min(0.794, 0.855 * aspect);
    const span = close * Math.pow(full / close, up);
    const aim = smooth(0, 0.805, u);
    const lead = (1 - smooth(0.21, 0.5, u)) * smooth(0, 0.24, u) * 3.3;
    const cx = mix(x + lead, SIDE / 2, aim);
    const cy = mix(0.88 + close * 0.176, D, up);
    const cz = mix(bend(x + lead), 0, aim);
    const shift = 0.036 * Math.min(1, aspect) * up;
    const lens = mix(1.65, 2.18, up);
    return { cx, cy, cz, yaw, pitch, span, lens, shift, aspect, up, distance: span * lens };
}

// F 为倒下方向，牌面法线由 -F 转向天顶。桥接区把节拍加速为整片的波前。
export function visitTiles(frame, score, emit) {
    const { t, u, step, follow } = frame;
    const n = score.steps.length;
    const origin = n + BRIDGE;
    const wave = mix(step, n, smooth(0, 0.25, u)) + (BRIDGE + 3) * clamp(u / 0.32) ** 1.16;
    const fade = 1 - smooth(0.46, 0.76, u);
    const first = Math.max(-15, Math.floor(mix(follow, n, smooth(0, .36, u))) - 18);
    const last = Math.min(origin, first + 47);
    if (fade > 0) {
        for (let id = first; id < last; id++) {
            const x = (id - origin) * PITCH;
            const phase = wave - id;
            const lit = u > 0 || frame.word || n === 0;
            const hot = lit ? smooth(-0.095, 0.005, phase) * (1 - smooth(0.93, 1, phase)) : 0;
            const fall = tilt(phase + 0.91);
            const hue = id % 7 === 5 ? 1 : 0;
            emit(x, bend(x), heading(x), fall, id, hue, hot, fade, -1);
        }
    }
    // 远处两道弧线给跟拍提供视差，尾奏时留出封面区域。
    const far = (1 - smooth(0, 0.3, u));
    if (far > 0) {
        for (let lane = 1; lane <= 2; lane++) {
            for (let j = -12; j <= 25; j++) {
                const k = Math.floor(follow) + j;
                const x = (k - origin) * PITCH + lane * 2;
                const a = x * 0.22 + lane * 2.2;
                const depth = -lane * 5.8 - 2.5 + 2.0 * cos(a);
                const fall = tilt(step - k - lane * 4 + 1.4 * sin(t * 0.44));
                emit(x, depth, atan2(-0.53 * sin(a), 1), fall, -100 - lane * 43 - j,
                    (k + lane) % 11 === 0 ? 2 : lane === 1 ? 1 : 0, 0, far*.5, -1);
            }
        }
    }
    if (u <= 0.055) return;
    const grow = smooth(0.055, 0.155, u);
    for (let c = 0; c < COLS; c++) {
        for (let r = 0; r < ROWS; r++) {
            const z = (r + 0.5) * SIDE / ROWS - SIDE / 2;
            const x = 2 * c;
            const arrival = 0.25 + (x + 0.56 * Math.abs(z) + 0.8 * sin(z * 0.38)) * 0.0146;
            const p = clamp((u - arrival) / 0.057);
            const angle = HALF_PI * (p < 0.86 ? p / 0.86 : 1 - 0.021 * sin((p - 0.86) * Math.PI / 0.14));
            const shade = (c + Math.floor(Math.abs(z) / 3)) % 6;
            const hue = shade === 0 ? 2 : shade === 1 || shade === 2 ? 1 : 0;
            emit(x, z, 0, angle, r * COLS + c, hue, smooth(-0.04, 0, u - arrival), grow, r * COLS + c);
        }
    }
}
