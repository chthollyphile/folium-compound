// 字幕始终正对观众，与近景牌面的字使用同一个时间索引。
import { clamp, smooth } from './score.mjs';

export const SERIF = 'Georgia,"Songti SC","Noto Serif CJK SC","Source Han Serif SC","STSong","SimSun",serif';
const SANS = '"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';

export function makeTitles(node) {
    function element(parent, tag, css) {
        const el = node.ownerDocument.createElement(tag);
        el.style.cssText = css;
        parent.appendChild(el);
        return el;
    }
    const block = element(node, 'div', 'position:absolute;width:88%;left:6%;top:25%;text-align:center;'
        + 'line-height:1.35;text-wrap:balance;overflow-wrap:anywhere;color:#fff2db;text-shadow:0 2px 15px #020b1d88;');
    const row = element(block, 'div', 'font-weight:500;white-space:pre-wrap;');
    const sub = element(block, 'div', 'margin-top:.76em;letter-spacing:.085em;line-height:1.38;font-weight:400;color:#e3ebf8bc;');
    sub.style.fontFamily = SANS;
    const credit = element(node, 'div', 'position:absolute;left:8%;width:84%;text-align:center;color:#fff2db;white-space:nowrap;'
        + 'overflow:hidden;text-overflow:ellipsis;transform:translateY(-50%);letter-spacing:.14em;line-height:1.6;');
    const measure = node.ownerDocument.createElement('canvas').getContext('2d');
    let key = null, marked, fitScale = 1, endScale = 1;
    let runs = [];

    return function draw(frame, score, cam, options) {
        const { show, display, song, width, height, font, caption } = options;
        const { current, word, t, intro, u } = frame;
        const welcome = intro && song?.title && u < 0.2;
        const text = current?.text || (welcome ? song.title : '');
        const secondary = display.subtitleContentMode === 'romanization' ? current?.romanization : current?.translation;
        const translation = display.showSubtitleTranslation !== false && display.hideTranslationSubtitle !== true
            && display.subtitleContentMode !== 'none' ? secondary || '' : '';
        const small = welcome ? song.artist : translation;
        const next = [options.revision, current?.index, text, small, width, height, font, display.lyricsFontScale, display.subtitleFontScale].join('|');
        if (key !== next) {
            key = next;
            marked = null;
            row.replaceChildren();
            row.style.fontFamily = font;
            row.setAttribute('dir', 'auto');
            const tracking = /[\u3040-\u30ff\u3400-\u9fff]/u.test(text) ? 0.12 : 0.044;
            row.style.letterSpacing = tracking + 'em';
            const base = Math.min(height * 0.071, width * 0.084) * clamp(display.lyricsFontScale || 1, 0.5, 2);
            measure.font = `500 100px ${font}`;
            const ems = Math.max(1, measure.measureText(text).width / 100 + Array.from(text).length * tracking);
            const fit = width * 0.865 / ems;
            const size = Math.max(Math.min(base, 12), Math.min(base, fit < base * 0.72 ? 1.8 * fit : fit));
            row.style.fontSize = size + 'px';
            runs = [];
            if (current) {
                let cursor = 0;
                for (const run of current.runs) {
                    if (cursor < run.at) row.append(text.slice(cursor, run.at));
                    const el = element(row, 'span', '');
                    el.textContent = run.token;
                    runs.push({ el, run });
                    cursor = run.at + run.token.length;
                }
                if (cursor < text.length) row.append(text.slice(cursor));
            } else row.textContent = text;
            sub.textContent = small || '';
            sub.style.fontSize = Math.min(height * .0255, width * .037, size * .65) * (display.subtitleFontScale || 1) + 'px';
            sub.style.display = small ? 'block' : 'none';
            credit.style.fontFamily = font;
            credit.style.fontSize = Math.min(height * .026, width * .044) + 'px';
            credit.style.top = (50 + (0.397 * Math.min(1, cam.aspect * .855 / .794) - 0.036 * Math.min(1, cam.aspect)
                + 0.061 * Math.min(1, cam.aspect * 1.4)) * 100) + '%';
            credit.textContent = [song?.title, song?.artist].filter(Boolean).join('   ·   ');
            const blockHeight = Math.max(1, block.scrollHeight);
            fitScale = Math.min(1, height * .35 / blockHeight);
            endScale = Math.min(fitScale, cam.aspect < .76 ? .82 : .52,
                height * (cam.aspect < .76 ? .17 : .108) / blockHeight);
        }
        if (marked !== word || marked === null) {
            marked = word;
            for (const { el, run } of runs) {
                const on = run === word;
                const ink = run.ink;
                el.style.color = ink?.hex || (on ? '#ff925b' : word && run.id < word.id ? '#fff4df' : '#d4dfedbd');
                el.style.textShadow = ink?.dark ? '0 0 .08em #fff5df,0 0 .24em #e0ebffab'
                    : on ? '0 0 .52em ' + (ink?.hex || '#ff6324') + '5a,0 2px 8px #1a1015' : '';
                el.style.textDecoration = ink && on ? 'underline .036em' : '';
                el.style.textUnderlineOffset = '.17em';
            }
        }
        const incoming = current ? smooth(current.start, current.start + Math.min(.18, (current.end - current.start) * .25), t) : 1;
        const leave = current ? (frame.stop > current.end ? smooth(current.end, frame.stop, t) : 0) : welcome && score.lines.length
            ? smooth(score.lines[0].start - .35, score.lines[0].start, t) : smooth(0, .16, u);
        // 末字紧邻音频结尾时，把仍在唱的行移到画面下沿，露出完整封面。
        const tuck = current ? smooth(.15, .66, u) : 0;
        block.style.top = (25 + (cam.aspect < .76 ? 59 : 67) * tuck) + '%';
        block.style.transform = `translateY(${-50 + (1 - incoming) * 10 - leave * 8}%) scale(${fitScale + (endScale - fitScale) * tuck})`;
        block.style.opacity = show && text ? String((.65 + .35 * incoming) * (1 - leave)) : '0';
        credit.style.opacity = show && caption && !current ? String(smooth(.82, .99, u)) : '0';
    };
}
