// Seconds on the lyric clock. Precompute once so a seek never re-rolls a shot.
const directions=['nw','ne','sw','se','n','s','w','e'];
const exitDuration=s=>s?.slow ? .95 : .46;
const modes=['tear','orbit','fold','cutout','riso','confetti','scroll','shadow','fan','vertical','peel','jump','tunnel','puzzle','wave'];
const segment=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'grapheme'}):null;
const words=segment?new Intl.Segmenter('zh',{granularity:'word'}):null;
const chars=s=>segment?Array.from(segment.segment(s),x=>x.segment):Array.from(s);
const visible=s=>s.replace(/\s/gu,'');
const limitValue=(x,l,h)=>Math.max(l,Math.min(h,x));
function timed(line,start,end){
 const text=String(line.fullText??'').trim().replace(/\s+/gu,' ');
 const arr=chars(text), result=[];
 for(const w of line.words||[]){
  const syl=w.syllables;
  const pieces=syl?.length && visible(syl.map(s=>s.text).join(''))===visible(w.text||'')?syl:[w];
  for(const unit of pieces){
   const cs=chars(visible(unit.text||''));
   const a=unit.startTime,b=unit.endTime;
   cs.forEach((c,i)=>result.push({c,t:a+(b-a)*i/cs.length}));
  }
 }
 const ok=result.length && result.map(x=>x.c).join('')===visible(text)
  && result.every(({t},i)=>Number.isFinite(t)&&t>=start-.15&&t<end+.05&&(!i||t>=result[i-1].t))
  && (result.length===1||result.at(-1).t>result[0].t)
  && (line.words.length>1||line.words[0].syllables?.length>1);
 let k=0;
 const count=arr.filter(x=>x!==' ').length;
 const breaks=new Set(words?Array.from(words.segment(text),x=>x.index+x.segment.length):[]);
 let pos=0;
 return arr.map(c=>{
  pos+=c.length;
  const t=ok?result[Math.min(k,result.length-1)].t:start+(end-start)*.83*k/Math.max(1,count);
  if(c!==' ')k++;
  return {c,t:limitValue(t,start,end),boundary:breaks.has(pos)};
 });
}
function splitAt(a,goal=a.length/2){
 let best=Infinity,idx=Math.ceil(goal);
 for(let i=1;i<a.length;i++){
  const prev=a[i-1],next=a[i];
  const penalty=/^[，。！？、,.!?:；：…]$/u.test(next.c)?10:
   /[，。！？、,.!?;；： ]/u.test(prev.c)?-1:prev.boundary?0:2.2;
  const cost=Math.abs(i-goal)+penalty;
  if(cost<best){best=cost;idx=i}
 }
 return idx;
}
function phrases(a,start,end,whole){
 if(whole||a.length<7||end-start<2.65)return [a];
 const latin=a.some(x=>/[a-z]/i.test(x.c));
 const limit=latin?20:6;
 if(a.length<=limit)return [a];
 const n=Math.min(4,Math.ceil(a.length/limit),Math.floor((end-start)/1.35));
 let rest=a,from=start;const out=[];
 for(let i=n;i>1;i--){
  const k=splitAt(rest,rest.length/i);
  const t=rest[k]?.t;
  if(k<2||rest.length-k<2||t-from<1.04||end-t<1.04||(!rest[k-1].boundary&&latin))break;
  out.push(rest.slice(0,k));rest=rest.slice(k);from=t;
 }
 return [...out,rest];
}
function preference(size,dur,chorus){
 if(size<=2)return dur>2.2&&!chorus?['cutout','tunnel','orbit','vertical']:['jump','puzzle','riso','confetti'];
 if(size<=4)return chorus||dur<1.6?['jump','fan','puzzle','tear','riso','confetti']:['shadow','vertical','orbit','cutout','wave'];
 if(size<=7)return ['fold','tear','scroll','shadow','fan','wave','peel'];
 return ['peel','fold','scroll','wave','tear','riso','puzzle'];
}
function plan(lines,seed='',whole=false){
 let rng=2166136261;
 for(const c of String(seed))rng=Math.imul(rng^c.charCodeAt(0),16777619);
 const random=()=>((rng=Math.imul(rng,1664525)+1013904223>>>0)/4294967296);
 const sorted=lines.map((line,id)=>({line,id})).filter(x=>Number.isFinite(x.line.startTime)&&x.line.fullText?.trim()).sort((a,b)=>a.line.startTime-b.line.startTime);
 const result=[],history=[];
 const uses=new Map(modes.map(m=>[m,[]]));
 for(let i=0;i<sorted.length;i++){
  const {line,id}=sorted[i],start=line.startTime,next=sorted[i+1]?.line.startTime??Infinity;
  const end=Math.min(next,line.endTime>start?line.endTime:start+3);
  if(end<=start)continue;
  const hold=Math.min(next,Math.max(end,Number(line.renderHints?.renderEndTime)||end));
  const timedGlyphs=timed(line,start,end);
  // Vocal density is a local timing proxy, not a claimed BPM measurement.
  const rate=timedGlyphs.filter(g=>g.c!==' ').length/Math.max(.1,end-start);
  const slow=end-start>=2.75&&rate<=2.65&&!line.isChorus;
  const units=phrases(timedGlyphs,start,end,whole);
  for(let u=0;u<units.length;u++){
   const glyphs=units[u].slice();
   while(glyphs[0]?.c===' ')glyphs.shift();
   while(glyphs.at(-1)?.c===' ')glyphs.pop();
   if(!glyphs.length)continue;
   const a=u?glyphs[0].t:start,b=units[u+1]?.[0].t??hold;
   const fav=preference(glyphs.length,b-a,line.isChorus);
   let best=-Infinity,mode;
   for(const m of modes){
    const prev=uses.get(m);
    if(history.slice(-5).includes(m)||a-(prev.at(-2)??-Infinity)<60)continue;
    const rank=fav.indexOf(m);
    const score=(prev.length?0:7)+(rank<0?0:6-rank)+random()*2.8+Math.min(4,(a-(prev.at(-1)??-Infinity))/15);
    if(score>best){best=score;mode=m}
   }
   // If 30 cuts have already occurred inside a minute, change the text in place.
   const continued=!mode;
   if(mode){uses.get(mode).push(a);history.push(mode)}
   else mode=history.at(-1);
   const last=result.at(-1);
   const shot={a,b,id,glyphs,mode,slow,continued,origin:continued?last.origin:a,until:b};
   if(continued)for(let k=result.length-1;k>=0&&result[k].origin===shot.origin;k--)result[k].until=b;
   result.push(shot);
  }
 }
 // Each template has its own shuffle bag. Continued lyrics share the same camera.
 const bags=new Map();
 let lastVariant=-1,lastDirection='',directionBag=[];
 for(const shot of result){
  if(!shot.continued){
   let bag=bags.get(shot.mode);
   if(!bag)bags.set(shot.mode,bag={left:[],last:-1});
   if(!bag.left.length)bag.left=[0,1,2,3];
   const options=bag.left.filter(v=>v!==lastVariant&&v!==bag.last);
   const pool=options.length?options:bag.left;
   lastVariant=bag.last=pool[Math.floor(random()*pool.length)];
   if(!directionBag.length)directionBag=[...directions];
   const choices=directionBag.filter(d=>d!==lastDirection);
   const available=choices.length?choices:directionBag;
   lastDirection=available[Math.floor(random()*available.length)];
   directionBag.splice(directionBag.indexOf(lastDirection),1);
   bag.left.splice(bag.left.indexOf(lastVariant),1);
  }
  shot.variant=lastVariant;shot.direction=lastDirection;
 }
 return result;
}
function previous(shots,t){
 let l=0,h=shots.length;
 while(l<h){const m=(l+h)>>1;if(shots[m].a<=t)l=m+1;else h=m}
 return l-1;
}

function locate(shots,t){
 const i=previous(shots,t);
 return i>=0&&t<shots[i].b?i:-1;
}
// All gap decisions derive from the lyric clock, including on a backward seek.
function stageAt(shots,time){
 const state=lyricState(shots,time);
 const i=previous(shots,time),next=shots[i+1];
 if(next&&!next.continued&&next.a-time<=.30)state.incoming=next;
 // Retain only the scenery of a long rest, never its text.
 if(i>0&&time-shots[i].a<.46&&shots[i].a-shots[i-1].b>=1.1){
  state.restPaper=shots[i-1];
  state.restAge=time-state.restPaper.b;
 }
 return state;
}
const clampGap=x=>Math.max(0,Math.min(1,x));
function lyricState(shots,time){
 const i=previous(shots,time),prev=shots[i],next=shots[i+1];
 if(prev&&time<prev.b){
  const releaseAt=next&&!next.continued&&next.a-prev.b<1.1?next.a:Infinity;
  const prior=shots[i-1];
  const tail=prior&&prev.a-prior.b<1.1&&time-prev.a<Math.min(exitDuration(prior),prev.b-prev.a)?prior:null;
  return {shot:prev,releaseAt,tail};
 }
 const start=prev?.b??0, span=(next?.a??Infinity)-start;
 if(prev&&span<1.1)return {shot:prev,releaseAt:next.continued?Infinity:next.a};
 const age=Math.max(0,time-start);
 const windWindow=prev?.slow?Math.min(.95,Math.max(.42,span-(span>=2.6?1.8:.30))):.42;
 const fade=prev?Math.max(0,1-age/windWindow):0;
 const left=next?next.a-time:Infinity;
 return {shot:prev,opacity:fade,drift:age,gapWind:prev?.slow?clampGap(age/windWindow):0,
  countdown:next&&span>=2.6&&left>0&&left<=1.8?1.8-left:null};
}


const clamp=x=>Math.max(0,Math.min(1,x));
const PI=Math.PI,TAU=2*PI;
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const ease=x=>1-(1-clamp(x))**3;
const type='900 100px "Noto Sans SC","Source Han Sans SC","Microsoft YaHei","Arial",sans-serif';
const rgba=(c,a)=>'rgba('+c.join(',')+','+a+')';
const hex=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
const mix=(a,b,t)=>a.map((x,i)=>Math.round(x+(b[i]-x)*t));
const palettes=[
 ['#f3e7d2','#302b27','#a84732','#64765b','#e0b46a','#dca68f'],
 ['#f1e9dc','#253e50','#a55448','#54817b','#cba867','#a7b8ba'],
 ['#f7e9d8','#3e3049','#a54852','#746583','#c69d66','#deb2af'],
 ['#f1e7d5','#29334c','#b14e36','#527771','#dba651','#d6a58a']
].map(row=>row.map(hex));
const fixed={
 blue:['#f3ead9','#25364f','#a44538','#607f90','#a5bac0','#d1c6b3'],
 red:['#f3e3cf','#393126','#a3372f','#75815e','#d5a157','#d7a091'],
 black:['#f2eee5','#252525','#56524b','#77776e','#b1afa2','#d9d6cc']
};
function tones(name,t){
 if(fixed[name])return fixed[name].map(hex);
 const x=((t/16)%4+4)%4,i=Math.floor(x),f=smooth(x-i);
 return palettes[i].map((a,k)=>mix(a,palettes[(i+1)%4][k],f));
}
function hash(s){
 let v=2166136261;for(const c of String(s))v=Math.imul(v^c.charCodeAt(0),16777619);return v>>>0;
}
function rand(seed){let x=seed>>>0;return ()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296)}
const variants=[
 {x:-1,y:-1,sx:1,sy:1,angle:-.05,scale:.97},
 {x:1,y:1,sx:-1,sy:-1,angle:.045,scale:.94},
 {x:1,y:-1,sx:1,sy:-1,angle:-.028,scale:1},
 {x:-1,y:1,sx:-1,sy:1,angle:.035,scale:.96}
];
// Typography groups use genuine word break opportunities. Text never reflects with the paper scenery.
const arrangements={
 tear:[[.29,.33,.50,.30,-.09],[.67,.56,.53,.42,-.08],[.77,.80,.34,.20,-.11]],
 orbit:[[.28,.24,.42,.25,-.09],[.53,.51,.53,.42,.06],[.76,.77,.41,.23,-.07]],
 fold:[[.20,.39,.30,.27,-.05],[.48,.47,.32,.40,.03],[.78,.58,.35,.40,-.04]],
 cutout:[[.27,.31,.40,.30,0],[.56,.48,.35,.26,-.06],[.76,.73,.42,.31,.035]],
 riso:[[.26,.71,.39,.27,-.07],[.53,.48,.36,.32,-.11],[.76,.27,.41,.34,-.09]],
 confetti:[[.23,.37,.32,.31,-.10],[.50,.62,.40,.35,.08],[.80,.39,.28,.34,-.08]],
 scroll:[[.23,.22,.35,.19,.08],[.47,.48,.48,.29,-.04],[.72,.74,.51,.37,.04]],
 shadow:[[.26,.24,.46,.34,-.04],[.49,.50,.31,.24,.08],[.73,.74,.48,.36,-.07]],
 fan:[[.22,.65,.26,.32,-.12],[.50,.46,.35,.33,-.10],[.76,.33,.43,.42,-.08]],
 vertical:[[.26,.23,.40,.22,.025],[.51,.50,.38,.48,-.04],[.76,.76,.38,.26,.04]],
 peel:[[.27,.31,.45,.26,.02],[.33,.65,.48,.28,-.035],[.78,.52,.34,.51,-.045]],
 jump:[[.22,.36,.32,.41,-.09],[.56,.22,.47,.23,.06],[.67,.67,.54,.38,-.065]],
 tunnel:[[.23,.70,.40,.29,.05],[.48,.25,.45,.23,-.04],[.73,.51,.42,.38,.03]],
 puzzle:[[.29,.28,.46,.32,-.06],[.47,.55,.46,.29,.04],[.76,.74,.42,.34,-.06]],
 wave:[[.24,.23,.44,.26,-.03],[.53,.49,.52,.37,.045],[.76,.77,.42,.30,-.055]]
};
function chunks(items,n){
 const out=[];let rest=items.map((_,i)=>i);
 for(let k=n;k>1;k--){
  const size=Math.max(1,Math.min(rest.length-k+1,splitAt(rest.map(i=>items[i]),rest.length/k)));
  out.push(rest.slice(0,size));rest=rest.slice(size);
 }
 if(rest.length)out.push(rest);return out;
}
function layout(g,shot,w,h,zoom=1){
 const items=shot.glyphs,n=items.length;
 if(!n)return [];
 const f=variants[shot.variant??0]||variants[0];
 const u=Math.min(w,h),portrait=w<h*.85,latin=items.filter(a=>/[a-z]/i.test(a.c)).length>n*.5;
 const config=arrangements[shot.mode]||arrangements.tear;
 g.font=type;g.textAlign="center";g.textBaseline="alphabetic";
 const met=items.map(({c})=>g.measureText(c));
 const width=met.map((m,i)=>Math.max(items[i].c===' '?24:36,m.width)/100);
 const total=width.reduce((a,x)=>a+x+.052,0);
 const count=n===1?1:n===2?2:latin&&n>15?Math.min(3,Math.ceil(n/15)):n>=4?3:2;
 let groups=chunks(items,count),boxes=[];
 if(n>=22||total>17){
  const rows=Math.min(6,Math.max(2,Math.ceil(total/(w/h*4.3+4))));
  groups=chunks(items,rows);
 }
 const lengthy=groups.length>3||n>=22||total>17;
 const shiftX=f.x*.073*w,shiftY=f.y*.069*h;
 groups.forEach((indices,j)=>{
  const selected=count===1?config[1]:groups.length===2?config[j*2]:config[Math.min(j,2)];
  let [cx,cy,ww,hh,angle]=selected;
  if(count===1){cx=.50;cy=.49;ww=.64;hh=.57}
  if(lengthy){cx=.5+(j%2?.045:-.045);cy=.19+.62*j/Math.max(1,groups.length-1);ww=.83;hh=.63/groups.length;angle=(j%2?1:-1)*.022}
  if(portrait&&!lengthy){
   cx=.50+(cx-.5)*.47;cy=count===1?.48:.20+.57*j/Math.max(1,groups.length-1);
   ww=.78;hh=count===1?.38:.27;angle*=.6;
  }
  // For the hanging scene, stack short groups top to bottom. Keep Latin words horizontal.
  const stacked=shot.mode==='vertical'&&!latin&&!lengthy&&indices.length<=3&&j===1&&groups.length===3;
  const units=indices.reduce((a,i)=>a+width[i]+.07,0);
  const size=Math.min(ww*w/(stacked?Math.max(...indices.map(i=>width[i]))+.13:units),
    hh*h/(stacked?indices.length*1.01:1))*Math.min(1.04,zoom)*f.scale;
  let advance=-units*size/2;
  for(const [k,i] of indices.entries()){
   const span=(width[i]+.07)*size;
   const localX=stacked?0:advance+span/2;
   let localY=stacked?(k-(indices.length-1)/2)*size:0;
   if(!stacked&&['confetti','jump','puzzle','wave','scroll'].includes(shot.mode))localY+=Math.sin(k*1.9+j*.7)*size*.15;
   const x=cx*w+shiftX+localX*Math.cos(angle)-localY*Math.sin(angle);
   const y=cy*h+shiftY+localY*Math.cos(angle)+localX*Math.sin(angle);
   const m=met[i];
   boxes.push({i,x,y,size,angle:angle+f.angle,group:j,width:width[i],dx:((m.actualBoundingBoxLeft??m.width/2)-(m.actualBoundingBoxRight??m.width/2))/2,dy:((m.actualBoundingBoxAscent??83)-(m.actualBoundingBoxDescent??10))/2,
    fit:Math.min(1,99/Math.max(1,(m.actualBoundingBoxAscent??83)+(m.actualBoundingBoxDescent??10)))});
   advance+=span;
  }
 });
 // Resolve cross-group collisions before the viewport fit. This preserves large accent words
 // and prevents the long or mixed-language lines from being covered by their neighbors.
 const lists=groups.map((_,j)=>boxes.filter(b=>b.group===j));
 const ext=list=>[
  Math.min(...list.map(b=>b.x-b.size*(b.width/2+.075))),
  Math.max(...list.map(b=>b.x+b.size*(b.width/2+.075))),
  Math.min(...list.map(b=>b.y-b.size*.59)),
  Math.max(...list.map(b=>b.y+b.size*.59))
 ];
 for(let pass=0;pass<10;pass++){
  let changed=false;
  for(let i=0;i<lists.length;i++)for(let j=i+1;j<lists.length;j++){
   const a=ext(lists[i]),b=ext(lists[j]);
   const pad=u*.011;
   const ox=Math.min(a[1],b[1])-Math.max(a[0],b[0])+pad;
   const oy=Math.min(a[3],b[3])-Math.max(a[2],b[2])+pad;
   if(ox<=0||oy<=0)continue;
   const useX=ox/w<oy/h,axis=useX?'x':'y';
   const centerA=useX?(a[0]+a[1])/2:(a[2]+a[3])/2,centerB=useX?(b[0]+b[1])/2:(b[2]+b[3])/2;
   const sign=centerB>=centerA?1:-1,delta=(useX?ox:oy)*.56;
   for(const box of lists[i])box[axis]-=sign*delta;
   for(const box of lists[j])box[axis]+=sign*delta;
   changed=true;
  }
  if(!changed)break;
 }
 // Fit the whole composition to a safe stage rather than clipping words. Four variants use different anchors,
 // even when long lyrics occupy most of the available width.
 const bounds=(a,r)=>[Math.min(...boxes.map(b=>b[a]-r(b))),Math.max(...boxes.map(b=>b[a]+r(b)))];
 const [left,right]=bounds('x',b=>b.size*(b.width/2+.07));
 const [top,bottom]=bounds('y',b=>b.size*.57);
 const sc=Math.min(1,w*.82/Math.max(1,right-left),h*.76/Math.max(1,bottom-top));
 const targetX=w*.5+f.x*Math.min(w*.105,(w*.88-(right-left)*sc)*.34);
 const targetY=h*.49+f.y*Math.min(h*.095,(h*.84-(bottom-top)*sc)*.32);
 for(const b of boxes){
  b.x=targetX+(b.x-(left+right)/2)*sc;
  b.y=targetY+(b.y-(top+bottom)/2)*sc;b.size*=sc;
 }
 return boxes;
}
function layers(shot,time,enabled){
 const span=Math.min(.92,Math.max(.06,(shot.until-shot.origin)*.53));
 const phase=(time-shot.origin)/span;
 const show=(d=0,v=.55)=>!enabled||shot.mode==='ambient'?1:ease((phase-d)/v);
 return {show,body:show(.025,.58),lines:show(.23,.55),spark:show(.48,.49)};
}

// Seamless low-resolution printing grain. The texture is generated once per render surface.
function texture(g){
 const c=document.createElement('canvas');c.width=c.height=256;
 const d=c.getContext('2d');const r=rand(287391);
 for(let i=0;i<10500;i++){
  const dark=r()<.57;
  d.globalAlpha=.045+r()*.12;d.fillStyle=dark?'#5b4939':'#ffffff';
  const x=Math.floor(r()*256),y=Math.floor(r()*256);
  d.fillRect(x,y,1+Math.floor(r()*2),1);
 }
 d.lineWidth=.52;
 for(let i=0;i<240;i++){
  const x=r()*256,y=r()*256,a=r()*TAU,len=2+r()*6;
  d.strokeStyle=r()<.6?'#8e7860':'#fff';d.globalAlpha=.13+r()*.12;
  d.beginPath();d.moveTo(x,y);d.quadraticCurveTo(x+Math.cos(a)*len*.6,y+Math.sin(a)*len*.5-1,x+Math.cos(a)*len,y+Math.sin(a)*len);d.stroke();
 }
 d.globalAlpha=1;
 return g.createPattern(c,'repeat');
}
// A deterministic raw paper edge: irregular fibres are generated in local coordinates and stay attached.
function ragged(pts,seed,rough=1.6){
 const r=rand(seed),p=new Path2D();
 for(let i=0;i<pts.length;i++){
  const [x,y]=pts[i],[xx,yy]=pts[(i+1)%pts.length],dx=xx-x,dy=yy-y,len=Math.hypot(dx,dy);
  if(!i)p.moveTo(x,y);
  const count=Math.min(54,Math.max(1,Math.ceil(len/10)));
  for(let k=1;k<count;k++){
   const f=k/count,delta=(r()-.5)*2*rough;
   p.lineTo(x+dx*f-dy/Math.max(1,len)*delta,y+dy*f+dx/Math.max(1,len)*delta);
  }
  p.lineTo(xx,yy);
 }
 p.closePath();return p;
}
function outlineEllipse(x,y,rx,ry,seed){
 const r=rand(seed),p=[];
 for(let i=0;i<64;i++){
  const a=i*TAU/64,k=.985+r()*.026;
  p.push([x+Math.cos(a)*rx*k,y+Math.sin(a)*ry*k]);
 }
 return p;
}
function ribbon(w,h,fn,thickness,phase=0){
 const a=[],b=[];
 for(let i=0;i<=40;i++){
  const q=i/40,[x,y]=fn(q);const d=thickness*(.60+.40*Math.cos(q*PI+phase)**2);
  a.push([x*w,y*h-d*h/2]);b.unshift([x*w,y*h+d*h/2]);
 }
 return [...a,...b];
}
function ring(w,h,x,y,rx,ry,a,b,width){
 const arr=[];
 for(let i=0;i<=40;i++){const z=a+(b-a)*i/40;arr.push([(x+rx*Math.cos(z))*w,(y+ry*Math.sin(z))*h])}
 for(let i=40;i>=0;i--){const z=a+(b-a)*i/40;arr.push([(x+(rx-width)*Math.cos(z))*w,(y+(ry-width*w/h)*Math.sin(z))*h])}
 return arr;
}
function paper(g,path,color,pattern,u,alpha=1,shadow=true,surface=null){
 if(alpha<=.005)return;
 g.save();g.globalAlpha=alpha;
 if(shadow){const lift=surface?.lift??.25;g.shadowColor=rgba([66,42,18],.12+lift*.12);g.shadowBlur=u*(.005+lift*.024);g.shadowOffsetY=u*(.003+lift*.018);g.shadowOffsetX=u*(.001+lift*.008)}
 g.fillStyle=rgba(color,1);
 if(surface){
  const {center,axis,shade}=surface,span=Math.max(u*.04,surface.span);
  const light=g.createLinearGradient(center[0]-axis[0]*span,center[1]-axis[1]*span,center[0]+axis[0]*span,center[1]+axis[1]*span);
  light.addColorStop(0,rgba(mix(color,[255,250,237],.13+shade*.13),1));
  light.addColorStop(.47,rgba(color,1));
  light.addColorStop(1,rgba(mix(color,[83,65,50],.075+shade*.13),1));
  g.fillStyle=light;
 }
 g.fill(path);
 g.shadowColor='transparent';g.shadowBlur=0;g.shadowOffsetY=0;g.shadowOffsetX=0;
 if(pattern){g.globalAlpha=alpha*.83;g.fillStyle=pattern;g.fill(path)}
 g.strokeStyle='rgba(255,250,237,0.52)';g.globalAlpha=alpha*.85;g.lineWidth=Math.max(.6,u*.0012);g.stroke(path);
 g.restore();
}

// Paper is a curved thin surface in a perspective camera, not a sprite scaled on XY.
// Time is the lyric clock: the same frame always gives the same wind, fold and depth.
function paperPose(index,time,quality=1,q=1,dir=1,turn=.14,fold=false,kick=0,seed=0){
 const r=rand(seed+index*977),phase=r()*TAU,speed=.63+r()*.38;
 const depth=index%4/3,wind=time*speed+phase;
 const settle=1-smooth(q),flutter=Math.sin(wind)+.28*Math.sin(wind*1.83+1.2);
 const follow=Math.sin(wind-.62)+.24*Math.sin(wind*1.46+2);
 // Enter along an arc, with a little delayed tilt and a gentle inertial settle.
 const swing=Math.sin(q*PI)*settle;
 const k=clamp(quality);
 return {
  z:k*(-.24+depth*.62+.075*flutter+settle*(dir>0?-.36:.22)+kick*.025),
  yaw:k*(.245*flutter+dir*settle*(fold?.96:.57)+.15*swing),
  pitch:k*(.20*follow+settle*(fold?.60:.33)*dir),
  roll:k*(.035*Math.sin(wind-.42)+settle*turn*dir+swing*.12*dir),
  x:k*((.007+.025*depth)*Math.sin(wind-.7)+settle*.25*dir+swing*.037),
  y:k*((.012+.013*depth)*follow+settle*.11*(index%3-1)),
  curl:k*((fold?.28:.13)*Math.sin(wind*.84-.5)+settle*(fold?.43:.18)*dir),
  twist:k*(.11*Math.sin(wind*1.13))
 };
}
// The fixed topology and material-space edge noise keep torn fibres attached to the sheet.
// In contrast to sampling an edge's changing screen length, no vertex count changes as it tilts.
function projectPaper(pts,w,h,pose,seed,rough=.0018,pivot=null){
 const u=Math.min(w,h),r=rand(seed),xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
 const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
 const cx=pivot?.[0]??(left+right)/2,cy=pivot?.[1]??(top+bottom)/2;
 const sx=Math.max(u*.08,(right-left)/2),sy=Math.max(u*.08,(bottom-top)/2);
 const ca=Math.cos(pose.yaw),sa=Math.sin(pose.yaw),cb=Math.cos(pose.pitch),sb=Math.sin(pose.pitch),cr=Math.cos(pose.roll),sr=Math.sin(pose.roll);
 const focal=2.65*u;
 const map=(px,py)=>{
  const x=px-cx,y=py-cy,xx=x/sx,yy=y/sy;
  // Quadratic edge lift with a slight twist. The center remains fixed as the corners curl.
  const z=u*(pose.curl*(.64*xx*xx+.36*yy*yy)+pose.twist*xx*yy);
  const a=x*ca+z*sa,b=-x*sa+z*ca;
  const c=y*cb-b*sb,d=y*sb+b*cb;
  const X=a*cr-c*sr+cx-w*.5+pose.x*u,Y=a*sr+c*cr+cy-h*.5+pose.y*u;
  const scale=focal/Math.max(focal*.43,focal-pose.z*u-d);
  return [w*.5+X*scale,h*.5+Y*scale];
 };
 const projected=[],step=pts.length<=8?18:pts.length<=24?5:1;
 for(let i=0;i<pts.length;i++){
  const [x,y]=pts[i],[nx,ny]=pts[(i+1)%pts.length],dx=nx-x,dy=ny-y,len=Math.max(1,Math.hypot(dx,dy));
  for(let j=0;j<step;j++){
   const f=j/step,jitter=j===0&&step>1?0:(r()-.5)*2*u*rough;
   projected.push(map(x+dx*f-dy/len*jitter,y+dy*f+dx/len*jitter));
  }
 }
 const center=map(cx,cy),shade=clamp(Math.abs(pose.yaw)*.8+Math.abs(pose.pitch)*.7+Math.abs(pose.curl));
 return {points:projected,center,axis:[Math.cos(pose.roll+.7),Math.sin(pose.roll+.7)],span:Math.max(sx,sy)*.83,shade,lift:clamp(.35+pose.z*.95+Math.abs(pose.curl)*.38)};
}
function projectedPath(points){
 const p=new Path2D();points.forEach(([x,y],i)=>i?p.lineTo(x,y):p.moveTo(x,y));p.closePath();return p;
}
function line(g,pts,col,a=1,lw=1,dash=[]){
 if(a<=.005)return;g.save();g.globalAlpha=a;g.lineWidth=lw;g.lineCap='round';g.lineJoin='round';g.strokeStyle=rgba(col,1);g.setLineDash(dash);
 g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();g.restore();
}
function basePaper(g,w,h,t,C,pat,decor,motion,kick){
 const u=Math.min(w,h);
 const grad=g.createLinearGradient(0,0,w,h);
 grad.addColorStop(0,rgba(mix(C[0],[255,250,240],.31),1));
 grad.addColorStop(.55,rgba(C[0],1));
 grad.addColorStop(1,rgba(mix(C[0],C[4],.12),1));
 g.fillStyle=grad;g.fillRect(0,0,w,h);
 if(pat){g.save();g.fillStyle=pat;g.globalAlpha=.95;g.fillRect(0,0,w,h);g.restore()}
 if(!decor)return;
 // Stable atmosphere survives cuts. Small print marks travel gently around the perimeter.
 for(let e=0;e<2;e++){
  const y=e?.94:.075,pts=[];
  for(let i=0;i<=32;i++){const x=i/32;pts.push([x*w,(y+.021*Math.sin(x*8-t*.44+e))*h])}
  line(g,pts,C[1],.24,u*.0014,[u*.012,u*.008]);
  for(let i=0;i<8;i++){
   const x=((i*.147+t*.026+e*.07)%1+1)%1;
   const yy=y+.021*Math.sin(x*8-t*.44+e);
   g.fillStyle=rgba(i%3?C[3]:C[2],.50);const b=u*(.0025+.002*kick);
   g.fillRect(x*w-b,yy*h-b,b*2,b*2);
  }
 }
}

// A common gust travels across the stock. Near fragments follow sooner than distant fibres.
function breeze(t,x){
 return .67*Math.sin(.83*t-1.9*x)+.33*Math.sin(1.41*t-.8*x+.6);
}
function fibres(g,w,h,t,C,kick){
 const u=Math.min(w,h),r=rand(731);
 g.save();
 for(let i=0;i<38;i++){
  const a=r(),phase=TAU*r(),z=r(),speed=.14+.24*z;
  const x=w*a+u*.055*breeze(t,a);
  const y=h*((i%2?.85:.15)+.21*(r()-.5)+.052*Math.sin(speed*t+phase));
  const len=u*(.007+.033*z),slope=.54*Math.sin(phase+t*.48);
  const tint=C[i%3?3:2];
  if(i%5===0){
   g.fillStyle=rgba(tint,.18+z*.24);
   g.beginPath();g.ellipse(x,y,len*.19,len*.078,slope,0,TAU);g.fill();
   g.fillRect(x+len*.31,y+len*.16,len*.057,len*.057);
  }else{
   line(g,[[x,y],[x+.46*len,y+len*(slope*.46+.085)],[x+len,y+slope*len]],tint,.14+.21*z,u*(.0008+.001*z));
  }
 }
 const x=w*(.5+.53*Math.sin(t*.35)),d=w*.22;
 const light=g.createLinearGradient(x-d,0,x+d,h*.28);
 light.addColorStop(0,'rgba(255,251,232,0)');
 light.addColorStop(.48,rgba([255,251,232],.11+kick*.05));
 light.addColorStop(1,'rgba(255,251,232,0)');
 g.fillStyle=light;g.fillRect(0,0,w,h);g.restore();
}
// A frame travels on eight compass routes. The paper foundation stays put, while
// the complete composition enters together; the small sheets retain their own lag.
const compass={nw:[-1,-1],ne:[1,-1],sw:[-1,1],se:[1,1],n:[0,-1],s:[0,1],w:[-1,0],e:[1,0]};
function framePose(shot,time,w,h,motion=1){
 const [dx,dy]=compass[shot.direction]??compass.nw;
 // Pre-roll moves scenery only; the text still first renders at its cue.
 const settle=Math.min(.36,Math.max(.08,(shot.until-shot.origin)*.34));
 const q=smooth((time-shot.origin+.30)/(.30+settle)),a=(1-q)*motion;
 if(a===0)return {x:0,y:0,angle:0,scale:1,q};
 const arc=Math.sin(q*PI)*(1-q)*motion;
 return {x:dx*w*a*.88-dy*w*arc*.035,y:dy*h*a*.88+dx*h*arc*.07,
  angle:(dx||dy)*a*.085,scale:1-a*.14,q};
}
function inFrame(g,s,time,w,h,motion,fn){
 const f=framePose(s,time,w,h,motion);
 if(f.x===0&&f.y===0&&f.angle===0&&f.scale===1){fn();return}
 g.save();g.translate(w/2+f.x,h/2+f.y);g.rotate(f.angle);g.scale(f.scale,f.scale);g.translate(-w/2,-h/2);
 fn();g.restore();
}
// Coherent gust with different phase, lift, acceleration and turns for each sheet.
function windFlight(shot,index,progress,w,h,motion=1,depth=1){
 const r=rand(hash(shot.mode+':wind:'+shot.origin)+index*1889);
 const [dx,dy]=compass[shot.direction]??compass.nw;
 const delay=r()*.18,j=clamp((progress-delay)/(1-delay));
 const p=j*j,side=dx?-dx:(r()<.5?-1:1),lift=Math.sin(j*PI);
 const scale=1-motion*depth*(.32*p+.11*lift);
 return {x:side*w*p*(.72+r()*.44)*motion,y:((dy<0?.10:-.15)*p-lift*.20-r()*.20*p)*h*motion,
  angle:side*motion*(.38*lift+.66*p)*(r()*.65+.55),scale,
  squash:1-depth*motion*(.29*lift+.39*p),alpha:1-smooth((j-.44)/.56),p:j};
}
function flightBox(b,f,pivot){
 const dx=(b.x-pivot.x)*f.squash,dy=b.y-pivot.y,c=Math.cos(f.angle),s=Math.sin(f.angle);
 return {...b,x:pivot.x+f.x+f.scale*(dx*c-dy*s),y:pivot.y+f.y+f.scale*(dx*s+dy*c),
  size:b.size*f.scale,angle:b.angle+f.angle,squash:f.squash};
}
function flutterPose(seed,time,amount,span,u){
 const r=rand(seed),phase=r()*TAU,k=2.2+r()*1.1,wind=breeze(time,phase);
 const a=amount*Math.min(.18,span/Math.max(1,u)*.36);
 return {curl:a*(.45*Math.sin(time*k+phase)+.24*wind),twist:a*.49*Math.sin(time*k*1.1+phase-.6)};
}
function scene(g,shot,time,w,h,C,pat,opt,motion,kick,opacity,exit=0){
 if(!opt.decor||opacity<=.005||!shot||shot.mode==='ambient')return;
 const u=Math.min(w,h),m=shot.mode,v=variants[shot.variant??0]??variants[0],age=Math.max(0,time-shot.origin);
 const fx=layers(shot,time+.30,opt.transitions!==false&&motion>0);
 const route=hash(m+shot.origin)%3;
 const t=time*motion,seed=hash(m+':'+shot.variant+':'+shot.origin);
 const r=rand(seed);let k=0;const sheets=[];
 const p=(pts,col,opts={})=>{
  const index=k++;const q=fx.show(.035+Math.min(.43,index*.069),.53);
  if(!q)return;
  const dir=opts.dir??(index%2?1:-1),depth=clamp(opt.depth??.9);
  const pose=paperPose(index,t,motion*depth,q,dir,opts.turn??.14,!!opts.fold,kick,seed);
  const retreat=smooth((exit-.045*(index%4))/.865)*motion;
  const blow=shot.slow&&opt.windExit!==false&&exit>0?windFlight(shot,index,exit,w,h,motion,depth):null;
  const gust=breeze(t-.23*(3-index%4),index*.19)*depth*motion;
  pose.x+=gust*.023+retreat*(route===1?.06:.31)*v.x;
  pose.y+=gust*.016+retreat*(route===1?.34:.11)*v.y;
  pose.z-=retreat*depth*(.36+.10*(index%4));
  pose.pitch+=retreat*depth*(route===1?.88:.18)*v.y;
  pose.yaw+=retreat*depth*(route===1?.15:.85)*v.x;
  pose.curl+=depth*retreat*.30*dir+gust*.037;
  pose.twist+=gust*.047;
  if(blow){
   pose.x+=blow.x*v.sx/u;pose.y+=blow.y*v.sy/u;
   pose.roll+=blow.angle*v.sx*v.sy;pose.pitch+=blow.p*.85*depth;
   pose.yaw+=blow.p*1.12*depth;pose.curl+=blow.p*.20*depth;
  }
  // At zero depth still retain the original staggered 2D entrance, useful for reduced motion/low-end devices.
  pose.x+=motion*(1-depth)*(1-q)*.26*dir;
  pose.y+=motion*(1-depth)*(1-q)*.09*(index%3-1);
  const pivot=opts.x!=null&&opts.y!=null?[opts.x*w,opts.y*h]:null;
  const surface=projectPaper(pts,w,h,pose,seed+index*911,.0018,pivot);
  const fill=mix(C[col],C[0],(opts.light??.19)+.06*(1-index%4/3));
  sheets.push({surface,fill,alpha:opacity*(opts.alpha??.96)*Math.min(1,q*1.64)*(blow?.alpha??1),shadow:opts.shadow!==false,layer:index%4,index});
 };
 const poly=(pts,col,o)=>p(pts.map(([x,y])=>[x*w,y*h]),col,o);
 const strip=(fn,width,col,o,phase)=>p(ribbon(w,h,fn,width,phase),col,o);
 const arc=(x,y,rx,ry,a,b,width,col,o)=>p(ring(w,h,x,y,rx,ry,a,b,width),col,o);
 // Only graphic geometry is mirrored; the camera and reading order remain independent.
 g.save();g.translate(v.sx<0?w:0,v.sy<0?h:0);g.scale(v.sx,v.sy);
 switch(m){
 case 'tear':
  for(let i=0;i<4;i++){const y=.93-i*.105+.023*Math.sin(t*.6+i);poly([[-.19,y],[1.09,y-.78],[1.15,y-.66],[-.15,y+.15]],i%2?5:3,{alpha:.81,light:.22+i*.06,dir:i%2?1:-1})}
  break;
 case 'orbit':
  for(let i=0;i<3;i++){const a=t*.31+i*1.75;arc(.49,.50,.52-i*.057,.35-i*.033,a,a+PI*1.36,.035+i*.006,i===0?2:i===1?3:4,{light:.16,turn:.42})}
  break;
 case 'fold':
  for(let i=0;i<6;i++){
   const x=-.045+i*.20,yy=.20+(i%2?.20:0)+.04*Math.sin(t*.65+i);
   poly([[x,yy],[x+.12,yy-.16],[x+.21,yy+.48],[x+.09,yy+.64]],i%3===0?3:5,{fold:true,light:i%2?.58:.33,x:x+.1,y:.42});
   // the alternating fold faces carry different levels of ink.
  }break;
 case 'cutout':
  for(let i=0;i<4;i++){
   const x=.12+i*.27,y=.19+(i%2)*.55+.04*Math.sin(t*.71+i);
   arc(x,y,.17,.215,t*.17+i,t*.17+i+TAU*.88,.045, i%2?3:5,{light:.12,turn:.30});
  }break;
 case 'riso':
  for(let i=0;i<3;i++){const y=.94-i*.055;poly([[-.12,y],[.32,y-.01],[.69,y-.28],[1.09,y-.29],[1.09,y-.23],[.68,y-.19],[.27,y+.06]],i===1?2:4,{alpha:.68,light:.22,shadow:false,turn:.02})}
  break;
 case 'confetti':
  for(let i=0;i<11;i++){const x=(i%2?.12:.78)+.11*Math.sin(i*1.9+t*.49),y=r();
   poly([[x,y-.025],[x+.045,y-.05],[x+.085,y+.012],[x+.037,y+.043]],i%3+2,{x,y,alpha:.89,turn:.54})}
  break;
 case 'scroll':
  strip(q=>[-.12+1.26*q,.20+.60*q+.16*Math.sin(q*TAU*1.65+t*.62)],.115,3,{light:.30,turn:.18},t*.65);
  strip(q=>[-.12+1.26*q,.23+.62*q+.16*Math.sin(q*TAU*1.65+t*.62)],.052,5,{light:.18},t*.65);
  break;
 case 'shadow':
  for(let i=0;i<4;i++){const x=i%2?1.04:-.17,y=i<2?.09:.89;
   poly([[x,y-.18],[x+(i%2?-.39:.39),y-.17],[x+(i%2?-.30:.30),y+.07],[x,y+.23]],i%2?5:3,{light:.27,turn:.07,x,y})}
  break;
 case 'fan':
  for(let i=0;i<6;i++){const a=-PI*.68+i*.26+.12*Math.sin(t*.55),b=a+.13;const x=.04,y=.99;
   poly([[x,y],[x+1.30*Math.cos(a),y+1.85*Math.sin(a)],[x+1.26*Math.cos(b),y+1.85*Math.sin(b)]],i%3+2,{x,y,light:.43,turn:.82,alpha:.76})}
  break;
 case 'vertical':
  for(let i=0;i<6;i++){const x=.07+i*.177;const len=.15+.22*r()+.06*Math.sin(t*.6+i);
   poly([[x-.024,-.1],[x+.028,-.1],[x+.017,len],[x-.014,len+.04]],i%2?3:5,{x,y:0,light:.16,turn:.23})}
  break;
 case 'peel':
  for(let i=0;i<5;i++){const x=.29+i*.16+.023*Math.sin(t*.6+i);poly([[x-.1,-.1],[x+.065,-.1],[x+.145,.36],[x+.015,.61],[x+.165,1.1],[x+.03,1.1],[x-.088,.56],[x+.005,.3]],i%2?3:5,{x,y:.15,light:.40,fold:true,turn:.36})}
  break;
 case 'jump':
  for(let i=0;i<8;i++){const x=r(),y=i%2?.1:.83;poly([[x-.04,y],[x+.03,y-.04],[x+.08,y],[x+.015,y+.06]],i%3+2,{x,y,light:.18,turn:.65})}
  break;
 case 'tunnel':
  for(let i=0;i<4;i++){const s=1-i*.18, a=t*.22+i*.34;
   arc(.61,.5,.64*s,.55*s,a,a+TAU*.82,.052,i%2?5:3,{light:.24,turn:.28,x:.61,y:.50})}
  break;
 case 'puzzle':
  for(let i=0;i<7;i++){const x=(i%4)*.31-.08,y=i<4?.10:.90;poly([[x-.08,y-.09],[x+.12,y-.14],[x+.23,y-.02],[x+.13,y+.15],[x-.11,y+.10]],i%3+2,{x,y,light:.27,turn:.40})}
  break;
 case 'wave':
  for(let i=0;i<4;i++){let y=i<2?.08+i*.10:.82+(i-2)*.12;
   strip(q=>[-.1+1.2*q,y+.09*Math.sin(q*TAU*.85+t*.9+i*.55)],.10,i%2?3:5,{light:.12,turn:.05},t*.45)}
  break;
 }
 // Keep the material stacking order stable while the actual distance and shadow evolve.
 // Fast yaw/depth crossings must not reorder sheets from one frame to the next.
 sheets.sort((a,b)=>a.layer-b.layer||a.index-b.index);
 for(const sheet of sheets)paper(g,projectedPath(sheet.surface.points),sheet.fill,pat,u,sheet.alpha,sheet.shadow,sheet.surface);
 // Small ink details independently emerge after paper. Motion is tied to the lyric clock.
 const l=fx.lines*opacity,s=fx.spark*opacity;
 if(l>.005){
  const dots=opt.dots&&m!=='vertical';
  for(let i=0;i<6;i++){const y=i%2?.82:.18,x=((.12+i*.173+.02*Math.sin(t+i))%1+1)%1;
   const arr=[];for(let j=0;j<13;j++){const q=j/12;arr.push([(x+.13*(q-.5))*w,(y+.044*Math.sin(q*PI+t*.75+i))*h])}
   line(g,arr,C[i%2?2:1],l*.42,u*.0016,[u*.009,u*.005]);
   if(dots){g.save();g.fillStyle=rgba(C[i%2?3:2],s*.46);let size=u*.003;
    for(let a=0;a<5;a++)for(let b=0;b<3;b++){if((a+b)%3!==2)g.fillRect(x*w+(a-2)*size*2.4,(y+.056)*h+b*size*2.4,size,size)}
    g.restore()}
  }
 }
 g.restore();
}

// A lightly out-of-focus near plane, limited to the safe outer margins. It never crosses the text.
function foreground(g,shot,time,w,h,C,pat,opt,motion,kick,alpha){
 if(!shot||shot.mode==='ambient'||!opt.decor||!motion||!opt.depth||alpha<=.005)return;
 const u=Math.min(w,h),strength=clamp(opt.depth),seed=hash(shot.mode+':near:'+shot.origin+':'+shot.variant),r=rand(seed);
 const fx=layers(shot,time,opt.transitions!==false),v=variants[shot.variant??0]??variants[0];
 const tint=shot.mode==='riso'?2:5;
 // One large off-stage lifted corner and one drifting fragment, rather than constant confetti.
 for(let i=0;i<2;i++){
  const side=i?v.x:-v.x,cx=side<0?.012:.988,cy=i?.25+r()*.13:.70+r()*.17;
  const a=.038+.012*r(),b=.07+.032*r();
  const x=cx*w,y=cy*h,pts=[[x-a*w,y-b*h],[x+a*w,y-b*h*.59],[x+a*w*.7,y+b*h],[x-a*w*.7,y+b*h*.55]];
  const pose=paperPose(3+i,time*motion,motion*strength,fx.show(.40+i*.17,.55),side,.17,false,kick,seed);
  pose.z+=.22*strength;pose.x+=side*.045;pose.curl+=.09*strength;
  const surface=projectPaper(pts,w,h,pose,seed+i*13,.0016);
  // Clip strictly to the outside 7% of the stage, even after perspective and parallax.
  g.save();g.beginPath();g.rect(side<0?0:w*.93,0,w*.07,h);g.clip();
  paper(g,projectedPath(surface.points),mix(C[tint],C[0],.35),pat,u,alpha*fx.spark*strength*.71,true,surface);g.restore();
 }
}
function motionFor(mode,i,dir,q,u,age){
 const v=1-q,a=i*.66;
 switch(mode){
 case 'orbit':return [dir*v*u*.14*Math.cos(a+v*2),v*u*.14*Math.sin(a+v*2),dir*v*.38,1-.20*v];
 case 'fold':return [dir*v*u*.035,dir*v*u*.045,v*.055,1-.20*v];
 case 'riso':return [dir*v*u*.11,-v*u*.025,v*.04,1-.12*v];
 case 'confetti':return [dir*v*u*.20*Math.cos(a+.7),v*u*.20*Math.sin(a+.7),dir*v*.6,1-.35*v];
 case 'scroll':return [-dir*v*u*.22,v*u*.10,dir*v*.15,1-.17*v];
 case 'shadow':return [dir*v*u*.16,-dir*v*u*.09,dir*v*.09,1-.12*v];
 case 'fan':return [-dir*v*u*.17,v*u*.15,dir*v*.55,1-.25*v];
 case 'vertical':return [dir*v*u*.025,-v*u*.22,dir*v*.15,1-.13*v];
 case 'peel':return [dir*v*u*.09,-v*u*.06,dir*v*.18,1-.22*v];
 case 'jump':return [dir*v*u*.075,-v*u*.15,dir*v*.2,1-.30*v];
 case 'tunnel':return [dir*v*u*.11,v*u*.06,dir*v*.09,1-.41*v];
 case 'puzzle':return [v*u*.20*Math.cos(a+dir),v*u*.18*Math.sin(a+dir),dir*v*.49,1-.25*v];
 case 'wave':return [dir*v*u*.13,v*u*.105*Math.sin(a+v),dir*v*.12,1-.12*v];
 case 'cutout':return [dir*v*u*.04,v*u*.12,dir*v*.10,1-.30*v];
 default:return [-dir*v*u*.19,dir*v*u*.11,dir*v*.17,1-.17*v];
 }
}
const cardModes=new Set(['tear','fold','confetti','scroll','shadow','vertical','peel','jump','puzzle','wave']);
function groupCard(g,boxes,C,pat,u,seed,alpha,style,w,h,q,depth,windTime,windAmount){
 if(!boxes.length||alpha<=.005)return;
 const left=Math.min(...boxes.map(b=>b.x-b.size*(b.width*.57+.09)));
 const right=Math.max(...boxes.map(b=>b.x+b.size*(b.width*.57+.09)));
 const top=Math.min(...boxes.map(b=>b.y-b.size*.57));
 const bottom=Math.max(...boxes.map(b=>b.y+b.size*.57));
 const pad=Math.min(u*.014,(right-left)*.04);
 const pts=[[left-pad,top+pad*.2],[right+pad,top-pad*.4],[right+pad*.3,bottom+pad],[left-pad*.4,bottom+pad*.2]];
 const paperCol=mix(C[0],C[style%2?5:4],.13+style%3*.035);
 const d=clamp(depth),enter=1-q;
 const pose={z:-.14*enter*d,yaw:.75*enter*d*(style%2?1:-1),pitch:.24*enter*d,roll:.06*enter*d,x:0,y:enter*.021*d,curl:.18*enter*d,twist:.05*enter*d};
 if(windAmount&&seed%3!==0){
  const f=flutterPose(seed,windTime,windAmount,Math.min(right-left,bottom-top),u);
  pose.curl+=f.curl;pose.twist+=f.twist;
 }
 const surface=projectPaper(pts,w,h,pose,seed,.0019);
 paper(g,projectedPath(surface.points),paperCol,pat,u,alpha,true,surface);
}
function painter(canvas){
 const g=canvas.getContext('2d',{alpha:false});
 let cache=new WeakMap(),key='',pat=null;
 return function paint(shot,time,opt,kick=0,still=false,visible=true,state={}){
  const w=canvas.width,h=canvas.height,u=Math.min(w,h);
  const k=w+':'+h+':'+opt.zoom;
  if(k!==key){cache=new WeakMap();key=k}
  if(!pat&&opt.texture!==false)pat=texture(g);
  const tex=opt.texture===false?null:pat;
  const motion=still?0:clamp(opt.motion??1),t=opt.clock??time,C=tones(opt.palette,motion*t);
  const enabled=opt.transitions!==false&&motion>0;
  const prev=enabled?state.tail:null;
  const age=Math.max(0,time-shot.a);
  const windOut=opt.windExit!==false;
  const exit=clamp(age/(windOut?exitDuration(prev):.46)),overlap=smooth(exit);
  const gapExit=windOut&&enabled?state.gapWind||0:0;
  const lyricOpacity=state.drift!=null&&(!enabled||!windOut)?clamp(1-state.drift/.42):state.opacity;
  const restWeight=dt=>.32+.68*(1-smooth(dt/.93));
  const fade=enabled&&shot.continued&&state.restPaper?restWeight(state.restAge)*(1-overlap)+overlap:restWeight(state.drift||0);
  basePaper(g,w,h,motion*t,C,tex,opt.decor,motion,kick);
  // Do not rebuild a scene at each timestamp. Previous and incoming paper layers overlap.
  if(opt.decor)fibres(g,w,h,motion*t,C,kick);
  const outgoing=enabled&&!shot.continued&&((state.restPaper&&!(windOut&&state.restPaper.slow)?state.restPaper:null)||prev);
  if(outgoing){
   const strength=state.restPaper?restWeight(state.restAge):1;
   inFrame(g,outgoing,time,w,h,motion,()=>{
    scene(g,outgoing,time,w,h,C,tex,opt,motion,kick,strength*(1-overlap),exit);
    foreground(g,outgoing,time,w,h,C,tex,opt,motion,kick,strength*(1-overlap));
   });
  }
  const revealPaper=s=>enabled?smooth((time-s.origin+.30)/.62):1;
  const enter=(s,fn)=>inFrame(g,s,time,w,h,enabled?motion:0,fn);
  const sceneFade=fade*revealPaper(shot)*(1-gapExit);
  enter(shot,()=>scene(g,shot,time,w,h,C,tex,opt,motion,kick,sceneFade,gapExit));
  if(enabled&&state.incoming)enter(state.incoming,()=>scene(g,state.incoming,time,w,h,C,tex,opt,motion,kick,revealPaper(state.incoming)));
  if(!visible)return;
  // Only filled dots, one at a time. No hollow previews and no track-title fallback.
  if(opt.countdown&&state.countdown!=null){
   g.save();g.fillStyle=rgba(C[1],1);
   for(let i=0;i<3;i++){
    const dt=state.countdown-i*.56;if(dt<0)continue;
    const q=motion?ease((dt+.02)/.17):1;
    g.globalAlpha=clamp((1.8-state.countdown)/.14);
    g.beginPath();g.arc(w*.5+(i-1)*u*.061,h*.52,u*.012*q,0,TAU);g.fill();
   }g.restore();
  }
  const positions=s=>{
   if(!cache.has(s))cache.set(s,layout(g,s,w,h,opt.zoom??1));return cache.get(s);
  };
  const paintWords=(s,alpha=1,leaving=false,progress=exit)=>{
   if(alpha<=0||!s.glyphs.length)return;
   const bs=positions(s);if(!bs.length)return;
   const v=variants[s.variant??0]??variants[0],dir=v.sx;
   const now=time;
   const visibleAt=b=>still||!opt.reveal||s.glyphs[b.i].t<=(leaving?Math.min(shot.a===s.a?s.b:shot.a,now):now);
   const active=bs.filter(visibleAt);
   if(!active.length)return;
   g.save();
   // Typography is anchored to its precomputed composition. Never chase the newest
   // glyph, rotate the text camera or scale it to raw bass: that made settled words twitch.
   // The paper alone supplies the ongoing parallax and musical motion.
   const cards=cardModes.has(s.mode)&&opt.decor;
   const individual=['confetti','jump','puzzle','vertical'].includes(s.mode);
   const shown=[];
   const slowWind=leaving&&s.slow&&windOut&&enabled;
   const windStrength=clamp(opt.paperWind??.65)*motion*clamp(opt.depth??.9);
   const groups=new Map();
   if(slowWind)for(const b of bs){const id=individual?b.i:b.group;if(!groups.has(id))groups.set(id,[]);groups.get(id).push(b)}
   const flights=new Map();
   for(const [id,list] of groups){
    const pivot={x:list.reduce((n,b)=>n+b.x,0)/list.length,y:list.reduce((n,b)=>n+b.y,0)/list.length};
    flights.set(id,{pivot,f:windFlight(s,id,progress,w,h,motion,clamp(opt.depth??.9))});
   }
   const fly=b=>{const {pivot,f}=flights.get(individual?b.i:b.group);return flightBox(b,f,pivot)};
   const flyAlpha=b=>flights.get(individual?b.i:b.group).f.alpha;
   // Precompute glyph positions for each pass. New words do not render before their host timestamp.
   for(const b of active){
    const unit=s.glyphs[b.i];if(unit.c===' ')continue;
    const dt=now-unit.t, q=still||!motion||!opt.reveal?1:ease((dt+.012)/.19);
    const animation=motionFor(s.mode,b.i,dir,q,u,dt);
    // Short secondary arc vanishes exactly at landing. No live re-centering.
    const arc=Math.sin(PI*q)*(1-q);
    animation[1]+=arc*u*.065*v.y;
    animation[2]+=arc*.18*v.x;
    if(s.variant===2||s.variant===3)animation[0]*=.42;
    const dep=leaving&&!slowWind?smooth((progress-.16*b.i/Math.max(1,s.glyphs.length-1))/.84):0;
    const factor=1+(animation[3]-1)*motion;
    const xx=b.x+animation[0]*motion-dir*dep*motion*u*.20;
    const yy=b.y+animation[1]*motion+(h*.12-b.y)*dep*motion*.75;
    const size=b.size*factor*(1-.64*dep*motion);
    const landed={...b,x:xx,y:yy,size,angle:b.angle+animation[2]*motion-dir*dep*.19};
    const moved=slowWind?fly(landed):landed;
    shown.push({...moved,lift:Math.max((1-q)*motion,slowWind?progress*.5:0),rotation:moved.angle,alpha:alpha*(slowWind?flyAlpha(b):leaving?1-dep:clamp(q*1.6)),fit:b.fit});
   }
   if(cards&&!individual){
    for(const group of new Set(shown.map(b=>b.group))){
     const list=shown.filter(b=>b.group===group);
     // The backing paper opens with the group, before subsequent glyphs land on it.
     const full=bs.filter(b=>b.group===group),lead=full[0],q=still||!enabled?1:ease((time-s.glyphs[lead.i].t+.16)/.36);
     if(q>0){
      const retreat=leaving?overlap*motion:0;
      const backing=slowWind?full:leaving?full.map(b=>({...b,x:b.x-dir*retreat*u*.20,y:b.y+(h*.12-b.y)*retreat*.75,size:b.size*(1-.64*retreat)})):full;
      g.save();
      if(slowWind){
       const {pivot,f}=flights.get(group);
       g.translate(pivot.x+f.x,pivot.y+f.y);g.rotate(f.angle);g.scale(f.scale*f.squash,f.scale);g.translate(-pivot.x,-pivot.y);
      }
      groupCard(g,backing,C,tex,u,hash(s.mode+group+':'+s.variant),alpha*.92*q*(slowWind?flyAlpha(lead):1),group,w,h,slowWind?1:q*(1-retreat),(opt.depth??.9)*motion,t,windStrength);
      g.restore();
     }
    }
   }
   g.font=type;g.textAlign='center';g.textBaseline='alphabetic';g.lineJoin='round';
   for(const b of shown){
    if(b.alpha<=.001)continue;
    const unit=s.glyphs[b.i],col=b.group%3===1?C[2]:b.group%3===2?mix(C[1],C[3],.39):C[1];
    g.save();g.translate(b.x,b.y);g.rotate(b.rotation);g.scale(b.size*b.fit/100*(b.squash??1),b.size*b.fit/100);
    if(cards&&individual){
     const rw=b.width*56+9,rh=58;
     const seed=hash(s.mode+':'+b.i);
     if(windStrength&&seed%3!==0){
      const f=flutterPose(seed,t,windStrength,110,200);
      const surface=projectPaper([[100-rw,100-rh],[100+rw,98-rh],[103+rw,100+rh],[96-rw,103+rh]],200,200,
       {z:0,yaw:0,pitch:0,roll:0,x:0,y:0,...f},seed,.006,[100,100]);
      g.save();g.translate(-100,-100);
      paper(g,projectedPath(surface.points),mix(C[0],C[b.group%2?5:4],.20),tex,100,b.alpha,true,surface);g.restore();
     }else paper(g,ragged([[-rw,-rh],[rw,-rh-2],[rw+3,rh],[-rw-4,rh+3]],seed,1.5),mix(C[0],C[b.group%2?5:4],.20),tex,100,b.alpha,true);
    }
    // The riso offset is a complete glyph print that only appears with its main glyph.
    if((s.mode==='riso'||s.mode==='shadow')&&opt.decor){
     g.fillStyle=rgba(C[5],1);g.globalAlpha=b.alpha*.55;g.fillText(unit.c,b.dx+3,b.dy-3);
    }
    g.fillStyle=rgba(col,1);g.strokeStyle=rgba(col,1);g.globalAlpha=b.alpha;
    // Canvas shadow offsets are in backing pixels, independent of the text transform.
    // Cast only from the main fill, keeping the stroke and offset ink crisp.
    const strength=clamp(opt.glyphShadow??.65);
    if(strength){
     const em=Math.min(u*.29,b.size*b.fit),lift=b.lift;
     const ink=opt.palette==='black'?[24,24,24]:[52,38,28];
     g.shadowColor=rgba(ink,strength*(.41-.12*lift));
     g.shadowOffsetX=em*(.024+.018*lift);
     g.shadowOffsetY=em*(.044+.045*lift);
     g.shadowBlur=em*(.029+.055*lift);
    }
    g.fillText(unit.c,b.dx,b.dy);
    g.shadowColor='transparent';
    // Strengthen the available system font without mixing a fill-progress mask into the word.
    g.lineWidth=1.55;g.strokeText(unit.c,b.dx,b.dy);
    g.restore();
   }
   g.restore();
  };
  if(prev)enter(prev,()=>paintWords(prev,1-overlap,true));
  if(lyricOpacity!==0)enter(shot,()=>paintWords(shot,lyricOpacity??1,gapExit>0,gapExit||exit));
  enter(shot,()=>foreground(g,shot,time,w,h,C,tex,opt,motion,kick,sceneFade));
 };
}




const label=(zh,en)=>({'zh-CN':zh,en});
const toggle=(key,zh,en,defaultValue=true)=>({key,type:'boolean',label:label(zh,en),defaultValue});
const settings=[
 {key:'palette',type:'select',label:label('印刷配色','Palette'),defaultValue:'mist',options:[
  {value:'mist',label:label('纸色流转','Paper drift')},
  {value:'blue',label:label('蓝灰纸墨','Indigo')},{value:'red',label:label('朱砂暖纸','Vermilion')},{value:'black',label:label('黑白','Monochrome')}]},
 toggle('whole','整句显示','Full lines',false),toggle('reveal','逐字出现','Sequential entrance'),
 {key:'motion',type:'number',label:label('动态幅度','Motion'),min:0,max:1,step:.1,defaultValue:1},
 {key:'depth',type:'number',label:label('纸片空间纵深','Paper depth'),min:0,max:1,step:.1,defaultValue:.9},
 {key:'glyphShadow',type:'number',label:label('歌词阴影强度','Lyric shadow'),min:0,max:1,step:.05,defaultValue:.65},
 {key:'paperWind',type:'number',label:label('纸页风动强度','Paper breeze'),min:0,max:1,step:.1,defaultValue:.65},
 toggle('windExit','慢歌吹散退场','Slow phrase wind exit'),
 toggle('react','低频律动','Bass pulse'),toggle('decor','纸片与线条','Accents'),
 toggle('texture','纸张肌理','Paper texture'),toggle('dots','印刷网点','Halftone'),toggle('transitions','分层展开','Layered entrances'),
 toggle('countdown','间奏倒数圆点','Count-in dots'),
 {key:'quality',type:'number',label:label('渲染倍率','Render scale'),min:.5,max:1.5,step:.25,defaultValue:1}
];
const defaults=Object.fromEntries(settings.map(s=>[s.key,s.defaultValue]));
function mount(container,ctx,exporting=false){
 const canvas=document.createElement('canvas');
 canvas.style.cssText='position:absolute;inset:0;display:block;width:100%;height:100%;pointer-events:none';
 container.appendChild(canvas);
 const paint=painter(canvas);
 const stops=[];
 const idle={mode:'ambient',glyphs:[],origin:0,until:1,a:0,b:1};
 let opt,shots,last=NaN,disposed=false,show=true,sourceLines,sourceSeed,smoothedBass=0;
 const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
 function draw(force=false){
  if(disposed)return;
  let time=ctx.lyricTime.get();
  if(!Number.isFinite(time))time=0;
  const running=!exporting&&!ctx.staticMode&&ctx.isPaused?.()===false;
  // Audio clock resynchronization can briefly move backwards. Ignore sub-frame
  // corrections while playing; real backward seeks, paused scrubbing and stay exact.
  if(running&&Number.isFinite(last)&&time<last&&last-time<.08)time=last;
  if(!force&&time===last)return;
  const dt=time-last;
  last=time;
  const state=ctx.staticMode
   ? {shot:shots.find(s=>s.id===ctx.staticLineIndex)??shots[0]}
   : stageAt(shots,time);
  let kick=0;
  if(opt.react&&!exporting&&!ctx.staticMode&&opt.motion){
   try{
    const target=clamp(Number(ctx.audio?.getBands?.()?.bass)||0)*opt.motion;
    smoothedBass=Number.isFinite(dt)&&dt>=0&&dt<.25?smoothedBass+(target-smoothedBass)*(1-Math.exp(-dt*(target>smoothedBass?11:4.5))):target;
    kick=smoothedBass;
   }catch{smoothedBass=0}
  }else smoothedBass=0;
  paint(state.shot||idle,time,opt,kick,!!ctx.staticMode,show,state);
 }
 function resize(){
  if(disposed)return;
  const w=Math.max(1,container.clientWidth),h=Math.max(1,container.clientHeight);
  const ratio=Math.min((globalThis.devicePixelRatio||1)*opt.quality,exporting?4:2,Math.sqrt(8294400/(w*h)),8192/Math.max(w,h));
  const W=Math.max(1,Math.round(w*ratio)),H=Math.max(1,Math.round(h*ratio));
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
  draw(true);
 }
 function refresh(){
  if(disposed)return;
  const display=ctx.getDisplay?.()||{};
  const next={...defaults,...ctx.getSettings?.()};
  if(!shots||next.whole!==opt.whole||sourceLines!==ctx.lines||sourceSeed!==ctx.seed){sourceLines=ctx.lines;sourceSeed=ctx.seed;shots=plan(ctx.lines||[],ctx.seed,next.whole);last=NaN;smoothedBass=0;}
  opt=next;show=display.showText!==false;
  opt.zoom=Math.min(1.04,Math.max(.55,Number(display.lyricsFontScale)||1));
  opt.motion=reduced?.matches?0:clamp(opt.motion);
  resize();
 }
 function dispose(){
  if(disposed)return;
  disposed=true;for(const fn of stops)if(typeof fn==='function')fn();
  canvas.remove();canvas.width=canvas.height=1;
 }
 try{
  refresh();stops.push(ctx.onChange(refresh));stops.push(ctx.onResize(resize));
  if(!ctx.staticMode){
   stops.push(ctx.onFrame(()=>draw()));
   if(ctx.onLyricTime)stops.push(ctx.onLyricTime(()=>{if(exporting||ctx.isPaused?.())draw()}));
  }
 }catch(e){dispose();throw e}
 return dispose;
}
function activate(folium){
 folium.registries.visualizers.register({id:'chroma-cut',label:label('映彩 · ChromaCut','ChromaCut'),order:436,
  hostLayers:{background:false,subtitles:true},settings,
  mount:(container,ctx)=>mount(container,ctx,folium.env?.context==='export')});
}

export default activate;
