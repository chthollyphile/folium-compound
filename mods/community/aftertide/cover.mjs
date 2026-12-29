// 只使用当前歌曲封面。专辑图缺失时用歌名与主题色印一张唱片。
export function makeSleeve(doc, song, theme) {
    const image = doc.createElement('canvas');
    image.width = image.height = 1024;
    const g = image.getContext('2d');
    const gradient = g.createLinearGradient(0, 0, 900, 1024);
    gradient.addColorStop(0, '#20456e');
    gradient.addColorStop(1, '#06162e');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 1024, 1024);
    g.translate(512, 425);
    const disc = (radius, color) => {
        g.beginPath();
        g.arc(0, 0, radius, 0, Math.PI * 2);
        g.fillStyle = color;
        g.fill();
    };
    disc(344, '#081125');
    for (let r = 167; r < 336; r += 5) {
        g.strokeStyle = r % 7 === 0 ? '#496b8d' : '#1c3451';
        g.lineWidth = 1.4;
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        g.stroke();
    }
    disc(146, theme.accentColor || '#ff623c');
    disc(19, '#fff4da');
    disc(10, '#132439');
    g.fillStyle = '#fff2da';
    g.textAlign = 'center';
    g.font = '600 70px Georgia, SimSun, serif';
    g.fillText(song?.title || '', 0, 458, 885);
    g.font = '32px sans-serif';
    g.fillText(song?.artist || '', 0, 523, 866);
    return image;
}

export function readArt(document, url, receive) {
    const img = document.createElement('img');
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        if (!side) return;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = Math.min(1536, side);
        const g = canvas.getContext('2d');
        g.fillStyle = '#112034';
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.drawImage(img, (img.naturalWidth - side) * .5, (img.naturalHeight - side) * .5, side, side, 0, 0, canvas.width, canvas.height);
        receive(canvas);
    };
    img.src = url;
    return () => {
        img.onload = null;
        img.removeAttribute('src');
    };
}
