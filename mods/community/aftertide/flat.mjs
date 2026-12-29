// WebGL 不可用时仍用相同的透视机位投影六面体，按景深从远到近绘制。
import { W, H, D, ROWS, COLS, visitTiles } from './scene.mjs';

export function createFlatStage(canvas) {
    const g = canvas.getContext('2d', { alpha: false });
    let art;
    function draw(frame, score, cam, font, show) {
        const { width, height } = canvas;
        const { cx, cy, cz, yaw, pitch, lens, shift, distance } = cam;
        const sin = Math.sin, cos = Math.cos;
        const bx = -sin(yaw)*cos(pitch), by = sin(pitch), bz = cos(yaw)*cos(pitch);
        const tiles = [];
        function project(x, y, z) {
            x -= cx; y -= cy; z -= cz;
            const dist = distance - x*bx - y*by - z*bz;
            const scale = lens * height / Math.max(dist, 0.01);
            return [width*.5 + scale*(x*cos(yaw)+z*sin(yaw)),
                height*(.5-shift) - scale*(x*sin(yaw)*sin(pitch)+y*cos(pitch)-z*cos(yaw)*sin(pitch)), dist];
        }
        const glow = g.createRadialGradient(width*.34,height*.65,0,width*.5,height*.5,Math.max(width,height)*.68);
        glow.addColorStop(0, '#24416a');
        glow.addColorStop(1, '#040d1e');
        g.fillStyle = glow;
        g.fillRect(0, 0, width, height);
        visitTiles(frame, score, (x, z, dir, angle, id, hue, hot, fade, cell) => {
            const depth = project(x, 0, z)[2];
            if (depth > 0.5 && fade > .01) tiles.push({ x,z,dir,angle,id,hue,hot,fade,cell,depth });
        });
        tiles.sort((a,b) => b.depth - a.depth);
        function polygon(points, color) {
            g.fillStyle = color;
            g.beginPath();
            for (const p of points) g.lineTo(p[0], p[1]);
            g.closePath();
            g.fill();
        }
        for (const { x,z,dir,angle,id,hue,hot,fade,cell } of tiles) {
            const point = (w,h,d) => {
                const ahead = h*sin(angle) - d*cos(angle);
                return project(x+ahead*cos(dir)-w*sin(dir), h*cos(angle)+d*sin(angle), z+ahead*sin(dir)+w*cos(dir));
            };
            const a = point(-W/2,H,D), b = point(W/2,H,D), c = point(W/2,0,D), d = point(-W/2,0,D);
            const e = point(-W/2,H,0), f = point(W/2,H,0), l = point(W/2,0,0), m = point(-W/2,0,0);
            if ([a,b,c,d,e,f,l,m].every(p => p[0] < 0) || [a,b,c,d,e,f,l,m].every(p => p[0] > width)) continue;
            g.globalAlpha = id < -60 ? fade * .39 : fade;
            polygon([m,l,point(W/2,-.06,-.7),point(-W/2,-.06,-.7)],'#03091788');
            const ink = cell < 0 && show && score.steps[id]?.ink;
            const panel = ink?.bright ? '#0e2140' : '#fff2d8';
            const red = hot > .32 || hue === 2;
            const blue = hue === 1 || (cell < 0 && angle > .76);
            const accent = ink && (hot > .54 ? ink.hex : panel);
            polygon([e,f,b,a], accent || (red ? '#ff9468' : blue ? '#6789ac' : '#fff3cf'));
            polygon([f,l,c,b], accent || (red ? '#b4381f' : blue ? '#162e54' : '#98a0af'));
            polygon([e,m,d,a], accent || (red ? '#9a3218' : blue ? '#0f2342' : '#8998aa'));
            if (accent) {
                polygon([f,l,c,b], '#07173340');
                polygon([e,m,d,a], '#0717335c');
            }
            g.save();
            polygon([a,b,c,d], accent || (red ? '#e75531' : blue ? '#17365d' : '#d3d3d7'));
            g.clip();
            g.setTransform((b[0]-a[0])/W,(b[1]-a[1])/W,(d[0]-a[0])/H,(d[1]-a[1])/H,a[0],a[1]);
            g.beginPath();
            if (g.roundRect) g.roundRect(0,0,W,H,.04);
            else g.rect(0,0,W,H);
            g.clip();
            if (cell >= 0 && angle > .65 && art) {
                g.transform(0,-1,1,0,0,H);
                const sw = art.width/COLS, sh = art.height/ROWS;
                g.drawImage(art,cell%COLS*sw,Math.floor(cell/COLS)*sh,sw,sh,0,0,H,W);
            } else {
                const porcelain = g.createLinearGradient(0,0,0,H);
                porcelain.addColorStop(0,red ? '#ff6139' : blue ? '#31568c' : '#fff5db');
                porcelain.addColorStop(1,red ? '#ce3823' : blue ? '#112749' : '#babdc5');
                g.fillStyle = ink ? (hot > .54 ? ink.hex : panel) : porcelain;
                g.fillRect(0,0,W,H);
                g.fillStyle = ink ? (hot > .54 ? panel : ink.hex) : red || blue ? '#fff3d3' : '#0f213a';
                g.fillRect(.08,H/2-.008,W-.16,.016);
                const token = cell < 0 && show && score.steps[id]?.token;
                if (token) {
                    g.scale(.01,.01);
                    g.font = '600 62px ' + font;
                    g.textAlign = 'center';
                    g.textBaseline = 'middle';
                    g.fillText(token,W*50,52,84);
                    g.scale(100,100);
                }
                for (const y of token ? [1.47] : [.49,1.47]) {
                    const count = (Math.abs(id) % 3) + 1;
                    for (let k = 0; k < count; k++) {
                        const v = (k - (count-1)/2)*.21;
                        g.beginPath();
                        g.arc(W*.5+v,y-v,.074,0,2*Math.PI);
                        g.fill();
                    }
                }
            }
            g.restore();
        }
        g.globalAlpha = 1;
        if (cam.up < 1) {
            const shade = g.createLinearGradient(0,0,0,height*.51);
            shade.addColorStop(0,'#020918fa');
            shade.addColorStop(.52,'#081226ce');
            shade.addColorStop(1,'#0a163000');
            g.globalAlpha = 1-cam.up;
            g.fillStyle = shade;
            g.fillRect(0,0,width,height*.51);
            g.globalAlpha = 1;
        }
    }
    return { draw, setArt: image => { art = image; }, dispose: () => { art = null; } };
}
