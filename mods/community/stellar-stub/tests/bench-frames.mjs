// Local Chrome, fixed lyric timestamps. Keep demo decorations and controls out of the hot path.
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'no-preference' });
  await page.route('**/*', async route => {
    const path = new URL(route.request().url()).pathname.slice(1);
    if (!/^(?:demo\/sample\.(?:html|mjs)|client\.mjs|src\/(?:scene\/)?[\w-]+\.mjs)$/.test(path)) return route.abort();
    await route.fulfill({ body: await readFile(new URL(path, root)), contentType: path.endsWith('html') ? 'text/html; charset=utf-8' : 'text/javascript' });
  });
  await page.goto('http://sample.invalid/demo/sample.html');
  await page.evaluate(() => {
    document.querySelector('main').style.width = '100vw';
    document.querySelector('footer').hidden = true;
    document.body.style.overflow = 'hidden';
    demo.ctx.lines = demo.ctx.lines.slice();
    demo.ctx.isPaused = () => false;
    demo.ctx.onLyricTime = fn => { window.draw = fn; };
    demo.api.playback.getState = () => ({ song: demo.ctx.song, position: window.time, duration: 30 });
    demo.ctx.lyricTime.get = () => window.time;
    window.time = 0;
    demo.remount();
  });
  const session = await page.context().newCDPSession(page);
  await session.send('Performance.enable');
  async function metrics() {
    const { metrics } = await session.send('Performance.getMetrics');
    return Object.fromEntries(metrics.map(m => [m.name, m.value]));
  }
  for (const [world, intensity, start] of [['orbit', 'normal', 16], ['belobog', 'normal', 14], ['orbit', 'still', 16]]) {
    await page.evaluate(async ({ world, intensity, start }) => {
      Object.assign(demo.options, { world, intensity });
      window.time = start;
      demo.redraw();
      for (let i = 0; i < 30; i++) {
        await new Promise(requestAnimationFrame);
        draw(window.time = start + i / 60);
      }
    }, { world, intensity, start });
    const before = await metrics();
    const frames = 180;
    const result = await page.evaluate(async ({ start, frames }) => {
      const gaps = [], costs = [];
      let last = await new Promise(requestAnimationFrame);
      for (let i = 0; i < frames; i++) {
        const begin = performance.now();
        draw(window.time = start + i / 60);
        costs.push(performance.now() - begin);
        const now = await new Promise(requestAnimationFrame);
        gaps.push(now - last);
        last = now;
      }
      const mean = values => values.reduce((a, b) => a + b) / frames;
      const p95 = values => values.sort((a, b) => a - b)[Math.ceil(frames * 0.95) - 1];
      return { fps: +(1000 / mean(gaps)).toFixed(1), gapP95ms: +p95(gaps).toFixed(1), drawMs: +mean(costs).toFixed(3), drawP95ms: +p95(costs).toFixed(2) };
    }, { start, frames });
    const after = await metrics();
    const delta = key => after[key] - before[key];
    console.log(world, intensity, { ...result, layouts: delta('LayoutCount'), taskMs: +(delta('TaskDuration') * 1000 / frames).toFixed(3) });
  }
} finally {
  await browser.close();
}
