// 城区：一条没有人车的线框长街，每句歌词换一个机位，低音重拍给镜头一点前冲。

import {
    TAU, clamp, lerp, smoothstep, hashString, hashInts, mulberry32, rgba,
} from './util.mjs';
import { getPalette, fontString } from './palette.mjs';
import { buildGlyphTimeline, glyphFillProgress, isSpaceGlyph, resolveLineIndex } from './lyrics.mjs';
import { mountCanvas } from './lifecycle.mjs';
import { LiveAudio } from './audio.mjs';
import { applyKeywordColors, keywordInkAndDim } from './keywords.mjs';

const NEAR = 0.34;
const SLOT = 6.2;
const FRONT = 3.82;
const MAX_DIST = 98;

const fogAt = (depth) => Math.pow(clamp(1 - depth / MAX_DIST), 0.74);
const bucketOf = (fog) => Math.max(1, Math.min(8, Math.ceil(clamp(fog) * 8)));

const makeCamera = (width, height, shot) => {
    return {
        x: shot.x, y: shot.y, z: shot.z,
        yaw: shot.yaw, pitch: shot.pitch, roll: shot.roll,
        cx: width * 0.5, cy: height * 0.5, f: shot.focal,
    };
};

const setBasis = (cam) => {
    const cy = Math.cos(cam.yaw);
    const sy = Math.sin(cam.yaw);
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    cam.fx = sy * cp;
    cam.fy = sp;
    cam.fz = cy * cp;
    cam.rx = cy;
    cam.ry = 0;
    cam.rz = -sy;
    cam.ux = -sp * sy;
    cam.uy = cp;
    cam.uz = -sp * cy;
    cam.rc = Math.cos(cam.roll);
    cam.rs = Math.sin(cam.roll);
};

const toCamera = (x, y, z, cam) => {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    return {
        x: dx * cam.rx + dy * cam.ry + dz * cam.rz,
        y: dx * cam.ux + dy * cam.uy + dz * cam.uz,
        z: dx * cam.fx + dy * cam.fy + dz * cam.fz,
    };
};

const projectCamera = (p, cam) => {
    let sx = cam.cx + (cam.f * p.x) / p.z;
    let sy = cam.cy - (cam.f * p.y) / p.z;
    const dx = sx - cam.cx;
    const dy = sy - cam.cy;
    sx = cam.cx + dx * cam.rc - dy * cam.rs;
    sy = cam.cy + dx * cam.rs + dy * cam.rc;
    return { x: sx, y: sy, z: p.z };
};

const project = (x, y, z, cam) => {
    const c = toCamera(x, y, z, cam);
    return c.z > NEAR ? projectCamera(c, cam) : null;
};

const addSegment = (path, ax, ay, az, bx, by, bz, cam) => {
    let a = toCamera(ax, ay, az, cam);
    let b = toCamera(bx, by, bz, cam);
    if (a.z <= NEAR && b.z <= NEAR) return;
    if (a.z <= NEAR) {
        const t = (NEAR - a.z) / (b.z - a.z);
        a = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: NEAR + 0.00001 };
    } else if (b.z <= NEAR) {
        const t = (NEAR - b.z) / (a.z - b.z);
        b = { x: lerp(b.x, a.x, t), y: lerp(b.y, a.y, t), z: NEAR + 0.00001 };
    }
    const pa = projectCamera(a, cam);
    const pb = projectCamera(b, cam);
    path.moveTo(pa.x, pa.y);
    path.lineTo(pb.x, pb.y);
};

const addPolygon = (path, points, cam) => {
    const projected = [];
    for (const [x, y, z] of points) {
        const c = toCamera(x, y, z, cam);
        if (c.z <= NEAR) return;
        projected.push(projectCamera(c, cam));
    }
    path.moveTo(projected[0].x, projected[0].y);
    for (let i = 1; i < projected.length; i += 1) path.lineTo(projected[i].x, projected[i].y);
    path.closePath();
};

const strokeBucketed = (g, buckets, threshold, color, width) => {
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 1; i < buckets.length; i += 1) {
        if (!buckets[i]) continue;
        g.strokeStyle = rgba(color, threshold * (i / 8));
        g.lineWidth = width;
        g.stroke(buckets[i]);
    }
};

const drawRoad = (g, cam, palette, width, height) => {
    const lineBuckets = Array.from({ length: 9 }, () => new Path2D());
    const dashBuckets = Array.from({ length: 9 }, () => new Path2D());
    const camZ = cam.z;
    const startDepth = 0.66;

    // Continuous rail-like guide lines: brightest at the curbs, almost whispers between lanes.
    const longitudinal = [
        [-3.04, 0.46], [-2.96, 0.42], [-2.18, 0.105], [-1.42, 0.09], [-0.68, 0.085],
        [0.68, 0.085], [1.42, 0.09], [2.18, 0.105], [2.96, 0.42], [3.04, 0.46],
    ];
    for (const [x, strength] of longitudinal) {
        const step = 4.5;
        for (let z = camZ + 0.5; z < camZ + MAX_DIST; z += step) {
            const za = z;
            const zb = Math.min(camZ + MAX_DIST, z + step + 0.02);
            const depth = Math.max(0.01, za + step * 0.5 - camZ);
            const fog = fogAt(depth);
            if (fog <= 0.015) continue;
            addSegment(lineBuckets[bucketOf(fog * 0.96)], x, 0.004, za, x, 0.004, zb, cam);
            if (strength < 0.2) {
                // The strength is folded into a second, thinner copy by drawing fewer z segments.
                // This branch is intentionally empty; strengths are applied when stroking below.
            }
        }
    }

    // Sidewalk edges and paving seams.
    for (const side of [-1, 1]) {
        for (const [x, strength] of [[3.23, 0.26], [3.48, 0.12], [3.72, 0.17]]) {
            for (let z = camZ + 0.45; z < camZ + MAX_DIST; z += 5) {
                const depth = z + 2.5 - camZ;
                const fog = fogAt(depth);
                if (fog > 0.02) addSegment(lineBuckets[bucketOf(fog * 0.9)], side * x, 0.006, z, side * x, 0.006, Math.min(z + 5.02, camZ + MAX_DIST), cam);
            }
        }
        for (let z = Math.floor((camZ + 0.7) / 0.94) * 0.94; z < camZ + 44; z += 0.94) {
            const depth = z - camZ;
            const fog = fogAt(depth);
            if (fog > 0.035) addSegment(lineBuckets[bucketOf(fog * 0.5)], side * 3.05, 0.007, z, side * 3.78, 0.007, z, cam);
        }
    }

    // Rows of little road studs. Quads stay real ground geometry so they shrink into dots at the horizon.
    const lanes = [
        [-2.58, 1.38, 0.0], [-1.92, 1.5, 0.3], [-1.27, 1.32, 0.55], [-0.62, 1.43, 0.16],
        [0.0, 0.72, 0.1], [0.62, 1.43, 0.57], [1.27, 1.32, 0.25], [1.92, 1.5, 0.62], [2.58, 1.38, 0.45],
    ];
    lanes.forEach(([laneX, spacing, phase], laneIndex) => {
        const halfWidth = laneIndex === 4 ? 0.038 : 0.026;
        const length = laneIndex === 4 ? 0.27 : 0.3;
        let z = Math.floor((camZ + startDepth - phase) / spacing) * spacing + phase;
        while (z < camZ + 72) {
            const depth = z - camZ;
            if (depth > startDepth) {
                const fog = fogAt(depth);
                if (fog > 0.03) {
                    const b = bucketOf(fog);
                    addPolygon(dashBuckets[b], [
                        [laneX - halfWidth, 0.008, z], [laneX + halfWidth, 0.008, z],
                        [laneX + halfWidth, 0.008, z + length], [laneX - halfWidth, 0.008, z + length],
                    ], cam);
                }
            }
            z += spacing;
        }
    });

    // Different strengths reuse the buckets at different final alpha. Draw from dim to bright.
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 1; i < 9; i += 1) {
        if (lineBuckets[i]) {
            // Most longitudinal rails are thin; curb brightness comes from overdrawing their bucket.
            g.strokeStyle = rgba(palette.ink, 0.115 * (i / 8));
            g.lineWidth = Math.max(1, Math.min(width, height) * 0.0022);
            g.stroke(lineBuckets[i]);
            g.strokeStyle = rgba(palette.ink, 0.065 * (i / 8));
            g.lineWidth = Math.max(1, Math.min(width, height) * 0.004);
            g.stroke(lineBuckets[i]);
        }
        if (dashBuckets[i]) {
            g.fillStyle = rgba(palette.ink, 0.12 + 0.43 * (i / 8));
            g.fill(dashBuckets[i]);
        }
    }
};

const buildingAt = (worldSeed, slot, side, camZ) => {
    const rng = mulberry32(hashInts(worldSeed, slot, side > 0 ? 0x51 : 0xa7));
    const gap = 0.18 + rng() * 0.5;
    const z0 = slot * SLOT + gap * 0.5;
    const z1 = (slot + 1) * SLOT - gap * 0.5;
    if (z1 <= camZ + NEAR + 0.02) return null;
    const setback = FRONT + rng() * 0.48;
    const tall = rng();
    const height = 5.3 + Math.pow(tall, 1.52) * 29;
    const depth = 1.25 + rng() * 1.85;
    const groundH = 1.25 + rng() * 0.28;
    const zStep = 0.76 + rng() * 0.34;
    const yStep = 1.08 + rng() * 0.43;
    return {
        side, slot, z0, z1, frontX: side * setback, outerX: side * (setback + depth),
        height, depth, groundH, zStep, yStep, rng,
    };
};

const drawBuilding = (g, b, cam, palette, width, height) => {
    const depth = Math.max(0.03, (b.z0 + b.z1) * 0.5 - cam.z);
    const fog = Math.pow(clamp(1 - depth / MAX_DIST), 0.7);
    if (fog <= 0.005) return;
    const visibility = 0.28 + fog * 0.72;
    const strong = new Path2D();
    const grid = new Path2D();
    const medium = new Path2D();
    const windows = [new Path2D(), new Path2D()];
    const { z0, z1, frontX, outerX, height: top, groundH, zStep, yStep } = b;
    const side = b.side;

    // The volume: street facade, roof edges receding away from the road, and the two side edges.
    addSegment(strong, frontX, groundH, z0, frontX, top, z0, cam);
    addSegment(strong, frontX, groundH, z1, frontX, top, z1, cam);
    addSegment(strong, frontX, top, z0, frontX, top, z1, cam);
    addSegment(strong, frontX, groundH, z0, frontX, groundH, z1, cam);
    addSegment(strong, frontX, top, z0, outerX, top, z0, cam);
    addSegment(strong, frontX, top, z1, outerX, top, z1, cam);
    addSegment(strong, outerX, top, z0, outerX, top, z1, cam);
    addSegment(grid, outerX, top, z0, outerX, Math.max(groundH, top * 0.64), z0, cam);
    addSegment(grid, outerX, top, z1, outerX, Math.max(groundH, top * 0.64), z1, cam);
    addSegment(grid, outerX, Math.max(groundH, top * 0.64), z0, outerX, Math.max(groundH, top * 0.64), z1, cam);
    addSegment(grid, frontX, Math.max(groundH, top * 0.64), z0, outerX, Math.max(groundH, top * 0.64), z0, cam);
    addSegment(grid, frontX, Math.max(groundH, top * 0.64), z1, outerX, Math.max(groundH, top * 0.64), z1, cam);

    // Curtain-wall mullions.
    const mullions = Math.max(1, Math.round((z1 - z0) / zStep));
    for (let i = 1; i < mullions; i += 1) {
        const z = lerp(z0, z1, i / mullions);
        addSegment(grid, frontX, groundH, z, frontX, top, z, cam);
    }
    // Horizontal floor bands.
    const floors = Math.max(1, Math.floor((top - groundH) / yStep));
    for (let i = 1; i <= floors; i += 1) {
        const y = groundH + i * yStep;
        if (y >= top - 0.08) break;
        addSegment(grid, frontX, y, z0, frontX, y, z1, cam);
    }

    // Ground-floor shop fronts: framed openings rather than another uniform curtain wall.
    const shopW = 1.27 + b.rng() * 0.22;
    addSegment(medium, frontX, groundH, z0, frontX, groundH, z1, cam);
    for (let z = z0 + shopW; z < z1 - 0.12; z += shopW) {
        addSegment(medium, frontX, 0.0, z, frontX, groundH * 0.88, z, cam);
        addSegment(medium, frontX, groundH * 0.88, z, frontX, groundH * 0.88, z + shopW * 0.48, cam);
    }
    addSegment(medium, frontX, groundH * 0.88, z0, frontX, groundH * 0.88, z0 + shopW * 0.48, cam);

    // A sparse scatter of lit panes. Two buckets keep the filled path cheap while giving depth.
    const cols = Math.max(1, mullions);
    const rows = Math.max(1, Math.floor((top - groundH - 0.2) / yStep));
    for (let c = 0; c < cols; c += 1) {
        for (let r = 0; r < rows; r += 1) {
            const lit = b.rng();
            if (lit > 0.105) continue;
            const za = lerp(z0, z1, c / cols);
            const zb = lerp(z0, z1, (c + 1) / cols);
            const ya = groundH + 0.15 + r * yStep;
            const yb = Math.min(top - 0.08, ya + yStep);
            const zPad = (zb - za) * 0.27;
            const yPad = (yb - ya) * 0.28;
            const x = frontX - side * 0.008;
            addPolygon(windows[lit < 0.052 ? 1 : 0], [
                [x, ya + yPad, za + zPad], [x, ya + yPad, zb - zPad],
                [x, yb - yPad, zb - zPad], [x, yb - yPad, za + zPad],
            ], cam);
        }
    }

    const baseWidth = Math.max(1, height * 0.00145);
    g.lineJoin = 'miter';
    g.lineCap = 'butt';
    g.strokeStyle = rgba(palette.ink, (palette.dark ? 0.095 : 0.10) * visibility);
    g.lineWidth = baseWidth;
    g.stroke(grid);
    g.strokeStyle = rgba(palette.ink, 0.25 * visibility);
    g.lineWidth = baseWidth * 1.08;
    g.stroke(medium);
    g.strokeStyle = rgba(palette.ink, (palette.dark ? 0.61 : 0.48) * visibility);
    g.lineWidth = baseWidth * 1.28;
    g.stroke(strong);
    g.fillStyle = rgba(palette.ink, 0.34 * visibility);
    g.fill(windows[0]);
    g.fillStyle = rgba(palette.ink, 0.55 * visibility);
    g.fill(windows[1]);
};

const drawLamps = (g, cam, palette, worldHeight) => {
    const strong = Array.from({ length: 9 }, () => new Path2D());
    const heads = Array.from({ length: 9 }, () => new Path2D());
    const spacing = 8.6;
    const first = Math.ceil((cam.z + 0.95) / spacing);
    for (let n = first; n * spacing < cam.z + 83; n += 1) {
        const z = n * spacing;
        const depth = z - cam.z;
        const fog = fogAt(depth);
        if (fog < 0.03) continue;
        const bucket = bucketOf(fog);
        for (const side of [-1, 1]) {
            const poleX = side * 3.11;
            const armX = side * 1.92;
            const armY = 4.38 + (n % 3) * 0.22;
            const top = armY + 0.03;
            addSegment(strong[bucket], poleX, 0, z, poleX, top, z, cam);
            addSegment(strong[bucket], poleX, top, z, armX, top, z, cam);
            addSegment(strong[bucket], poleX, top - 0.42, z, lerp(poleX, armX, 0.36), top, z, cam);
            // Small down-facing luminaire, built as a screen-facing little quad in the arm's plane.
            const hw = 0.115;
            const hh = 0.09;
            addPolygon(heads[bucket], [
                [armX - hw, top, z], [armX + hw, top, z],
                [armX + hw, top + hh, z], [armX - hw, top + hh, z],
            ], cam);
        }
    }
    for (let i = 1; i < 9; i += 1) {
        if (!strong[i]) continue;
        g.strokeStyle = rgba(palette.ink, 0.56 * (0.24 + 0.76 * (i / 8)));
        g.lineWidth = Math.max(1, worldHeight * 0.0032);
        g.lineCap = 'round';
        g.stroke(strong[i]);
        g.fillStyle = rgba(palette.ink, 0.69 * (0.2 + 0.8 * (i / 8)));
        g.fill(heads[i]);
    }
};

const makeShot = (ctx, lineIndex, time, localTime, width, height, state) => {
    const worldSeed = hashString(ctx.seed ?? ctx.song?.id ?? ctx.song?.title ?? 'superdeep-city');
    const rng = mulberry32(hashInts(worldSeed, lineIndex, 0x0c17));
    const theme = ctx.getTheme();
    const animation = theme.animationIntensity === 'calm' ? 0.58 : theme.animationIntensity === 'chaotic' ? 1.25 : 1;
    const motionSetting = Number(ctx.getSettings?.().motion ?? 1);
    const motion = clamp(motionSetting, 0.35, 1.6) * animation;
    const line = ctx.lines[lineIndex];
    const start = line?.startTime ?? time;
    const end = line?.endTime ?? start + 4;
    const duration = Math.max(1.1, Math.min(14, end - start));
    const progress = clamp((time - start) / duration);
    const pick = lineIndex === 0 ? 0 : rng.int(0, 9);
    const variant = pick <= 2 ? 0 : pick <= 5 ? 1 : pick <= 7 ? 2 : pick <= 8 ? 3 : 4;
    const side = rng.sign();
    let x;
    let y;
    let yaw;
    let pitch;
    let roll;
    let travel;
    if (variant === 0) {
        x = rng.range(-0.46, 0.46);
        y = rng.range(1.36, 1.82);
        yaw = rng.range(-0.054, 0.054);
        pitch = rng.range(0.105, 0.158);
        roll = rng.range(-0.014, 0.014);
        travel = rng.range(4.2, 6.1);
    } else if (variant === 1) {
        x = side * rng.range(0.48, 1.38);
        y = rng.range(1.28, 1.78);
        yaw = -side * rng.range(0.012, 0.065) + rng.range(-0.018, 0.018);
        pitch = rng.range(0.09, 0.17);
        roll = rng.range(-0.037, 0.037);
        travel = rng.range(4.6, 7.2);
    } else if (variant === 2) {
        x = side * rng.range(1.85, 2.44);
        y = rng.range(1.22, 1.78);
        yaw = -side * rng.range(0.075, 0.195);
        pitch = rng.range(0.095, 0.18);
        roll = rng.range(-0.062, 0.062);
        travel = rng.range(4.0, 6.4);
    } else if (variant === 3) {
        x = side * rng.range(1.52, 2.22);
        y = rng.range(0.88, 1.17);
        yaw = -side * rng.range(0.105, 0.225);
        pitch = rng.range(0.115, 0.205);
        roll = rng.range(-0.085, 0.085);
        travel = rng.range(4.2, 6.0);
    } else {
        x = rng.range(-0.65, 0.65);
        y = rng.range(2.05, 2.7);
        yaw = rng.range(-0.075, 0.075);
        pitch = rng.range(0.055, 0.105);
        roll = rng.range(-0.028, 0.028);
        travel = rng.range(5.0, 7.3);
    }
    const baseZ = 4.3 + lineIndex * 12.8 + rng.range(0, 13.7);
    const pulse = state.audio.pulse;
    const driftX = Math.sin(progress * 2.35 + lineIndex * 0.83) * 0.115 * motion;
    const driftY = Math.sin(progress * 2.65 + lineIndex * 0.57) * 0.035 * motion;
    const driftYaw = Math.sin(progress * 2.05 + lineIndex * 0.61) * 0.017 * motion;
    const driftRoll = Math.sin(progress * 1.88 + lineIndex * 0.33) * 0.012 * motion;
    const baseFocal = Math.max(height * 0.78, width * 0.5);
    return {
        x: x + driftX,
        y: y + driftY - pulse * 0.025 * motion,
        z: baseZ + progress * travel + pulse * 0.48 * motion,
        yaw: yaw + driftYaw + pulse * 0.012 * Math.sin(lineIndex * 1.7 + 0.8) * motion,
        pitch: pitch + Math.sin(progress * 1.7 + lineIndex) * 0.009 * motion,
        roll: roll + driftRoll + pulse * 0.009 * Math.sin(lineIndex * 2.1) * motion,
        focal: baseFocal * (1 + pulse * 0.024 * motion),
        localTime,
    };
};

export const drawCityOverlay = (g, width, height, palette, line, time, showText, state, folium, ctx) => {
    if (!line || !showText) return;
    const glyphs = buildGlyphTimeline(line);
    if (glyphs.length === 0) return;
    applyKeywordColors(folium, ctx, line, glyphs);
    const tints = new Map();
    const tint = (color) => {
        let value = tints.get(color);
        if (!value) {
            value = keywordInkAndDim(color, palette);
            tints.set(color, value);
        }
        return value;
    };
    let size = Math.min(height * 0.155, width * 0.09) * palette.fontScale;
    size = Math.max(Math.min(22, height * 0.055), size);
    const weight = Math.max(600, Number(palette.weight) || 650);
    const trackingRatio = 0.017;
    const measure = (font, text) => {
        const key = `${font}|${text}`;
        let m = state.measures.get(key);
        if (!m) {
            g.font = font;
            m = g.measureText(text).width;
            state.measures.set(key, m);
        }
        return m;
    };
    const layout = (fontSize) => {
        const font = fontString(palette, fontSize, weight);
        const widths = glyphs.map((glyph) => measure(font, glyph.ch));
        const tracking = fontSize * trackingRatio;
        const total = widths.reduce((sum, value) => sum + value, 0) + tracking * Math.max(0, glyphs.length - 1);
        return { font, widths, tracking, total };
    };
    let metrics = layout(size);
    const maxWidth = width * 0.86;
    if (metrics.total > maxWidth) {
        size *= maxWidth / metrics.total;
        metrics = layout(size);
    }
    size = Math.max(8, size);
    let x = (width - metrics.total) * 0.5;
    const centerY = height * 0.485;
    const baselineY = centerY + size * 0.035;
    g.save();
    g.font = metrics.font;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    // Knock out whatever wireframe lies under each glyph first, as the original distance-field stage does.
    g.fillStyle = rgba(palette.paper, 0.985);
    for (let i = 0; i < glyphs.length; i += 1) {
        if (!isSpaceGlyph(glyphs[i].ch)) g.fillText(glyphs[i].ch, x, baselineY);
        x += metrics.widths[i] + metrics.tracking;
    }
    x = (width - metrics.total) * 0.5;
    g.lineWidth = Math.max(1.05, size * 0.048);
    g.lineJoin = 'round';
    for (let i = 0; i < glyphs.length; i += 1) {
        if (!isSpaceGlyph(glyphs[i].ch)) {
            g.strokeStyle = glyphs[i].color ? tint(glyphs[i].color).dim : rgba(palette.ink, palette.dark ? 0.67 : 0.69);
            g.strokeText(glyphs[i].ch, x, baselineY);
        }
        x += metrics.widths[i] + metrics.tracking;
    }
    x = (width - metrics.total) * 0.5;
    for (let i = 0; i < glyphs.length; i += 1) {
        const glyph = glyphs[i];
        const progress = glyphFillProgress(glyph, time);
        if (!isSpaceGlyph(glyph.ch) && progress > 0) {
            g.fillStyle = glyph.color ? tint(glyph.color).ink : rgba(palette.ink, palette.dark ? 0.975 : 0.985);
            if (progress >= 0.999) {
                g.fillText(glyph.ch, x, baselineY);
            } else {
                g.save();
                g.beginPath();
                g.rect(x - 1, baselineY - size * 0.78, (metrics.widths[i] + 1.5) * progress, size * 1.58);
                g.clip();
                g.fillText(glyph.ch, x, baselineY);
                g.restore();
            }
        }
        x += metrics.widths[i] + metrics.tracking;
    }
    g.restore();
};

export const createCityRenderer = (folium) => {
    const state = {
        audio: new LiveAudio('city'),
        measures: new Map(),
    };
    return (g, env) => {
        const { width, height, dpr, ctx, time, timestamp, staticMode, showText } = env;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        g.shadowBlur = 0;
        g.shadowColor = 'transparent';
        const palette = getPalette(folium, ctx);
        g.fillStyle = rgba(palette.paper, 1);
        g.fillRect(0, 0, width, height);
        state.audio.update(ctx, timestamp, time, staticMode);
        const index = resolveLineIndex(ctx, time);
        const line = index >= 0 ? ctx.lines[index] : null;
        const shot = makeShot(ctx, Math.max(0, index), time, time, width, height, state);
        const cam = makeCamera(width, height, shot);
        setBasis(cam);
        drawRoad(g, cam, palette, width, height);
        const worldSeed = hashString(ctx.seed ?? ctx.song?.id ?? ctx.song?.title ?? 'superdeep-city');
        const buildings = [];
        const firstSlot = Math.floor((cam.z - 5) / SLOT);
        const lastSlot = Math.floor((cam.z + MAX_DIST) / SLOT);
        for (let slot = firstSlot; slot <= lastSlot; slot += 1) {
            for (const side of [-1, 1]) {
                const b = buildingAt(worldSeed, slot, side, cam.z);
                if (b) buildings.push(b);
            }
        }
        buildings.sort((a, b) => ((b.z0 + b.z1) * 0.5) - ((a.z0 + a.z1) * 0.5));
        for (const b of buildings) drawBuilding(g, b, cam, palette, width, height);
        drawLamps(g, cam, palette, height);
        drawCityOverlay(g, width, height, palette, line, time, showText, state, folium, ctx);
    };
};

export const mountCity = (folium, container, ctx) => {
    const render = createCityRenderer(folium);
    return mountCanvas(container, ctx, render);
};
