// 第 04 节：纯文字时间轴，不加载音频。
const seat = '替我留一个靠窗的座位';
function line(fullText, startTime, endTime, tokens, times) {
  const words = tokens ? tokens.map((text, i) => ({ text, startTime: times[i], endTime: times[i + 1] }))
    : [{ text: fullText, startTime, endTime }];
  return { fullText, startTime, endTime, renderHints: { renderEndTime: endTime }, words };
}
const tokens = ['替我', '留', '一个', '靠窗', '的', '座位'];
const times = [16, 16.55, 17, 17.55, 18.6, 18.85, 20];
export const sample = [
  line(seat, 2, 6, tokens, times.map(t => t - 14)),
  line('雪把站名写成了白色', 6, 10),
  line('我在雾里画了半扇门', 10, 14),
  { ...line(seat, 16, 20, tokens, times), songPart: 'Chorus' },
  { ...line('这次换我等你上车', 20, 24), songPart: 'Chorus' },
];
export const sampleSchedule = [{ start: 16, end: 24, action: 'warp', cross: 0.72 }];

// Only the silent storyboard has these cues; the installed visualizer never imports this file.
export function sampleScenery(root) {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  root.append(canvas);
  const pen = canvas.getContext('2d');
  const ramp = n => Math.max(0, Math.min(1, n));
  return t => {
    pen.clearRect(0, 0, 1280, 720);
    if (t === null) return;
    if (t >= 3.55 && t < 4.6) {
      pen.globalAlpha = Math.sin((t - 3.55) / 1.05 * Math.PI);
      pen.fillStyle = '#f2c879';
      pen.fillRect(700 + 210 * (t - 3.55), 20, 96, 2);
    }
    if (t >= 6 && t < 10) {
      pen.fillStyle = '#e5f4ff';
      for (let i = 0; i < 36; i++) {
        pen.globalAlpha = Math.min(1, t - 6, 10 - t) * (0.25 + (i % 5) / 10);
        const x = 36 + (i * 97) % 1200 - (t - 6) * 14;
        const y = 35 + (i * 71 + (t - 6) * (24 + i % 17)) % 655;
        if (x < 220 || (x < 1150 && y > 254 && y < 480)) continue;
        pen.beginPath();
        pen.arc(x, y, 1 + i % 3 * 0.6, 0, Math.PI * 2);
        pen.fill();
      }
    }
    if (t >= 10 && t < 24) {
      pen.globalAlpha = 0.46 * ramp((24 - t) / 1.3);
      pen.strokeStyle = '#a3bcd6';
      pen.lineWidth = 1.4;
      pen.beginPath();
      pen.moveTo(1168, 430);
      pen.lineTo(1168, 430 - 117 * ramp((t - 10) / 1.4));
      if (t > 11.4) {
        const angle = Math.PI / 2 * (ramp((t - 11.4) / 1.6) + ramp((t - 20) / 1.1));
        pen.arc(1201, 313, 33, Math.PI, Math.PI + angle);
        if (t > 21.1) pen.lineTo(1234, 313 + 117 * ramp((t - 21.1) / 1.2));
      }
      pen.stroke();
    }
  };
}
