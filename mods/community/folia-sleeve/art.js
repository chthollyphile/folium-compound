'use strict';

// Samples each cover for contrast & accent, paints a spatially accurate 2D ambient
// color bleed for the elastic poster's extended panel, and renders a deterministic
// cut-paper illustration when artwork is absent.
window.createArtwork = function createArtwork(root) {
  const tile = root.querySelector('.tile');
  const paper = tile.querySelector('canvas');
  const picture = tile.querySelector('img');
  const bleedCanvas = root.querySelector('.bleed canvas');
  const bleedCtx = bleedCanvas ? bleedCanvas.getContext('2d') : null;
  const sampler = document.createElement('canvas');
  sampler.width = sampler.height = 24;
  const brush = sampler.getContext('2d', { willReadFrequently: true });
  const rgb = (a) => 'rgb(' + a.map(Math.round).join(' ') + ')';
  const mix = (x, y, t) => x.map((v, i) => v + (y[i] - v) * t);
  const light = (x) => x[0] * 0.2126 + x[1] * 0.7152 + x[2] * 0.0722;
  const cream = [252, 247, 234],
    ink = [16, 19, 26],
    gold = [243, 144, 84];
  const set = (name, v) => root.style.setProperty('--' + name, v);
  let key = null,
    imageUrl = '',
    palette = null,
    seed = 0,
    theme = [];

  function paintBleed(source) {
    if (!bleedCanvas || !bleedCtx || !source) return;
    try {
      const w = bleedCanvas.width;
      const h = bleedCanvas.height;
      const sw = source.naturalWidth || source.width;
      const sh = source.naturalHeight || source.height;
      if (!sw || !sh) return;
      // Cover-crop source to 1:1 square so bleed aligns horizontally with object-fit: cover
      const side = Math.min(sw, sh);
      const sx = (sw - side) / 2;
      const sy = (sh - side) / 2;
      bleedCtx.clearRect(0, 0, w, h);
      bleedCtx.drawImage(source, sx, sy, side, side, 0, 0, w, w);
      bleedCtx.save();
      bleedCtx.translate(0, h);
      bleedCtx.scale(1, -1);
      bleedCtx.drawImage(source, sx, sy + side * 0.56, side, side * 0.44, 0, 0, w, h - w);
      bleedCtx.restore();
    } catch {
      // Ignore if image is not drawable yet
    }
  }

  function color(value, fallback) {
    if (!value || !CSS.supports('color', value)) return fallback;
    brush.clearRect(0, 0, 1, 1);
    brush.fillStyle = value;
    brush.fillRect(0, 0, 1, 1);
    const px = brush.getImageData(0, 0, 1, 1).data;
    return px[3] > 100 ? [...px.slice(0, 3)] : fallback;
  }

  function samples(img) {
    try {
      brush.clearRect(0, 0, 24, 24);
      brush.drawImage(img, 0, 0, 24, 24);
      const pixels = brush.getImageData(0, 0, 24, 24).data;
      let total = 0,
        sum = [0, 0, 0],
        best = -1,
        accent;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] < 100) continue;
        const v = [pixels[i], pixels[i + 1], pixels[i + 2]];
        const w = i >= 24 * 4 * 14 ? 3 : 1;
        for (let j = 0; j < 3; j++) sum[j] += v[j] * w;
        total += w;
        const score = Math.max(...v) - Math.min(...v) - 0.32 * Math.abs(light(v) - 145);
        if (score > best) {
          best = score;
          accent = v;
        }
      }
      return total ? { tint: sum.map((v) => v / total), accent: best > 26 ? accent : null } : null;
    } catch {
      sampler.width = 24;
      return null;
    }
  }

  function recolor() {
    const bg = palette?.tint || color(theme[0], [47, 70, 90]);
    let label = palette?.accent || color(theme[1], gold);
    if (light(label) < 66 || light(label) > 225) label = mix(label, gold, 0.7);
    const day = light(bg) > 182;
    const base = day ? mix(bg, cream, 0.66) : mix(bg, ink, 0.67);
    const tune = day ? mix(label, ink, 0.56) : mix(label, cream, 0.56);
    root.dataset.paper = day ? 'light' : 'dark';
    set('ink', day ? '#181a1f' : '#fdfcf9');
    set('base', rgb(base));
    set('label', rgb(label));
    set('tune', rgb(tune));
    set('arc', rgb(mix(label, cream, 0.52)));
    return rgb(label);
  }

  function placeholder() {
    const c = paper.getContext('2d'),
      w = paper.width;
    let n = seed;
    const random = () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296;
    const h = (seed % 75) + 184;
    const sky = c.createLinearGradient(0, 0, 0, w);
    sky.addColorStop(0, 'hsl(' + h + ' 41% 24%)');
    sky.addColorStop(0.46, 'hsl(' + h + ' 30% 60%)');
    sky.addColorStop(0.72, '#f2bc8d');
    sky.addColorStop(1, '#1e2730');
    c.fillStyle = sky;
    c.fillRect(0, 0, w, w);
    c.fillStyle = '#ffeac0';
    c.beginPath();
    c.arc(w * (0.27 + 0.47 * random()), w * (0.29 + 0.11 * random()), w * 0.137, 0, 2 * Math.PI);
    c.fill();
    for (let row = 0; row < 6; row++) {
      const phase = random() * 8;
      c.beginPath();
      c.moveTo(0, w);
      for (let x = 0; x <= w; x += 3) {
        const y =
          (0.46 + row * 0.069) * w +
          37 * Math.sin(phase + x / 160) +
          14 * Math.sin(x / 59 + phase) +
          3 * random();
        c.lineTo(x, y);
      }
      c.lineTo(w, w);
      c.closePath();
      c.fillStyle = 'hsl(' + (h + row * 2) + ' 27% ' + (50 - row * 7) + '%)';
      c.fill();
      c.strokeStyle = '#ffdcb43b';
      c.lineWidth = 1.6;
      c.stroke();
    }
    c.fillStyle = '#fff7d655';
    for (let i = 0; i < 70; i++) c.fillRect(random() * w, random() * w * 0.45, 1 + random() * 2, 2);
    paintBleed(paper);
  }

  function track(data) {
    const changed = key !== data.key;
    theme = data.theme || [];
    if (changed) {
      key = data.key;
      imageUrl = '';
      palette = null;
      picture.classList.remove('ready');
      picture.removeAttribute('src');
      seed = 4281;
      for (const ch of data.album || data.title || 'Sleeve')
        seed = (Math.imul(seed, 31) + ch.codePointAt(0)) >>> 0;
      placeholder();
    }
    return recolor();
  }

  async function load(data) {
    if (!data || data.key !== key || data.src === imageUrl) return;
    imageUrl = data.src;
    picture.src = data.src;
    try {
      await picture.decode();
      if (data.key !== key || imageUrl !== data.src) return;
      palette = samples(picture);
      paintBleed(picture);
      picture.classList.add('ready');
      return recolor();
    } catch {
      if (data.key === key && imageUrl === data.src) {
        imageUrl = '';
        picture.classList.remove('ready');
        paintBleed(paper);
      }
    }
  }

  return { track, load };
};
