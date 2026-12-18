'use strict';
// World origin at the spindle. X points right, Y toward the front edge, Z up.
// The cache holds the stationary geometry at the current camera position.
window.createTurntable = function createTurntable(big) {
  const radians = Math.PI / 180,
    turn = Math.PI * 2;
  const clamp = (n, a, b) => Math.max(a, Math.min(n, b));
  let az, elev, phase, accent, playing, arm, up;
  const cache = document.createElement('canvas');
  cache.width = big.width;
  cache.height = big.height;
  const large = big.getContext('2d');
  const stationary = cache.getContext('2d');
  const k = big.width / 128;
  let c = stationary,
    ca,
    sa,
    ce,
    se,
    scale;
  const cs = Math.cos,
    sn = Math.sin;
  const P = (x, y, z) => {
    const u = ca * x - sa * y,
      v = sa * x + ca * y;
    const lens = (scale * 298) / (298 - v * ce - z * se);
    return [52 + u * lens, 50 + (v * se - z * ce) * lens];
  };
  const xy = (points, z) => points.map(([x, y]) => P(x, y, z));
  function camera() {
    ca = cs(az * radians);
    sa = sn(az * radians);
    ce = cs(elev * radians);
    se = sn(elev * radians);
    scale = 1;
    for (const x of [-32, 60])
      for (const y of [-33, 33])
        for (const z of [-12, 6]) {
          const [u, v] = P(x, y, z);
          scale = Math.min(
            scale,
            46 / Math.max(0.1, 52 - u),
            66 / Math.max(0.1, u - 52),
            38.4 / Math.max(0.1, v - 50),
            43.5 / Math.max(0.1, 50 - v)
          );
        }
  }
  function profile(x1, y1, x2, y2, r) {
    const out = [];
    const corners = [
      [x2 - r, y1 + r],
      [x2 - r, y2 - r],
      [x1 + r, y2 - r],
      [x1 + r, y1 + r],
    ];
    for (let i = 0; i < 4; i++)
      for (let j = 0; j <= 10; j++) {
        const a = ((i - 1 + j / 10) * Math.PI) / 2;
        out.push([corners[i][0] + r * cs(a), corners[i][1] + r * sn(a)]);
      }
    return out;
  }
  const circle = (x, y, r, n = 48) =>
    Array.from({ length: n }, (_, i) => [x + r * cs((turn * i) / n), y + r * sn((turn * i) / n)]);
  function trace(pts, close = true) {
    c.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
    if (close) c.closePath();
  }
  function fill(pts, material) {
    trace(pts);
    c.fillStyle = material;
    c.fill();
  }
  function stroke(pts, color, width, close = false) {
    trace(pts, close);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  function colors(g, items) {
    items.forEach((it, i) =>
      Array.isArray(it) ? g.addColorStop(it[0], it[1]) : g.addColorStop(i / (items.length - 1), it)
    );
    return g;
  }
  function grad(a, b, stops) {
    return colors(c.createLinearGradient(...a, ...b), stops);
  }
  function glint(pts, palette, tilted = false) {
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    return grad(
      [Math.min(...xs), tilted ? Math.min(...ys) : 0],
      [Math.max(...xs), tilted ? Math.max(...ys) : 0],
      palette
    );
  }
  const steel = [
    '#38383a', '#a0a4a8', '#f9f8ef', '#989794', '#59595d',
    '#83817d', '#e6e3da', '#99988d', '#313338',
  ];
  const nickel = ['#ebe0bd', '#fffcf7', '#bcb6aa', '#eeeee9', '#bbb9b0', '#807e7a'];
  const charcoal = ['#0b0c0f', '#494a4a', '#191a1d', '#303238', '#101115', '#252529', '#0a0c0e'];
  const chrome = ['#454851', '#b7babe', '#f6f4e9', '#adabb1', '#faf8ee', '#55565b', '#989899'];
  function sides(top, bottom, coat) {
    const n = top.length;
    const show = top.map(([x, y], i) => {
      const [x1, y1] = top[(i + 1) % n],
        [x2, y2] = bottom[i];
      return (x1 - x) * (y2 - y) - (y1 - y) * (x2 - x) < 0;
    });
    const start = show.findIndex((v, i) => v && !show[(i + n - 1) % n]);
    if (start < 0) return;
    const a = [top[start]],
      b = [bottom[start]];
    for (let j = 0; j < n && show[(start + j) % n]; j++) {
      const idx = (start + j + 1) % n;
      a.push(top[idx]);
      b.push(bottom[idx]);
    }
    fill(a.concat(b.reverse()), Array.isArray(coat) ? glint(top, coat) : coat);
  }
  function solid(points, low, high, skin, cap) {
    const top = xy(points, high);
    sides(top, xy(points, low), skin);
    if (cap) fill(top, Array.isArray(cap) ? glint(top, cap, true) : cap);
    return top;
  }
  const cylinder = (x, y, r, b, t, skin, cap) => solid(circle(x, y, r, r > 24 ? 144 : 48), b, t, skin, cap);
  function cap(x, y, z, r, cl) {
    fill(xy(circle(x, y, r, r > 6 ? 100 : 28), z), cl);
  }
  function spot(x, y, z, r, cl) {
    const pos = P(x, y, z);
    c.beginPath();
    c.arc(...pos, r * scale, 0, turn);
    c.fillStyle = cl;
    c.fill();
  }
  function shadow(x, y, z, r, size, alpha = 0.55) {
    for (let i = 5; i > 0; i--)
      cap(x, y, z, r + (size * i) / 5, 'rgba(18,12,9,' + (alpha * (6 - i)) / 12 + ')');
  }
  function deck() {
    for (const x of [-24, 52])
      for (const y of [-25, 25]) {
        cylinder(x, y, 5.6, -15.2, -13.5, charcoal, '#41414a');
        cylinder(x, y, 5.4, -13.6, -12.8, steel, '#666');
        cylinder(x, y, 6, -12.82, -10, charcoal, '#383838');
      }
    const rim = profile(-32, -33, 60, 33, 4.1);
    solid(profile(-30, -31, 58, 31, 3.6), -12, -9.3, charcoal, '#35322f');
    solid(profile(-31.2, -32.25, 59.2, 32.25, 4), -10.8, -9.55, ['#514e4b', '#98938a', '#423e3a', '#797168', '#302e2c'], '#2d2523');
    solid(rim, -9.95, -9.45, '#58554e', '#b8ada0');
    const top = xy(rim, -4.85);
    const xs = top.map((p) => p[0]), left = Math.min(...xs), right = Math.max(...xs);
    const edge = P(az < 0 ? -30 : 58, 32, -4.85)[0];
    const cut = clamp((edge - left) / (right - left), 0.036, 0.964);
    const side = az < 0
      ? [[0, '#777067'], [cut * 0.6, '#8e8376'], [cut - 0.033, '#afa594'], [cut, '#dad4c7'], [cut + 0.03, '#c0b5a7'], [0.75, '#a29a8f'], [1, '#777065']]
      : [[0, '#b9ad9e'], [0.27, '#c4bbad'], [cut - 0.03, '#92887e'], [cut, '#c9c0b2'], [cut + 0.03, '#766e64'], [1, '#645e59']];
    solid(rim, -9.5, -4.85, side, '#c3bcb3');
    const lid = profile(-31.42, -32.42, 59.42, 32.42, 3.62);
    sides(xy(lid, -4.25), top, ['#a3998a', '#f6f3ed', '#fffdf8', '#cbc2b5', '#f7f5e8', '#abaaa4']);
    const surface = xy(lid, -4.25);
    fill(surface, glint(surface, ['#dfd8cd', '#f5efe2', '#d2c8bc', '#c3baad', '#b3ac9f'], true));
    stroke(surface, '#fffaeaa8', 0.26, true);
    c.save();
    trace(surface);
    c.clip();
    for (let i = 0; i < 177; i++) {
      const y = -32.5 + i * 0.37;
      stroke([P(-32, y, -4.25), P(60, y, -4.25)], i % 2 ? '#624c310e' : '#ffffff37', 0.13);
    }
    c.restore();
    for (const [x, y] of [[-28, -29], [-28, 29], [56, -29], [56, 29]]) {
      cap(x, y, -4.18, 0.82, '#746f68');
      cap(x - 0.05, y - 0.04, -4.15, 0.65, '#e0dbcd');
      stroke([P(x - 0.38, y + 0.24, -4.12), P(x + 0.38, y - 0.24, -4.12)], '#575756', 0.21);
    }
    shadow(0.55, 1, -4.23, 29.8, 2, 0.68);
    cylinder(0, 0, 30.3, -4.12, -3.2, charcoal, '#111319');
    cylinder(0, 0, 30.2, -3.34, -0.88, steel, '#dadada');
    for (let r = 0; r < 2; r++)
      for (let j = 0; j < 144; j++) {
        const t = ((j + 0.5 * r) * turn) / 144;
        if (sn(t + az * radians) < 0.12) continue;
        spot(30.22 * cs(t), 30.22 * sn(t), -2.62 + r * 0.91, 0.28, '#171517bc');
      }
    cylinder(0, 0, 30.15, -1.05, -0.65, '#f4f1e6', nickel);
    cylinder(0, 0, 29.1, -0.68, -0.19, '#17181b', '#343638');
    cylinder(0, 0, 28.6, -0.39, 0, '#070808', '#101015');
    const disk = xy(circle(0, 0, 28.48, 144), 0);
    fill(disk, glint(disk, ['#090b0d', '#28272b', '#0d0d11', '#1c1d21', '#060709'], true));
    for (let j = 0; j < 34; j++) {
      const rad = 10.48 + j * 0.52;
      const grooved = j !== 10 && j !== 21 && j !== 26;
      stroke(xy(circle(0, 0, rad, 110), 0.01), grooved ? (j % 3 ? '#b2b5b22b' : '#d8dcdb42') : '#030307bf', grooved ? 0.147 : 0.47, true);
    }
    if (c.createConicGradient) {
      const gl = colors(c.createConicGradient((az + 9) * radians, ...P(0, 0, 0)), [
        [0, '#ded9d000'], [0.07, '#d4c3b309'], [0.15, '#ead3c72d'], [0.186, '#faf8ee45'], [0.218, '#eae6d910'],
        [0.26, '#00000000'], [0.366, '#dbe0fd09'], [0.415, '#bec7de31'], [0.466, '#a4c7de00'], [0.55, '#eaeaff03'],
        [0.637, '#edf3fc33'], [0.69, '#b7d5ff5f'], [0.737, '#afc6f315'], [0.78, '#00000000'], [0.84, '#00000000'],
        [0.898, '#f5dad027'], [0.925, '#f8d4c309'], [1, '#ded9d000'],
      ]);
      fill(disk, gl);
    }
    stroke(disk, '#caa58488', 0.16, true);
    cap(0, 0, 0.02, 10.3, '#17161a');
    stroke(xy(circle(0, 0, 10.14, 96), 0.03), '#aaaab6a1', 0.19, true);
    cap(0, 0, 0.03, 9.5, '#06070a');
    solid(profile(50.7, -9.4, 54, 11, 0.8), -4.23, -4.13, '#aba093', '#6b665b');
    fill(xy(profile(51.35, -9, 53.38, 10.6, 0.72), -4.09), '#1b1b20');
    for (let i = -4; i <= 4; i++)
      stroke([P(54.65, i * 2, -4.1), P(i % 2 ? 55.65 : 56.5, i * 2, -4.1)], '#605849', 0.34);
    solid(profile(49.15, -2.5, 55.52, 1, 0.52), -4.12, -2.1, steel, nickel);
    stroke([P(49.8, -0.8, -2), P(54.94, -0.8, -2)], '#3b3631', 0.42);
    shadow(44.8, 1.2, -4.15, 2.24, 1);
    cylinder(45, 1, 2.25, -4.23, 0.94, charcoal, '#343536');
    solid(profile(41.9, -0.4, 48.1, 2.5, 0.67), 0.9, 2.55, chrome, '#434446');
    shadow(52.42, 24.5, -4.12, 4.7, 1.45);
    cylinder(52, 23.5, 4.95, -4.18, -3.52, charcoal, '#3a3a37');
    cylinder(52, 23.5, 4.38, -3.41, 0.22, steel, nickel);
    stroke(xy(circle(52, 23.5, 3.92), 0.27), '#fffff4', 0.22, true);
    stroke([P(51.55, 21.52, 0.25), P(50.81, 19.5, 0.25)], '#313232', 0.66);
    shadow(36.7, 24.4, -4.19, 3.4, 1.2);
    cylinder(36.5, 24, 3.6, -4.22, -3.58, chrome, '#262424');
    cylinder(36.5, 24, 2.7, -3.55, -3.18, charcoal, '#302f2b');
    shadow(45.55, -20.8, -4.2, 7.66, 1.51);
    cylinder(45, -22, 7.68, -4.18, -2.44, charcoal, '#676461');
    cylinder(45, -22, 7.3, -2.6, -1.08, steel, nickel);
    cylinder(45, -22, 6.2, -1.11, 2, charcoal, '#333330');
    cylinder(45, -22, 5.37, 1.83, 3.92, steel, '#928c88');
  }
  function record() {
    const co = cs(phase), si = sn(phase);
    const rot = ([x, y]) => [co * x - si * y, si * x + co * y];
    const label = (points) => xy(points.map(rot), 0.09);
    cap(0, 0, 0.065, 9, accent);
    const start = Math.asin(0.2);
    const paper = Array.from({ length: 50 }, (_, i) => {
      const a = Math.PI + start + (i / 49) * (Math.PI - 2 * start);
      return [9 * cs(a), 9 * sn(a)];
    });
    fill(label(paper), '#fff4cf');
    fill(label([[-6, -5], [1, -5], [1, -3.6], [-6, -3.6]]), '#271917');
    fill(label([[-6, -3.25], [1, -3.25], [1, -2.6], [-6, -2.6]]), '#675451');
    fill(label(circle(0, 5.5, 1.3, 20)), '#fff4cf');
    cap(0.45, 0.36, 0.12, 1.6, '#2d191b99');
    cylinder(0, 0, 1.16, 0.12, 1.48, steel, nickel);
    spot(-0.25, -0.2, 1.52, 0.52, '#fffcf1');
    cap(36.5, 24, -3.12, 1.92, playing ? '#ff8030' : '#605345');
    if (playing) {
      const p = P(36.5, 24, -3.1);
      const g = colors(c.createRadialGradient(...p, 0, ...p, scale * 5.2), ['#fff4b1', '#ff751653', '#f7420000']);
      spot(36.5, 24, -3.1, 5.2, g);
      cap(36.5, 24, -3.06, 1.22, '#ffcd73');
    }
  }
  function tonearm() {
    const co = cs(arm * radians), si = sn(arm * radians);
    const swing = ([x, y]) => [45 + co * x - si * y, -22 + si * x + co * y];
    const tube = [[4.45, -8.9], [0, 0], [-11.95, 23.95], [-13.42, 26.9], [-15.2, 29.15], [-17.5, 31.5], [-23, 37]];
    const path = tube.map(swing);
    const zHead = 3.28 + up * 2.95;
    const tip = swing([-23, 37]);
    const shade = path.map(([x, y]) => P(x + 1, y + 1.6, Math.hypot(x, y) < 30 ? 0 : -3.93));
    stroke(shade, '#29191724', 4 * scale);
    stroke(shade, '#0b0b112b', 2.5 * scale);
    stroke(shade.slice(-2), '#150e0d69', 5.2 * scale);
    const line = path.map(([x, y], i) => P(x, y, 5.54 + ((zHead - 5.54) * tube[i][1]) / 37));
    const offset = (dx, dy) => line.map(([x, y]) => [x + dx * scale, y + dy * scale]);
    stroke(offset(0.24, 0.42), '#282324', 3.25 * scale);
    stroke(line, '#777678', 2.82 * scale);
    stroke(offset(-0.18, -0.2), '#e6e5de', 1.83 * scale);
    stroke(offset(-0.5, -0.34), '#fffef0', 0.65 * scale);
    const head = (x, y, w, h, r = 0.25) =>
      profile(x - w / 2, y - h / 2, x + w / 2, y + h / 2, r).map(([u, v]) =>
        swing([-23 + (u - v) * 0.707107, 37 + (u + v) * 0.707107])
      );
    const tail = (y, w, h) =>
      profile(-w / 2, y - h / 2, w / 2, y + h / 2, 0.27).map(([u, v]) =>
        swing([0.89443 * u - 0.44721 * v, 0.44721 * u + 0.89443 * v])
      );
    solid(tail(-8.15, 7.58, 4.65), 2.41, 8.06, charcoal, ['#36363a', '#76787b', '#2e3033', '#121215']);
    solid(tail(-6.03, 7.66, 0.8), 2.47, 8.07, steel, chrome);
    solid(tail(-10.25, 7.6, 0.79), 2.53, 8.05, steel, chrome);
    cylinder(45, -22, 4.48, 3.88, 6.65, charcoal, nickel);
    cylinder(45, -22, 3.7, 6.52, 7.28, steel, '#454443');
    cylinder(45, -22, 3.38, 7.2, 7.82, chrome, nickel);
    cap(45, -22, 7.86, 1.64, '#5b5957');
    cap(45, -22, 7.87, 1.32, '#cecdc3');
    stroke([P(...swing([-0.95, 0.7]), 7.91), P(...swing([0.95, -0.7]), 7.91)], '#373433', 0.4 * scale);
    stroke([P(...tip, zHead - 1.28), P(...tip, zHead - 3.25)], '#ded3b8', 0.64 * scale);
    solid(head(0, 0, 3.14, 3.7), zHead - 2.52, zHead - 1.29, ['#85552d', '#ffbe61', '#97502b'], '#efae69');
    solid(head(0, -2.25, 5.15, 8.28, 0.62), zHead - 1.5, zHead + 1.48, charcoal, ['#403d39', '#272624', '#464542']);
    solid(head(0, 0.05, 4.49, 3.41, 0.42), zHead + 0.96, zHead + 1.61, ['#917b5a', '#e5c98a', '#8a694e'], ['#a69774', '#f4dfac', '#918669']);
    for (const p of [[-1.18, -3.92], [1.18, -3.92]]) {
      const [x, y] = p;
      cap(...swing([-23 + (x - y) * 0.707107, 37 + (x + y) * 0.707107]), zHead + 1.5, 0.45, '#e6e1d4');
    }
    const lift = [swing([-19.05, 33.42]), swing([-16, 37]), swing([-14.25, 38.75])];
    const lever = lift.map(([x, y], i) => P(x, y, zHead + 1 + i * 1.28));
    stroke(lever, '#222225', 1.26 * scale);
    stroke(lever.map(([x, y]) => [x, y - 0.28 * scale]), '#eceee8', 0.54 * scale);
  }
  return function draw(frame) {
    ({ phase, accent, playing, arm, up } = frame);
    if (az !== frame.azimuth || elev !== frame.elevation) {
      az = frame.azimuth;
      elev = frame.elevation;
      camera();
      c = stationary;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.clearRect(0, 0, 128, 96);
      c.lineJoin = 'round';
      deck();
    }
    c = large;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, big.width, big.height);
    c.drawImage(cache, 0, 0);
    c.setTransform(k, 0, 0, k, 0, 0);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    record();
    tonearm();
  };
};
