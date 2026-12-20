// Kinetic Lyrics by Il-Kikkinu · Folia 适配与扩展 NaLuna。来源和授权状态见 THIRD_PARTY_NOTICES.md。
const styles="#light{position:absolute;left:0;top:0;width:var(--lsz,1600px);height:var(--lsz,1600px);margin:calc(var(--lsz,1600px)/-2) 0 0 calc(var(--lsz,1600px)/-2);\n  pointer-events:none;opacity:0;mix-blend-mode:screen;will-change:transform,opacity;display:block;\n  transition:transform 1.1s cubic-bezier(.3,.8,.3,1)}\n.ws.glint{text-shadow:0 0 calc(var(--glow,.12em)*2.2) color-mix(in srgb,var(--accent) 60%,white)!important;transition:text-shadow .05s}\n/* transition themes: timing per theme, extra effects via individual 'translate'/'clip-path' so they don't fight the layout transform */\n.t-slam{transition:transform .85s cubic-bezier(.16,1,.3,1),opacity .3s .1s}\n.t-drop{transition:transform .9s cubic-bezier(.34,1.45,.6,1),opacity .25s .1s}\n.t-zoom{transition:transform .7s cubic-bezier(.2,.9,.25,1),opacity .4s .05s}\n.t-spin{transition:transform 1s cubic-bezier(.2,1.2,.3,1),opacity .35s .1s}\n.t-fade{transition:transform 1.4s cubic-bezier(.2,.7,.2,1),opacity .9s}\n.t-wipe{transition:clip-path .55s cubic-bezier(.7,0,.2,1) .05s,opacity .01s .05s;clip-path:inset(0 100% 0 0)}\n.t-wipe.on{clip-path:inset(-40% -12% -40% -12%)}\n.t-rise{transition:clip-path .6s cubic-bezier(.7,0,.2,1) .05s,transform .7s cubic-bezier(.16,1,.3,1),opacity .01s .05s;clip-path:inset(100% 0 0 0)}\n.t-rise.on{clip-path:inset(-40% -12% -40% -12%)}\n.t-glitch{transition:opacity .01s}\n.t-glitch.on{animation:glitch .45s steps(1) both}\n@keyframes glitch{0%{translate:-40px 6px;opacity:.9}12%{translate:28px -10px}24%{translate:-14px 3px;opacity:.4}36%{translate:22px 0;opacity:1}48%{translate:-6px -4px}60%{translate:10px 2px;opacity:.6}72%{translate:-3px 0;opacity:1}100%{translate:0 0}}\n.t-pop{transition:transform .55s cubic-bezier(.3,1.8,.5,1),opacity .15s .05s}\n.t-gravity{transition:transform .95s cubic-bezier(.3,1.35,.55,1) .18s,opacity .01s .18s}\n.t-carry{transition:transform .75s cubic-bezier(.65,0,.25,1),opacity .01s}\n.t-collide{transition:opacity .01s}\n.carried .ws{opacity:.4}.carried .ws.on{opacity:1}\n.t-flip,.t-swing{transition:transform .8s cubic-bezier(.2,1.25,.35,1),opacity .2s .05s;transform-origin:50% 50%;backface-visibility:hidden}\n.t-stretch{transition:transform .6s cubic-bezier(.15,1.3,.3,1),opacity .15s}\n.t-squash{transition:transform .5s cubic-bezier(.3,1.9,.5,1),opacity .1s}\n.t-rubber{transition:transform .9s cubic-bezier(.2,2.2,.4,.8),opacity .1s}\n.t-skew{transition:transform .75s cubic-bezier(.16,1.15,.3,1),opacity .2s .05s}\n.t-fly{transition:transform 1s cubic-bezier(.12,.9,.25,1),opacity .3s .1s}\n.t-orbit{transition:transform 1.1s cubic-bezier(.25,.9,.3,1),opacity .35s .1s}\n.t-split{transition:clip-path .6s cubic-bezier(.7,0,.2,1) .05s,opacity .01s .05s;clip-path:inset(0 50% 0 50%)}\n.t-split.on{clip-path:inset(-40% -12% -40% -12%)}\n.t-iris{transition:clip-path .7s cubic-bezier(.6,0,.2,1) .05s,transform .9s cubic-bezier(.2,.8,.3,1),opacity .01s .05s;clip-path:circle(0% at 50% 50%)}\n.t-iris.on{clip-path:circle(110% at 50% 50%)}\n.t-cascade,.t-wave{transition:opacity .01s}\n.l{display:inline-block}\n.t-cascade .l{opacity:0;translate:0 -.7em;rotate:-12deg;transition:translate .45s cubic-bezier(.2,1.5,.4,1),rotate .45s,opacity .15s;transition-delay:calc(var(--i)*28ms)}\n.t-cascade .ws.on .l{opacity:1;translate:0 0;rotate:0deg}\n.t-wave .l{opacity:0;translate:0 .55em;scale:.6;transition:translate .5s cubic-bezier(.3,1.6,.5,1),scale .5s cubic-bezier(.3,1.6,.5,1),opacity .2s;transition-delay:calc(var(--i)*35ms)}\n.t-wave .ws.on .l{opacity:1;translate:0 0;scale:1}\n.ex-glitch{animation:glitchOut .3s steps(1) forwards}\n@keyframes glitchOut{0%{translate:0 0}25%{translate:30px -8px;opacity:.7}50%{translate:-24px 6px;opacity:.9}75%{translate:12px 0;opacity:.3}100%{translate:0 0;opacity:0}}\n/* words are inline-blocks so each can move on its own (spaces live outside the spans) */\n.ws{display:inline-block}\n.adlib{font-family:Consolas,\"Cascadia Mono\",monospace;text-transform:lowercase;letter-spacing:.2em;opacity:.55}\n#stage{position:absolute;inset:0}\n#mgl{position:absolute;left:0;top:0;overflow:hidden;pointer-events:none;contain:strict;color:var(--text)}#mgpan,#mgtop{position:absolute;inset:0;pointer-events:none}#mgtop{z-index:20}.paper.mgShot #tickbox{display:none}\n.paper.mgAcc #stage{--text:#0b0b0d;--accent:#f4f1ea}.paper.mgPaper #stage{--text:#0b0b0d}.paper.mgAcc #stage .ws,.paper.mgPaper #stage .ws,.paper.mgAcc #stage .u,.paper.mgPaper #stage .u{color:#0b0b0d!important;text-shadow:none!important;-webkit-text-stroke-color:#0b0b0d!important}.paper.mgAcc #stage .ws.key,.paper.mgAcc #stage .u.key{color:#f4f1ea!important}\n.mgp{position:absolute;transition:background .25s}.mgs{position:absolute;inset:0;z-index:1}\n.mgm{position:absolute;overflow:hidden;white-space:nowrap}.mgi{position:absolute;left:0;white-space:nowrap;will-change:transform}\n.mgb{position:absolute;inset:0;transform:scaleX(0)}.mgfw{position:absolute;inset:0;overflow:hidden;will-change:transform}\n.mgo{color:transparent!important;-webkit-text-stroke-width:.022em}.mgl1{position:absolute}.mgcur{position:absolute;left:0;top:0}\n.mgwipe{position:absolute;inset:0;z-index:5}.mgflash{position:absolute;inset:0;background:#fff;z-index:6;opacity:0}\n.mg-big{font-family:\"Bahnschrift\",Anton,Impact,\"Microsoft YaHei UI\",\"Yu Gothic UI\",\"Malgun Gothic\",sans-serif;font-weight:700;font-stretch:condensed;font-variation-settings:\"wdth\" 75,\"wght\" 700;text-transform:uppercase;line-height:.9;font-synthesis:none}\n.mg-blk{font-family:\"Segoe UI Black\",\"Archivo Black\",\"Microsoft YaHei\",\"Yu Gothic\",\"Malgun Gothic\",sans-serif;font-weight:900;line-height:.98;letter-spacing:-.03em;font-synthesis:none}\n.mg-mono{font-family:Consolas,\"Anonymous Pro\",\"MS Gothic\",monospace;text-transform:uppercase;letter-spacing:.3em;line-height:1.3}\n.mg-mono2{font-family:Consolas,\"Anonymous Pro\",\"MS Gothic\",monospace;line-height:1.3}\n.box{position:absolute;overflow:visible;will-change:transform}\n.exit,.cam{position:absolute;inset:0;transform-origin:center}\n.exit{transition:transform .6s cubic-bezier(.6,0,.4,1),opacity .55s ease .05s}\n.cam{animation:drift 40s ease-in-out infinite alternate}\n@keyframes drift{from{transform:rotate(-.6deg) scale(1)}to{transform:rotate(.6deg) scale(1.012)}}\n.grp{position:absolute;inset:0;pointer-events:none}\n.u{position:absolute;left:0;top:0;white-space:nowrap;line-height:.9;\n   will-change:auto}\n.ws{opacity:0;transition:opacity .15s}\n.ws.on{opacity:1}\n.ws.hot{text-shadow:0 0 var(--glow,.12em) color-mix(in srgb,var(--accent) 70%,transparent)}\n\n.f-cond{font-family:\"Bahnschrift\",\"Microsoft YaHei UI\",\"Yu Gothic UI\",\"Malgun Gothic\",sans-serif;font-weight:700;font-stretch:condensed;font-variation-settings:\"wdth\" 75,\"wght\" 700;text-transform:uppercase;letter-spacing:-.01em}\n.f-black{font-family:\"Segoe UI Black\",\"Segoe UI\",\"Microsoft YaHei\",\"Yu Gothic\",\"Malgun Gothic\",sans-serif;font-weight:900;letter-spacing:-.04em}\n.f-impact{font-family:Impact,Haettenschweiler,\"Microsoft YaHei\",\"Yu Gothic\",\"Malgun Gothic\",sans-serif;text-transform:uppercase}\n.f-serif{font-family:Georgia,\"Times New Roman\",\"SimSun\",\"Yu Mincho\",\"Batang\",serif;font-style:italic;font-weight:400;letter-spacing:-.02em}\n.f-mono{font-family:Consolas,\"Cascadia Mono\",\"MS Gothic\",\"SimHei\",monospace;text-transform:uppercase;letter-spacing:.35em;font-weight:400}\n\n.acc{color:var(--accent)}\n.outline{color:transparent;-webkit-text-stroke:max(1.5px,.018em) var(--text)}\n.outline.acc{-webkit-text-stroke-color:var(--accent)}\n.ghost{color:transparent;-webkit-text-stroke:max(1px,.012em) var(--text)}";
const english={"流动字幕 · 完全自定义":"Lyrics Motion · Custom","构图预览":"Layout preview","无":"None","基线流动":"Baseline flow","堆叠":"Stack","主视觉":"Hero word","阶梯":"Stairs","立柱":"Column","对角":"Diagonal","居中":"Centered","网格":"Grid","锯齿":"Zigzag","十字":"Cross","画框":"Frame","高塔":"Tower","拱形":"Arch","金字塔":"Pyramid","波浪":"Wave","螺旋":"Spiral","回声":"Echo","倒影":"Reflection","圆环":"Ring","转角":"Corner","斜切拖影":"Diagonal trail","广告牌":"Billboard","引语":"Quotation","打字机":"Typewriter","首字放大":"Drop cap","错落":"Staggered","散布":"Scatter","大字报":"Bold poster","攀爬":"Climb","首尾强调":"First and last","头条":"Headline","双柱":"Twin columns","旗帜":"Banners","扇形":"Fan","剪贴":"Collage","斜叠":"Tilted stack","书挡":"Bookends","菱形":"Diamond","仅显示所选构图，不兼容的句子跳过。选择无恢复自动构图。":"Show only this layout and skip incompatible lines. Choose None to resume automatic layouts.","实时预览":"Live preview","进场预览":"Entrance preview","弹出":"Pop","落下":"Drop","重力坠落":"Free fall","横冲":"Slam","推近":"Zoom in","旋转":"Spin","淡入":"Fade in","升起":"Rise","横向擦入":"Horizontal wipe","中分":"Split reveal","圆形展开":"Iris","翻牌":"Flip","开门":"Swing open","拉伸":"Stretch","压扁":"Squash","弹性":"Elastic","倾斜滑入":"Skew slide","飞入":"Fly in","绕入":"Orbit","逐字落":"Letter drop","逐字浪":"Letter wave","碰撞":"Collision","仅使用所选进场。单独预览时使用基线排版。海报使用内置进场。":"Preview this entrance on the selected layout or on Baseline flow if no layout is selected. Posters use their own entrances.","风格预设":"Style preset","自定义":"Custom","清静":"Calm","均衡":"Balanced","炸场":"High energy","混乱":"Chaotic","预设会接管镜头、进场、混乱程度和音乐动效。选回自定义，恢复自己的参数。":"Presets override camera movement, entrances, layout randomness and music effects. Choose Custom to restore your settings.","风格与构图":"Style and layout","自动构图的混乱程度（%）":"Auto layout randomness (%)","主字体":"Main font","跟随 Folia":"Use Folia font","窄体":"Condensed","黑体":"Heavy sans","粗冲击":"Impact font","衬线斜体":"Italic serif","等宽":"Monospace","所有文字构图、动效海报和留影统一使用该字体，翻译不变。":"Applies to all layouts, posters and trails. The translation font stays the same.","镜头模式":"Camera mode","跟随唱词":"Follow Words","长运镜 · 一镜到底":"One Take","网页自动":"Auto (original)","节奏推拉":"Rhythmic zoom","轻微移动":"Subtle motion","固定":"Fixed","跟随唱词：每句都跟词。长运镜：在同一张画布上一直跟词，连续接句不重置镜头。网页自动 / 节奏推拉 / 轻微移动 / 固定：按网页原稿的镜头方式。句子之间的交接方式由下面的「句子转场」决定。":"Follow Words tracks each line separately. One Take follows the lyrics across lines without resetting the camera. The other modes use the original camera behavior. Use Line transition to control how lines change.","镜头":"Camera","句子转场":"Line transition","直接切换":"Cut","淡出淡入":"Crossfade","上推":"Push up","仅控制换句时的画面效果。跨句连续运镜请在镜头模式中选择「长运镜 · 一镜到底」。":"Applies when lines change. For continuous camera movement across lines, select One Take under Camera mode.","跟随唱词 · 共词继承":"Follow Words · Carry shared words","共词继承概率（%）":"Word carryover chance (%)","共词匹配范围":"Shared word matching","优先句尾接句尾，其次句尾接句首":"End to end, then end to start","仅句尾接句尾":"End to end only","仅句尾接句首":"End to start only","任意位置（优先可见共词）":"Anywhere (visible words first)","跟随唱词时，每对相邻歌词最多迁移一个共词。忽略大小写和首尾标点。任意位置优先选画面内的共词，同等条件优先句尾。屏外共词从对应边缘接回。":"Follow Words carries one shared word at most between consecutive lines, ignoring case and surrounding punctuation. Anywhere prioritizes visible words, then line endings. Offscreen words return from the nearest edge.","镜头平滑度（%）":"Camera smoothing (%)","移镜方向":"Pan direction","自动转向":"Auto","向右":"Right","向下":"Down","向左":"Left","向上":"Up","移镜时长上限（毫秒）":"Max pan duration (ms)","移镜倾角（度）":"Camera roll (°)","移镜拉远（%）":"Pullback (%)","一镜到底 · 前句留影（%）":"One Take · Trail opacity (%)","一镜到底 · 留影时长（毫秒，含退场）":"One Take · Trail duration incl. exit (ms)","一镜到底 · 留影消失动画":"One Take · Trail exit","渐隐":"Fade out","模糊渐隐":"Blur and fade","缩小渐隐":"Shrink and fade","直接消失":"Disappear instantly","仅一镜到底生效。跟随唱词只保留继承的共词。时长从下一句起唱算起，设为 0 关闭留影。":"Only One Take leaves a trail. Follow Words keeps just the shared word. The timer starts when the next line begins. Set the duration to 0 to disable trails.","等末音唱完再移镜（长运镜可延续至下句）":"Wait for the last note before panning (One Take may continue into the next line)","镜头移动强度（%）":"Camera movement (%)","音乐呼吸（%）":"Music pulse (%)","音乐与文字":"Music and text","鼓点动效":"Beat effect","整体弹跳 + 字块抖动":"Bounce and shake words","整体弹跳":"Bounce entire layout","字块抖动":"Shake words","关闭":"Off","鼓点力度（%）":"Beat strength (%)","鼓点环境光":"Ambient beat lighting","歌词字号倍率":"Lyric font scale","画布大小（%）":"Canvas size (%)","跟随唱词和长运镜可以放大到 140%。其他模式按整屏排版，最多用到 100%。":"Follow Words and One Take support up to 140%. Other modes fit the screen and are capped at 100%.","显示翻译":"Show translation","显示歌名和歌手":"Show song title and artist","当前唱词发光":"Glow on active word","跟随播放器主题色":"Use player theme colors","副歌整屏换色":"Change background color during chorus","强调色（如 #ff5679，留空跟随主题）":"Accent color (e.g. #ff5679, blank for theme)","精细控制":"Fine tuning","文字颜色（留空跟随主题）":"Text color (blank for theme)","翻译 / 歌名颜色（留空跟随文字颜色）":"Translation and title color (blank for text color)","英文强制大写":"Uppercase English lyrics","发光强度（%）":"Glow intensity (%)","翻译字号（%）":"Translation size (%)","底部安全区（%）":"Bottom safe area (%)","句末镜头回正（关闭则停在最后唱到的词）":"Recenter after each line (off keeps the last word in focus)","歌词水平偏移（%）":"Horizontal offset (%)","歌词垂直偏移（%）":"Vertical offset (%)","鼓点灵敏度（%）":"Beat sensitivity (%)","文字构图 · 勾选要用的":"Text layouts · Select to enable","色条揭幕":"Color bar reveal","动效海报 · 勾选要用的":"Animated posters · Select to enable","冲击":"Impact","巨字":"Giant type","方框印章":"Boxed stamp","逐级上升":"Rising steps","杂志标题":"Magazine headline","分屏":"Split screen","横幅":"Banner","英文打字":"English typewriter","跑马灯":"Marquee","渐强":"Crescendo","对列":"Facing columns","荧光笔":"Highlighter","章节":"Chapter","快切":"Rapid cuts","进场动画 · 勾选要用的":"Entrances · Select to enable"};
function zh(t){
 const poster=t.startsWith('海报 · ');
 const translation=english[poster?t.slice('海报 · '.length):t];
 return {'zh-CN':t,en:translation?(poster?'Poster · ':'')+translation:t};
}
// Folia caches the style tile using zh-CN first, even in English.
// Read the host language for that fallback. The panel resolves its own locale.
function styleName(title){
 const labels=zh(title);
 return {get 'zh-CN'(){
  const lang=typeof document==='undefined'?'':document.documentElement?.lang;
  return /^en(?:-|$)/i.test(lang)?labels.en:title;
 },en:labels.en};
}
const select=(key,title,items,help)=>({key,type:'select',label:zh(title),defaultValue:items[0][0],options:items.map(([value,t])=>({value,label:zh(t)})),...(help?{description:zh(help)}:{})});
const knob=(key,title,min,max,step,defaultValue)=>({key,label:zh(title),type:'number',min,max,step,defaultValue});
const flag=(key,title,defaultValue)=>({key,label:zh(title),type:'boolean',defaultValue});
const group=(title,...items)=>items.map(item=>({...item,group:zh(title)}));
const LAYOUTS=[['flow','基线流动'],['stack','堆叠'],['hero','主视觉'],['stair','阶梯'],['column','立柱'],['split','对角'],['center','居中'],['grid','网格'],['zigzag','锯齿'],['cross','十字'],['frame','画框'],['tower','高塔'],['arc','拱形'],['pyramid','金字塔'],['wave','波浪'],['spiral','螺旋'],['echo','回声'],['mirror','倒影'],['ring','圆环'],['corner','转角'],['diag','斜切拖影'],['billboard','广告牌'],['quote','引语'],['typewriter','打字机'],['initial','首字放大'],['chaos','错落'],['scatter','散布'],['caps','大字报'],['climb','攀爬'],['sandwich','首尾强调'],['headline','头条'],['pillars','双柱'],['banners','旗帜'],['fan','扇形'],['ransom','剪贴'],['tilt','斜叠'],['bookends','书挡'],['diamond','菱形']];
const POSTERS=[['barreveal','色条揭幕'],['slamin','冲击'],['giant','巨字'],['boxed','方框印章'],['steps','逐级上升'],['editorial','杂志标题'],['splitscreen','分屏'],['band','横幅'],['typeon','英文打字'],['marquee','跑马灯'],['crescendo','渐强'],['sides','对列'],['highlighter','荧光笔'],['chapter','章节'],['rapid','快切']];
const TRANSITIONS=[['pop','弹出'],['drop','落下'],['gravity','重力坠落'],['slam','横冲'],['zoom','推近'],['spin','旋转'],['fade','淡入'],['rise','升起'],['wipe','横向擦入'],['split','中分'],['iris','圆形展开'],['flip','翻牌'],['swing','开门'],['stretch','拉伸'],['squash','压扁'],['rubber','弹性'],['skew','倾斜滑入'],['fly','飞入'],['orbit','绕入'],['cascade','逐字落'],['wave','逐字浪'],['collide','碰撞']];
const preset=(chaos,reactivity,camera,enter,beatMode,power)=>({layout:'auto',chaos,reactivity,camera,enter,beatMode,power});
const presets={calm:preset(15,35,'off','smooth','bounce',30),balanced:preset(35,60,'follow','mixed','both',65),hype:preset(55,85,'follow','energetic','both',100),chaotic:preset(100,100,'follow','mixed','both',140)};
// null 表示未限制，空集合表示不选这一类；两类构图都清空时回到混排。
function pickOf(raw){
 const some=(list,prefix,all)=>{const on=list.filter(([id])=>raw[prefix+id]!==false).map(([id])=>id);return on.length===all?null:new Set(on)};
 return {comps:some(LAYOUTS,'c_',LAYOUTS.length),mgs:some(POSTERS,'p_',POSTERS.length),trans:some(TRANSITIONS,'t_',TRANSITIONS.length)};
}
const cameraGroup=(...matching)=>group('镜头',
 select('camera','镜头模式',[['follow','跟随唱词'],['stream','长运镜 · 一镜到底'],['auto','网页自动'],['tiktok','节奏推拉'],['subtle','轻微移动'],['off','固定']],'跟随唱词：每句都跟词。长运镜：在同一张画布上一直跟词，连续接句不重置镜头。网页自动 / 节奏推拉 / 轻微移动 / 固定：按网页原稿的镜头方式。句子之间的交接方式由下面的「句子转场」决定。'),
 select('transition','句子转场',[['none','直接切换'],['fade','淡出淡入'],['push','上推'],['zoom','推近']],'仅控制换句时的画面效果。跨句连续运镜请在镜头模式中选择「长运镜 · 一镜到底」。'),
 flag('inheritWord','跟随唱词 · 共词继承',true),
 knob('inheritChance','共词继承概率（%）',0,100,5,30),
 ...matching,
 knob('smooth','镜头平滑度（%）',0,100,5,50),
 select('direction','移镜方向',[['auto','自动转向'],['right','向右'],['down','向下'],['left','向左'],['up','向上']]),
 knob('travelMs','移镜时长上限（毫秒）',250,1200,50,750),knob('roll','移镜倾角（度）',0,18,1,6),
 knob('pullback','移镜拉远（%）',0,80,5,30),knob('trail','一镜到底 · 前句留影（%）',0,50,5,25),
 knob('trailMs','一镜到底 · 留影时长（毫秒，含退场）',0,5000,50,1000),
 select('trailExit','一镜到底 · 留影消失动画',[['fade','渐隐'],['blur','模糊渐隐'],['shrink','缩小渐隐'],['cut','直接消失']],'仅一镜到底生效。跟随唱词只保留继承的共词。时长从下一句起唱算起，设为 0 关闭留影。'),
 flag('waitEnd','等末音唱完再移镜（长运镜可延续至下句）',false),knob('camAmount','镜头移动强度（%）',0,100,5,65));
const soundGroup=()=>group('音乐与文字',
 knob('reactivity','音乐呼吸（%）',0,100,5,60),
 select('beatMode','鼓点动效',[['both','整体弹跳 + 字块抖动'],['bounce','整体弹跳'],['shake','字块抖动'],['off','关闭']]),
 knob('power','鼓点力度（%）',0,150,5,70),flag('flash','鼓点环境光',true),
 knob('fontScale','歌词字号倍率',.6,1.6,.05,1),{...knob('zoom','画布大小（%）',60,140,5,110),description:zh('跟随唱词和长运镜可以放大到 140%。其他模式按整屏排版，最多用到 100%。')},
 flag('translation','显示翻译',true),flag('showSong','显示歌名和歌手',false),
 flag('glow','当前唱词发光',true),
 flag('palette','跟随播放器主题色',false),flag('panel','副歌整屏换色',false));
const pickerGroups=()=>[
 ...group('文字构图 · 勾选要用的',...LAYOUTS.map(([id,label])=>flag('c_'+id,label,true))),
 ...group('动效海报 · 勾选要用的',...POSTERS.map(([id,label])=>flag('p_'+id,label,true))),
 ...group('进场动画 · 勾选要用的',...TRANSITIONS.map(([id,label])=>flag('t_'+id,label,true)))];
const presetField=()=>select('preset','风格预设',[['custom','自定义'],['calm','清静'],['balanced','均衡'],['hype','炸场'],['chaotic','混乱']],'预设会接管镜头、进场、混乱程度和音乐动效。选回自定义，恢复自己的参数。');
const defaultsOf=settings=>Object.assign({layout:'auto',enter:'mixed'},Object.fromEntries(settings.map(s=>[s.key,s.defaultValue])));
const optionsOf=settings=>{
 const defaults=defaultsOf(settings);
 return raw=>{
  const r={...raw};
  // 兼容已移除的旧选项，不改写用户选择的其他转场。
  if(r.camera==='travel')r.camera='follow';
  if(r.transition==='ae')r.transition='none';
  const merged={...defaults,...r,...presets[r.preset]};
  const set=pickOf(raw);merged.pick=set.comps||set.mgs||set.trans?set:null;return merged;
 };
};

const text=(key,title,defaultValue='')=>({key,label:zh(title),type:'text',defaultValue});
const settings=[
 ...group('实时预览',
  select('previewLayout','构图预览',[['none','无'],...LAYOUTS,...POSTERS.map(([k,v])=>[k,'海报 · '+v])],'仅显示所选构图，不兼容的句子跳过。选择无恢复自动构图。'),
  select('previewEnter','进场预览',[['none','无'],...TRANSITIONS],'仅使用所选进场。单独预览时使用基线排版。海报使用内置进场。')),
 ...group('风格与构图',
  presetField(),
  knob('chaos','自动构图的混乱程度（%）',0,100,5,35),
  select('face','主字体',[['auto','跟随 Folia'],['f-cond','窄体'],['f-black','黑体'],['f-impact','粗冲击'],['f-serif','衬线斜体'],['f-mono','等宽']],'所有文字构图、动效海报和留影统一使用该字体，翻译不变。')),

 ...cameraGroup(select('inheritMatch','共词匹配范围',[['edges','优先句尾接句尾，其次句尾接句首'],['end','仅句尾接句尾'],['start','仅句尾接句首'],['any','任意位置（优先可见共词）']],'跟随唱词时，每对相邻歌词最多迁移一个共词。忽略大小写和首尾标点。任意位置优先选画面内的共词，同等条件优先句尾。屏外共词从对应边缘接回。')),
 ...soundGroup(),
 ...group('精细控制',
  text('accentColor','强调色（如 #ff5679，留空跟随主题）',''),
  text('textColor','文字颜色（留空跟随主题）',''),
  text('subColor','翻译 / 歌名颜色（留空跟随文字颜色）',''),
  flag('upper','英文强制大写',false),
  knob('glowScale','发光强度（%）',0,200,5,100),
  knob('subScale','翻译字号（%）',50,200,5,100),
  knob('bottomInset','底部安全区（%）',0,25,1,0),
  flag('recenter','句末镜头回正（关闭则停在最后唱到的词）',false),
  knob('stageX','歌词水平偏移（%）',-20,20,1,0),
  knob('stageY','歌词垂直偏移（%）',-20,20,1,0),
  knob('beatSens','鼓点灵敏度（%）',50,200,5,100)),
 ...pickerGroups()
];
const defaults=defaultsOf(settings);
const configured=optionsOf(settings);
function options(raw){
 const r=configured({...raw,layout:'auto',enter:'mixed'});
 const layout=[...LAYOUTS,...POSTERS].some(([k])=>k===r.previewLayout)?r.previewLayout:null;
 const enter=TRANSITIONS.some(([k])=>k===r.previewEnter)?r.previewEnter:null;
 if(!layout&&!enter)return r;
 return {...r,preview:true,pick:null,layout:layout||'flow',enter:enter||'mixed',
   inheritWord:false,transition:'none',camera:r.camera==='auto'?'follow':r.camera};
}
export default function activate(folium){
 folium.registries.visualizers.register({id:'motion',label:styleName('流动字幕 · 完全自定义'),order:462,settings,hostLayers:{background:true,subtitles:false},mount:(container,ctx)=>mount(container,ctx,folium.theme)});
}

function mount(container,ctx,themeApi){
 const host=document.createElement('div');host.style.cssText='position:relative;width:100%;height:100%;overflow:hidden;pointer-events:none';container.appendChild(host);
 const shadow=host.attachShadow({mode:'open'}),sheet=document.createElement('style'),root=document.createElement('div');
 sheet.textContent=styles+`
 .paper{position:absolute;inset:0;isolation:isolate;overflow:hidden;--accent:#ff4d6d;--text:#f4f1ea;color:var(--text);font:normal 16px sans-serif;direction:ltr}
 *{margin:0;padding:0;box-sizing:border-box}
 #stage,#mgl,#mgpan,#rig,#plane,#memory,#beat{position:absolute;inset:0}
 #plane,#beat{transform-origin:center}
 .tracking .cam{animation:none}
 .tracking #mgl{contain:none;overflow:visible}
 .tracking #rig{clip-path:inset(0 0 var(--reserve,0px) 0)}
 .tracking #plane,.tracking :is(.grp,.mgs){transform-origin:0 0}
 .tracking #memory{z-index:0}.tracking #beat{z-index:1}
 .tracking #memory :is(.mgcur,.ghost){visibility:hidden}
 #translation{position:absolute;bottom:3%;left:7%;width:86%;text-align:center;font:italic 500 var(--sub) Georgia,'Microsoft YaHei',serif;line-height:1.25;text-wrap:balance;overflow:hidden;max-height:2.55em;text-shadow:0 2px 10px #0008}
 .hasInfo #translation{left:26%;width:62%}
 #songInfo{position:absolute;left:3%;bottom:3%;width:21%;font:600 var(--sub)/1.35 'Microsoft YaHei UI',sans-serif;text-shadow:0 2px 10px #0008}
 #songInfo>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#songInfo small{display:block;font-size:.7em;font-weight:400;opacity:.72;letter-spacing:.06em}
 .mgLight :is(#translation,#songInfo){color:#13131b;text-shadow:none}
 .still *{transition:none!important;animation:none!important}.still .on{clip-path:none!important}.still .l{translate:none!important;rotate:none!important;scale:1!important;opacity:1!important}
 .fixed .cam,#memory .cam{animation:none}
 .ws.hot:not(.ghost .ws){color:var(--accent);-webkit-text-stroke-color:var(--accent)}.acc .ws.hot{color:var(--text)}
 .singing{text-shadow:0 0 .1em color-mix(in srgb,var(--accent) 65%,transparent)}
 .noGlow .ws.hot,#memory *{text-shadow:none!important}#memory .mgl1{visibility:hidden}
 .uniformFont :is(.u,.mgi,.f-cond,.f-impact,.f-black,.f-serif,.f-mono,.mg-big,.mg-blk,.mg-mono,.mg-mono2){font-family:var(--lyricFamily)!important}
 .upper :is(#stage,#memory) .u{text-transform:uppercase}
 .noFlash #light{display:none}
 `;
 root.className='paper';shadow.append(sheet,root);
 const $=id=>shadow.getElementById(id);
 function add(id,parent=root,tag='div'){const e=document.createElement(tag);e.id=id;parent.appendChild(e);return e}
 const light=add('light',root,'canvas');light.width=light.height=256;
 add('mgpan');const rig=add('rig'),plane=add('plane',rig),memory=add('memory',plane),beat=add('beat',plane),stage=add('stage',beat);add('mgl',beat);add('mgtop');
 const sub=add('translation'),info=add('songInfo');memory.setAttribute('aria-hidden','true');
 let W=1,H=1,position=0,dead=false,raf=null,epoch=0,lastTime,stamp,paused=false,config='',dirty=true,opts=defaults;
 const S={idx:-99,cur:null,lines:[],title:String(ctx.song?.name||ctx.seed||''),artist:(Array.isArray(ctx.song?.artists)?ctx.song.artists:[]).map(a=>a.name||a).join(' / '),playing:false,react:.6,camAmt:65,flashes:true};
 add('songTitle',info).textContent=ctx.song?.name||'';add('singer',info,'small').textContent=S.artist;
 const pos=()=>position,sectionChange=sec=>{S.sec=sec};
 const AU={low:0,mid:0,vocal:0,dist:0,lastKick:-1000,ev:{kick:0,drop:0,hat:0}};
 const deferred=new Set();let playMs=0;
 function later(fn,ms){if(!dead)deferred.add({fn,due:playMs+ms})}
 function afterTurn(fn){const v=epoch;queueMicrotask(()=>{if(!dead&&v===epoch)fn()})}
 const metrics=new Map();
 function measure(text,font){const key=font+'|'+text;let m=metrics.get(key);if(m)return m;meas.className=font;meas.textContent=opts.upper&&font.startsWith('f-')?text.toUpperCase():text;m={w:Math.max(1,meas.offsetWidth),h:Math.max(1,meas.offsetHeight)};if(metrics.size>2000)metrics.clear();metrics.set(key,m);return m}
 let RNG=null;const RR=()=>RNG?RNG():Math.random();
const FONT_W={calm:{'f-serif':3,'f-mono':2,'f-cond':2,'f-black':.6,'f-impact':.3},intense:{'f-impact':3,'f-black':2.5,'f-cond':2,'f-serif':.4,'f-mono':.5}};
const rnd=(a,b)=>a+RR()*(b-a), pick=a=>{
  // mood-weighted choice when picking fonts
  const fb=S.fontBias;if(fb&&a.length>1&&typeof a[0]==='string'&&a[0].startsWith('f-')){
    const w=a.map(f=>FONT_W[fb][f]??1),t=w.reduce((x,y)=>x+y,0);let r=RR()*t;for(let i=0;i<a.length;i++){r-=w[i];if(r<=0)return a[i]}return a[a.length-1]}
  return a[Math.floor(RR()*a.length)]};
const hashStr=t=>{let h=2166136261;for(const c of t)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0};
const seeded=seed=>()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(RR()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const T=(x,y,r=0,s=1)=>`translate(${x}px,${y}px) translate(-50%,-50%) rotate(${r}deg) scale(${s})`;
const meas=document.createElement('span');
meas.style.cssText='position:absolute;visibility:hidden;white-space:nowrap;font-size:100px;line-height:.9;left:-99999px;top:0';
function chunk(ids,words,max){const rows=[];let cur=[],len=0;for(const i of ids){const l=words[i].length;if(cur.length&&len+l>max){rows.push(cur);cur=[];len=0}cur.push(i);len+=l+1}if(cur.length)rows.push(cur);return rows}

/* ---------- compositions ---------- */
// Stream path: the lyrics run as one continuous path through space — a sideways run, then it turns and drops down,
// cuts a diagonal, runs vertically, or wraps round a spinning flywheel — and the camera rides along it word by word
const PHASES=['right','down','diag','vert','wheel','wave','crescendo','rise','slam','arc'];
const PH_VERT=['down','vert','slam'];
function compStream(words){
  S.lastComp='stream';
  let P=ST.path;
  if(!P||!ST.live.length){const h=hashStr((S.title||'')+'|path'+S.idx)>>>0;P=ST.path={x:0,y:0,phase:['right','diag','right','down'][h%4],n:0,len:2+h%2,font:['f-cond','f-impact','f-black'][(h>>>3)%3],lastWheel:-99,k:0}}
  else if(P.n>=P.len){const h=hashStr(words.join(' ')+'|ph'+S.idx)>>>0;
    let opts=PHASES.filter(p=>p!==P.phase&&!(p==='wheel'&&(S.idx-P.lastWheel<10||P.phase==='vert'))&&!(p==='slam'&&(S.idx-(P.lastSlam??-99)<6||words.length>4))&&!((p==='down'||p==='vert')&&words.length>8)&&!(p==='arc'&&S.idx-(P.lastArc??-99)<5));
    // read the moment: builds climb, big moments slam, calm stretches drift
    const L=S.lines[S.idx],nx=S.lines[S.idx+1],sec=L&&L.sec&&L.sec.type,nsec=nx&&nx.sec&&nx.sec.type;
    const build=sec==='pre'||(nsec==='chorus'&&sec!=='chorus'),big=sec==='chorus'||S.fontBias==='intense',calm=sec==='verse'&&S.fontBias==='calm';
    const pref=build?['crescendo','rise']:big?['slam','diag','wave','crescendo']:calm?['wave','arc','down','right']:null;
    const pp=pref&&opts.filter(p=>pref.includes(p));
    let np=pp&&pp.length&&(h>>>8)%10<7?pp[(h>>>12)%pp.length]:opts[h%opts.length];if(S.forcePh&&S.forcePh.length)np=S.forcePh.shift();if(np==='slam'&&words.length>4)np='crescendo';
    // turn the corner from where the last line ended
    const b=H*.15,wasV=PH_VERT.includes(P.phase),isV=PH_VERT.includes(np);
    if(isV){P.y+=b*1.25;if(!wasV)P.x-=H*.3}
    else{P.y+=b*.9;if(P.phase==='wheel'||P.phase==='arc')P.y-=b*.9;if(wasV)P.x=Math.max(P.x,P.ex||P.x)+b*.4;if(np==='rise')P.y+=b*1.2}
    P.phase=np;P.n=0;P.len=np==='wheel'||np==='arc'?1:np==='slam'?1+(h>>>4)%2:1+(h>>>4)%3;
    if(np==='wheel')P.lastWheel=S.idx;if(np==='slam')P.lastSlam=S.idx;if(np==='arc')P.lastArc=S.idx}
  P.n++;P.k++;if((P.phase==='wheel'||P.phase==='arc')&&P.n===1)P.x=Math.max(P.x,P.ex||P.x)+H*.15;
  const font=P.font||'f-black',base=H*.15*S.fontScale,us=[],mm=words.map(w=>measure(w,font));
  let longest=0;words.forEach((w,i)=>{if(w.length>words[longest].length)longest=i});
  const unit=(i,fs,x,y,r,mods,fx,fy)=>({ids:[i],font,fs,x,y,r,mods,from:{x:x+fx,y:y+fy,r,s:1}});
  const ph=P.phase;let wheel=null;
  if(ph==='right'){let x=P.x;words.forEach((w,i)=>{const fs=base*(i===longest?1.45:1),ww=mm[i].w*fs/100;us.push(unit(i,fs,x+ww/2,P.y,0,i===longest?'acc':'',W*.08,0));x+=ww*(i===longest?1.12:1)+base*.32});P.x=x+base*.25}
  else if(ph==='down'){let y=P.y;words.forEach((w,i)=>{const fs=Math.min(H*.2,W*.3/mm[i].w*100),ww=mm[i].w*fs/100,hh=mm[i].h*fs/100;us.push(unit(i,fs,P.x+ww/2,y+hh*.42,0,i===longest?'acc':(i%3===2?'outline':''),0,H*.08));y+=hh*.84});P.y=y+base*.1}
  else if(ph==='diag'){let x=P.x,y=P.y;words.forEach((w,i)=>{const fs=base*(i===longest?1.3:1),ww=mm[i].w*fs/100,hh=mm[i].h*fs/100;us.push(unit(i,fs,x+ww/2,y,0,i===longest?'acc':'',W*.05,H*.05));x+=ww*(i===longest?.75:.66)+base*.18;y+=hh*.74});P.x=x;P.y=y}
  else if(ph==='vert'){let y=P.y;words.forEach((w,i)=>{const fs=base*(i===longest?1.35:1.05),ww=mm[i].w*fs/100;us.push(unit(i,fs,P.x,y+ww/2,90,i===longest?'acc':'',0,H*.1));y+=ww+base*.3});P.y=y+base*.2}
  else if(ph==='wave'){ // words ride a sine wave, tilting with the slope
    let x=P.x,a=P.wv||0;const amp=H*.11;words.forEach((w,i)=>{const fs=base*(i===longest?1.3:.95),ww=mm[i].w*fs/100,mid=a+ww/(base*2.2);
      const y=P.y+Math.sin(mid)*amp,sl=Math.atan(Math.cos(mid)*amp/(base*2.2))*180/Math.PI*.7;us.push(unit(i,fs,x+ww/2,y,sl,i===longest?'acc':'',0,H*.08));
      x+=ww*1.06+base*.42;a+=(ww*1.06+base*.42)/(base*2.2)});P.x=x+base*.2;P.wv=a}
  else if(ph==='crescendo'){ // each word bigger than the last, bottoms lined up, the last one lands huge
    let x=P.x;const n=words.length;words.forEach((w,i)=>{const fs=base*(.55+1.35*(n>1?i/(n-1):1)),ww=mm[i].w*fs/100,hh=mm[i].h*fs/100;
      us.push(unit(i,fs,x+ww/2,P.y+base*.45-hh*.45,0,i===n-1?'acc':'',W*.04,0));x+=ww+fs*.22});P.x=x+base*.3}
  else if(ph==='rise'){ // staircase climbing up to the right
    let x=P.x,y=P.y;words.forEach((w,i)=>{const fs=base*(i===longest?1.3:1),ww=mm[i].w*fs/100,hh=mm[i].h*fs/100;us.push(unit(i,fs,x+ww/2,y,0,i===longest?'acc':'',0,H*.06));
      x+=ww*(i===longest?.75:.66)+base*.18;y-=hh*.74});P.x=x;P.y=y}
  else if(ph==='slam'){ // one giant word per beat, stacked, the camera cuts hard to each
    let y=P.y;words.forEach((w,i)=>{const fs=Math.min(H*.34,W*.6/mm[i].w*100),ww=mm[i].w*fs/100,hh=mm[i].h*fs/100;
      us.push(unit(i,fs,P.x+ww/2,y+hh*.42,0,i%2?'outline':'acc',0,-H*.05));y+=hh*.86});P.y=y+base*.1}
  else if(ph==='arc'){ // a rainbow: up and over the top, words follow the curve
    let fs=base*.95,arc=words.reduce((a,w,i)=>a+mm[i].w*fs/100*(i===longest?1.12:1)+fs*.6,0),R=Math.max(H*.3,arc/(Math.PI*.92));
    if(R>H*.55){fs*=H*.55/R;arc*=H*.55/R;R=H*.55}
    const cx=P.x+R,cy=P.y+R*.35;let th=Math.PI+(Math.PI-arc/R)/2;
    words.forEach((w,i)=>{const ww=mm[i].w*fs/100*(i===longest?1.12:1),step=(ww+fs*.6)/R;th+=step/2;const t=th;th+=step/2;
      us.push(unit(i,fs,cx+R*Math.cos(t),cy+R*Math.sin(t),t*180/Math.PI+90,i===longest?'acc':'',0,H*.05))});
    P.x=cx+R+base*.5;P.y=cy}
  else{ // flywheel: words round a rim, the wheel spins each word up to the top as it's sung
    let fs=base*.95,arc=words.reduce((a,w,i)=>a+mm[i].w*fs/100+fs*.45,0),R=Math.max(H*.26,arc/(2*Math.PI*.82));
    if(R>H*.4){fs*=H*.4/R;arc*=H*.4/R;R=H*.4}
    const cx=P.x+R,cy=P.y;let th=-Math.PI/2;wheel={cx,cy,R};
    words.forEach((w,i)=>{const ww=mm[i].w*fs/100,step=(ww+fs*.45)/R;th+=step/2;const t=th;th+=step/2;
      const u=unit(i,fs,cx+R*Math.cos(t),cy+R*Math.sin(t),t*180/Math.PI+90,i===longest?'acc':'',0,0);u.theta=t*180/Math.PI;us.push(u)});
    P.x=cx+R+base*.6;P.y=cy}
  P.ex=Math.max(P.ex||-1e9,...us.map(u=>u.x+(u.r===90?u.fs*.5:measure(words[u.ids[0]],font).w*u.fs/200)));
  // keep each line's own coordinates local (near its words) so its layer never stretches back to the world origin
  let ox=1e9,oy=1e9;for(const u of us){ox=Math.min(ox,u.x);oy=Math.min(oy,u.y)}ox=Math.round(ox-W*.15);oy=Math.round(oy-H*.15);
  for(const u of us){u.x-=ox;u.y-=oy;u.from.x-=ox;u.from.y-=oy}if(wheel){wheel.cx-=ox;wheel.cy-=oy}
  S.pathLine={phase:ph,wheel,ox,oy};
  return us;
}
function compStack(words){
  const font=pick(['f-cond','f-impact','f-black']);
  const rows=chunk(words.map((_,i)=>i),words,words.length>6?14:9);
  const bw=W*rnd(.48,.64);
  const us=rows.map(r=>{const m=measure(r.map(i=>words[i]).join(' '),font);const fs=Math.min(100*bw/m.w,H*.34);return{ids:r,font,fs,w:m.w*fs/100,h:m.h*fs/100}});
  let tot=us.reduce((a,u)=>a+u.h,0);const k=Math.min(1,H*.78/tot);us.forEach(u=>{u.fs*=k;u.w*=k;u.h*=k});tot*=k;
  const align=pick(['left','center','right']),left=(W-bw*k)/2,acc=Math.floor(RR()*us.length);
  let y=(H-tot)/2;
  us.forEach((u,i)=>{
    u.y=y+u.h/2;y+=u.h;
    u.x=align==='left'?left+u.w/2:align==='right'?left+bw*k-u.w/2:W/2;
    u.r=0;u.mods=(i===acc?'acc ':'')+(i%2&&RR()<.6?'outline':'');
    const side=i%2?1:-1;u.from={x:u.x+side*W*.7,y:u.y,r:0,s:1};
  });
  return us;
}
function compHero(words){
  let hi=0;words.forEach((w,i)=>{if(w.length>words[hi].length)hi=i});
  const font=pick(['f-impact','f-cond','f-black','f-serif']);
  const m=measure(words[hi],font),fs=Math.min(100*W*.84/m.w,100*H*.5/m.h),h=m.h*fs/100,r=words.length>4?pick([0,0,-4,4]):pick([0,0,-4,4,-90]);
  const vert=r===-90, fsv=vert?Math.min(fs,100*H*.85/m.w):fs, hx=vert?W*.5:W/2;
  const us=[{ids:[hi],font,fs:fsv,x:hx,y:H/2,r,mods:pick(['','acc','outline','outline acc']),from:{x:hx,y:H/2,r:r+rnd(-20,20),s:2.8}}];
  const sm='f-mono',ids=words.map((_,i)=>i),before=ids.slice(0,hi),after=ids.slice(hi+1),hw=m.w*fs/100,off=vert?0:h/2+Math.abs(Math.sin(r*Math.PI/180))*hw/2,vh=m.h*fsv/100;
  const side=(grp,dir)=>{if(!grp.length)return;const mm=measure(grp.map(i=>words[i]).join(' '),sm);const f=Math.min(H*.045,100*W*.7/mm.w);
    const sw=mm.w*f/100,y=vert?H/2:H/2+dir*(off+f*.9), x=vert?W/2+dir*(vh/2+sw/2+W*.02):W/2;
    us.push({ids:grp,font:sm,fs:f,x,y,r:0,mods:'',from:{x,y:y+dir*70,r:0,s:1}})};
  side(before,-1);side(after,1);
  return us;
}
function compScatter(words){
  const cols=3,rows=3,cw=W*.8/cols,ch=H*.76/rows,cells=shuffle([...Array(9).keys()]);
  return words.map((w,i)=>{
    const c=cells[i%9],cx=W*.1+(c%cols+.5)*cw+rnd(-.06,.06)*cw,cy=H*.12+(Math.floor(c/cols)+.5)*ch+rnd(-.05,.05)*ch;
    const r=pick([0,0,0,-90,90,-7,7]),font=pick(['f-cond','f-serif','f-impact','f-black','f-mono']),m=measure(w,font),vert=Math.abs(r)===90;
    const fs=Math.min(100*(vert?ch*.9:cw*.88)/m.w,100*(vert?cw:ch)*.7/m.h,H*.3);
    return{ids:[i],font,fs,x:cx,y:cy,r,mods:pick(['','','outline','acc']),from:{x:cx+rnd(-120,120),y:cy+rnd(-120,120),r:r+rnd(-50,50),s:0}};
  });
}
function compDiag(words){
  const t=words.join(' '),font=pick(['f-cond','f-impact','f-black']),m=measure(t,font),r=pick([-12,-8,8,12]);
  const fs=Math.min(100*W*.95/m.w,100*H*.26/m.h),rad=r*Math.PI/180,dx=Math.cos(rad)*W,dy=Math.sin(rad)*W;
  const ox=-Math.sin(rad)*m.h*fs/100*1.02,oy=Math.cos(rad)*m.h*fs/100*1.02;
  const us=[{ids:words.map((_,i)=>i),font,fs,x:W/2,y:H/2,r,mods:pick(['','acc']),from:{x:W/2-dx,y:H/2-dy,r,s:1}}];
  for(const k of [-2,-1,1,2])us.push({deco:true,text:t,font,fs,x:W/2+k*ox,y:H/2+k*oy,r,op:.32/Math.abs(k),mods:'ghost',from:{x:W/2+k*ox+k*dx*.5,y:H/2+k*oy+k*dy*.5,r,s:1}});
  return us;
}
const SMALL=new Set('a an the to of in on at by for and or but so if is am are was be i my me you your we our it its it\'s i\'m i\'ll you\'re that this with from as up oh ooh yeah no do don\'t can just like'.split(' '));
const isSmall=w=>SMALL.has(w.toLowerCase().replace(/[^\p{L}']/gu,''));
// one clean line
function compCenter(words){
  const f=pick(['f-cond','f-black']),t=words.join(' '),m=measure(t,f),fs=Math.min(100*W*.86/m.w,100*H*.32/m.h);
  if(fs<H*.07&&words.length>3)return compStack(words);
  return[{ids:words.map((_,i)=>i),font:f,fs,x:W/2,y:H/2,r:0,mods:'',from:{x:W/2,y:H/2,r:0,s:1}}];
}
// poster flow: content words big, little words small, wrapped and centred
function compFlow(words){
  const bigF=pick(['f-cond','f-black','f-impact']),smF=pick(['f-serif','f-mono']),maxW=W*.84;
  const lay=base=>{const rows=[];let row=[],rw=0;
    words.forEach((w,i)=>{const sm=isSmall(w)&&words.length>2,f=sm?smF:bigF,fs=sm?base*.42:base,m=measure(w,f),ww=m.w*fs/100,hh=m.h*fs/100,gap=base*.16;
      if(row.length&&rw+gap+ww>maxW){rows.push({row,rw});row=[];rw=0}
      row.push({i,f,fs,ww,hh});rw+=(row.length>1?gap:0)+ww});
    if(row.length)rows.push({row,rw});return rows};
  let base=H*.4,rows;
  for(let k=0;k<30;k++){rows=lay(base);const th=rows.reduce((a,r)=>a+Math.max(...r.row.map(x=>x.hh)),0)*1.02;if(th<=H*.8&&rows.every(r=>r.rw<=maxW))break;base*=.9}
  const tot=rows.reduce((a,r)=>a+Math.max(...r.row.map(x=>x.hh))*1.02,0),us=[];let y=(H-tot)/2,longest=-1,lw=0;
  words.forEach((w,i)=>{if(!isSmall(w)&&w.length>lw){lw=w.length;longest=i}});
  for(const r of rows){const rh=Math.max(...r.row.map(x=>x.hh));let x=(W-r.rw)/2;
    for(const c of r.row){us.push({ids:[c.i],font:c.f,fs:c.fs,x:x+c.ww/2,y:y+rh-c.hh/2,r:0,mods:c.i===longest?'acc':'',from:{x:x+c.ww/2,y:y+rh-c.hh/2,r:0,s:1}});x+=c.ww+base*.16}
    y+=rh*1.02}
  return us;
}
// staircase: one word per step, stepping right and down
function compStair(words){
  const f=pick(['f-cond','f-black']),n=words.length,ms=words.map(w=>measure(w,f));
  const pad=Math.min(W,H)*.03;let fs=Math.min(100*(H*.84-pad*n)/n/ms[0].h,H*.3);
  for(let k=0;k<30;k++){const mw=Math.max(...ms.map(m=>m.w))*fs/100;if(mw<=W*.84-(n-1)*W*.03&&n*(ms[0].h*fs/100+pad)<=H*.86)break;fs*=.92}
  const rowH=ms[0].h*fs/100+pad,step=Math.max(0,(W*.84-Math.max(...ms.map(m=>m.w))*fs/100)/Math.max(1,n-1)),top=(H-rowH*n)/2;
  return words.map((w,i)=>{const ww=ms[i].w*fs/100,x=W*.08+i*step+ww/2,y=top+rowH*(i+.5);return{ids:[i],font:f,fs,x,y,r:0,mods:i%2?'outline':(i===n-1?'acc':''),from:{x,y,r:0,s:1}}});
}
// column: every word stretched to the same width
function compColumn(words){
  const f=pick(['f-cond','f-impact','f-black']),colW=W*rnd(.3,.42),cx=pick([W*.3,W/2,W*.7]);
  let us=words.map((w,i)=>{const m=measure(w,f);const fs=100*colW/m.w;return{ids:[i],font:f,fs,h:m.h*fs/100}});
  const pad=Math.min(W,H)*.025;
  let tot=us.reduce((a,u)=>a+u.h+pad,0);const k=Math.min(1,H*.86/tot);us.forEach(u=>{u.fs*=k;u.h*=k});tot=us.reduce((a,u)=>a+u.h+pad,0);
  let y=(H-tot)/2;
  return us.map((u,i)=>{const yy=y+u.h/2+pad/2;y+=u.h+pad;return{ids:u.ids,font:f,fs:u.fs,x:cx,y:yy,r:0,mods:i%3===1?'outline':(u.h===Math.max(...us.map(q=>q.h))?'acc':''),from:{x:cx,y:yy,r:0,s:1}}});
}
// split: first half top-left, second half bottom-right in a contrasting face
function compSplit(words){
  const h=Math.ceil(words.length/2),A=words.slice(0,h),B=words.slice(h),fa=pick(['f-serif','f-cond']),fb=fa==='f-serif'?pick(['f-cond','f-black']):'f-serif';
  const ma=measure(A.join(' '),fa),mb=measure(B.join(' '),fb),fsa=Math.min(100*W*.66/ma.w,H*.3),fsb=Math.min(100*W*.66/mb.w,H*.3);
  const wa=ma.w*fsa/100,wb=mb.w*fsb/100;
  return[{ids:A.map((_,i)=>i),font:fa,fs:fsa,x:W*.07+wa/2,y:H*.33,r:0,mods:'',from:{x:W*.07+wa/2,y:H*.33,r:0,s:1}},
         {ids:B.map((_,i)=>i+h),font:fb,fs:fsb,x:W*.93-wb/2,y:H*.67,r:0,mods:'acc',from:{x:W*.93-wb/2,y:H*.67,r:0,s:1}}];
}
// grid: words in reading order on a tidy grid, alternating upright / turned
function compGrid(words){
  const n=words.length,cols=n<=4?2:3,rows=Math.ceil(n/cols),cw=W*.84/cols,ch=H*.8/rows,f=pick(['f-cond','f-black']);
  return words.map((w,i)=>{const c=i%cols,r=Math.floor(i/cols),turned=(i%4===3)&&w.length>3,m=measure(w,f);
    const fs=Math.min(100*(turned?ch:cw)*.86/m.w,100*(turned?cw:ch)*.72/m.h),x=W*.08+(c+.5)*cw,y=H*.1+(r+.5)*ch;
    return{ids:[i],font:f,fs,x,y,r:turned?-90:0,mods:i%3===2?'outline':'',from:{x,y,r:turned?-90:0,s:1}}});
}
// ---- controlled chaos ----
// words alternate horizontal / vertical, laid out left to right
function compZigzag(words){
  const f=pick(['f-cond','f-black','f-impact']),dir=pick([-90,90]),ms=words.map(w=>measure(w,f)),gap=.12;
  const foot=(fs)=>{let w=0,h=0;ms.forEach((m,i)=>{const v=i%2===1;w+=(v?m.h:m.w)*fs/100+(i?gap*fs:0);h=Math.max(h,(v?m.w:m.h)*fs/100)});return{w,h}};
  let fs=H*.5;for(let k=0;k<40;k++){const F=foot(fs);if(F.w<=W*.88&&F.h<=H*.84)break;fs*=.92}
  const F=foot(fs);let x=(W-F.w)/2;
  return words.map((w,i)=>{const v=i%2===1,m=ms[i],fw=(v?m.h:m.w)*fs/100;const cx=x+fw/2;x+=fw+gap*fs;
    return{ids:[i],font:f,fs,x:cx,y:H/2,r:v?dir:0,mods:v?(i%4===1?'acc':'outline'):'',from:{x:cx,y:H/2,r:v?dir:0,s:1}}});
}
// longest word runs vertically through the middle, the rest crosses it
function compCross(words){
  let li=0;words.forEach((w,i)=>{if(w.length>words[li].length)li=i});
  const sf=pick(['f-cond','f-impact']),hf=pick(['f-serif','f-black','f-mono']),dir=pick([-90,90]);
  const sm=measure(words[li],sf),sfs=Math.min(100*H*.9/sm.w,100*W*.22/sm.h),thick=sm.h*sfs/100;
  const sx=W*pick([.38,.5,.62]);
  const L=words.slice(0,li),Rr=words.slice(li+1),side=(arr,room)=>{if(!arr.length)return 0;const m=measure(arr.join(' '),hf);return Math.min(100*room/m.w,100*H*.18/m.h)};
  const roomL=sx-thick/2-W*.06,roomR=W-(sx+thick/2)-W*.06,fl=side(L,roomL),fr=side(Rr,roomR),gap=W*.02;
  const us=[{ids:[li],font:sf,fs:sfs,x:sx,y:H/2,r:dir,mods:'acc',from:{x:sx,y:H/2,r:dir,s:1}}];
  if(L.length){const w=measure(L.join(' '),hf).w*fl/100,x=sx-thick/2-gap-w/2;us.push({ids:L.map((_,i)=>i),font:hf,fs:fl,x,y:H/2,r:0,mods:'',from:{x,y:H/2,r:0,s:1}})}
  if(Rr.length){const w=measure(Rr.join(' '),hf).w*fr/100,x=sx+thick/2+gap+w/2;us.push({ids:Rr.map((_,i)=>i+li+1),font:hf,fs:fr,x,y:H/2,r:0,mods:'',from:{x,y:H/2,r:0,s:1}})}
  return us;
}
// one big word in the middle, the rest runs round the edges like a border
function compFrame(words){
  let li=0;words.forEach((w,i)=>{if(w.length>words[li].length)li=i});
  const rest=words.map((_,i)=>i).filter(i=>i!==li),f=pick(['f-mono','f-cond']),cf=pick(['f-black','f-serif','f-impact']);
  const mx=W*.06,my=H*.07,band=Math.min(W,H)*.1;
  const sides=[[],[],[],[]];rest.forEach((id,k)=>sides[Math.min(3,Math.floor(k*4/rest.length))].push(id));
  const geo=[{x:W/2,y:my+band/2,r:0,len:W-2*mx-2*band},{x:W-mx-band/2,y:H/2,r:90,len:H-2*my-2*band},{x:W/2,y:H-my-band/2,r:0,len:W-2*mx-2*band},{x:mx+band/2,y:H/2,r:-90,len:H-2*my-2*band}];
  const us=[];sides.forEach((ids,k)=>{if(!ids.length)return;const t=ids.map(i=>words[i]).join(' '),m=measure(t,f),g=geo[k];
    const fs=Math.min(100*g.len*.9/m.w,100*band*.8/m.h);us.push({ids,font:f,fs,x:g.x,y:g.y,r:g.r,mods:k===1?'acc':'',from:{x:g.x,y:g.y,r:g.r,s:1}})});
  const cm=measure(words[li],cf),cfs=Math.min(100*(W-2*mx-2*band)*.8/cm.w,100*(H-2*my-2*band)*.75/cm.h);
  us.push({ids:[li],font:cf,fs:cfs,x:W/2,y:H/2,r:0,mods:pick(['','outline']),from:{x:W/2,y:H/2,r:0,s:1}});
  return us;
}
// giant vertical word on one side, the rest stacked beside it
function compTower(words){
  let li=0;words.forEach((w,i)=>{if(w.length>words[li].length)li=i});
  const f=pick(['f-cond','f-impact']),left=pick([true,false]),m=measure(words[li],f),fs=Math.min(100*H*.92/m.w,100*W*.24/m.h),thick=m.h*fs/100;
  const tx=left?W*.05+thick/2:W*.95-thick/2;
  const us=[{ids:[li],font:f,fs,x:tx,y:H/2,r:left?-90:90,mods:'acc',from:{x:tx,y:H/2,r:left?-90:90,s:1}}];
  const rest=words.map((_,i)=>i).filter(i=>i!==li);if(!rest.length)return us;
  const rx0=left?tx+thick/2+W*.04:W*.06,rx1=left?W*.94:tx-thick/2-W*.04,rw=rx1-rx0;
  const sub=rest.map(i=>words[i]),w0=W,h0=H;W=rw;H=h0*.86;let st;try{st=compStack(sub)}finally{W=w0;H=h0}
  for(const u of st){u.ids=u.ids.map(k=>rest[k]);u.x+=rx0;u.y+=H*.07;u.from={x:u.x,y:u.y,r:u.r||0,s:1};us.push(u)}
  return us;
}
// mixed angles, faces and sizes — seeded, so it's the same every time
function compChaos(words){
  const n=words.length,cols=n<=4?2:n<=6?3:4,rows=Math.ceil(n/cols),cw=W*.86/cols,ch=H*.82/rows,cells=shuffle([...Array(cols*rows).keys()]);
  return words.map((w,i)=>{const c=cells[i],r=pick([0,0,0,90,-90,-7,7]),f=pick(['f-cond','f-serif','f-impact','f-black','f-mono']),m=measure(w,f),vert=Math.abs(r)===90;
    const big=.55+Math.min(.45,w.length/14);
    const fs=Math.min(100*(vert?ch:cw)*.92*big/m.w,100*(vert?cw:ch)*.8*big/m.h);
    const x=W*.07+(c%cols+.5)*cw,y=H*.09+(Math.floor(c/cols)+.5)*ch;
    return{ids:[i],font:f,fs,x,y,r,mods:pick(['','','outline','acc']),from:{x,y,r,s:1}}});
}
// ---- new layouts ----
// arc: the line bends along an arch (or a smile), every word tilted to follow the curve
function compArc(words){
  const f=pick(['f-cond','f-black','f-impact']),down=RR()<.35,ms=words.map(w=>measure(w,f)),n=words.length;
  const span=Math.min(100,46+n*9)*Math.PI/180,gap=.26;
  let fs=H*.42,R,L,hh;
  for(let k=0;k<50;k++){hh=ms[0].h*fs/100;L=ms.reduce((a,m)=>a+m.w*fs/100,0)+gap*fs*(n-1);R=L/span;
    const ew=2*R*Math.sin(span/2)+hh*1.1,eh=R*(1-Math.cos(span/2))+hh*1.5;if(ew<=W*.92&&eh<=H*.8)break;fs*=.95}
  const eh=R*(1-Math.cos(span/2))+hh,top=(H-eh)/2,us=[];
  const cy=down?top+eh-hh/2-R:top+hh/2+R;let acc=-span/2,big=0;
  ms.forEach((m,i)=>{if(m.w>ms[big].w)big=i});
  ms.forEach((m,i)=>{const ww=m.w*fs/100,a=acc+(ww/2)/R;acc+=(ww+gap*fs)/R;
    const x=W/2+R*Math.sin(a),y=down?cy+R*Math.cos(a):cy-R*Math.cos(a),r=(down?-a:a)*180/Math.PI;
    us.push({ids:[i],font:f,fs,x,y,r,mods:i===big?'acc':(i%3===1?'outline':''),from:{x:W/2,y:down?cy:cy,r:0,s:.2}})});
  return us;
}
// pyramid: a tip of one word widening into a base, each row a little bigger
function compPyramid(words){
  const f=pick(['f-cond','f-black','f-impact']),n=words.length,sizes=[];let left=n,k=1;
  while(left>0){sizes.push(Math.min(k,left));left-=k;k++}
  if(sizes.length>1&&sizes[sizes.length-1]<sizes[sizes.length-2]-1){const l=sizes.pop();sizes[sizes.length-1]+=l}
  const inv=RR()<.3;if(inv)sizes.reverse();   // upside-down: wide rows first, but words stay in reading order
  const rows=[];let i=0;for(const z of sizes){rows.push(words.slice(i,i+z).map((_,j)=>i+j));i+=z}
  const R=rows.length,us=rows.map((r,j)=>{const t=r.map(q=>words[q]).join(' '),m=measure(t,f),frac=R>1?(inv?1-j/(R-1):j/(R-1)):1,tw=W*(.34+.58*frac);
    const fs=Math.min(100*tw/m.w,100*H*.3/m.h);return{ids:r,font:f,fs,w:m.w*fs/100,h:m.h*fs/100}});
  let tot=us.reduce((a,u)=>a+u.h,0)*1.04;const sc=Math.min(1,H*.84/tot);us.forEach(u=>{u.fs*=sc;u.w*=sc;u.h*=sc});tot*=sc;
  let y=(H-tot)/2;const tip=inv?R-1:0;
  return us.map((u,j)=>{const yy=y+u.h/2;y+=u.h*1.04;return{ids:u.ids,font:u.font,fs:u.fs,x:W/2,y:yy,r:0,mods:j===tip?'acc':(j%2?'outline':''),from:{x:W/2,y:inv?-H*.2:H*1.2,r:0,s:1}}});
}
// big initial: the first letter as a giant drop-cap, the line set in a block beside it
function compInitial(words){
  const cf=pick(['f-serif','f-black','f-impact']),ch=(words[0].match(/\p{L}|\p{N}/u)||[words[0][0]])[0],cm=measure(ch,cf);
  const cfs=Math.min(100*H*.86/cm.h,100*W*.34/cm.w),cw=cm.w*cfs/100,left=RR()<.65;
  const cx=left?W*.05+cw/2:W*.95-cw/2;
  const us=[{deco:true,text:ch,font:cf,fs:cfs,x:cx,y:H/2,r:0,op:.9,mods:'acc',from:{x:cx,y:H/2,r:0,s:1.4}}];
  const rx0=left?cx+cw/2+W*.04:W*.05,rx1=left?W*.95:cx-cw/2-W*.04,rw=rx1-rx0,w0=W,h0=H;
  let st;W=rw;H=h0*.8;try{st=words.length<=3?compStair(words):compStack(words)}finally{W=w0;H=h0}
  for(const u of st){u.x+=rx0;u.y+=H*.1;u.from={x:u.x,y:u.y,r:u.r||0,s:1};u.mods=(u.mods||'').replace('acc','').trim();us.push(u)}
  return us;
}
// caps: one word per row like a magazine cover, rows alternate face, width and side
function compCaps(words){
  const fa=pick(['f-black','f-impact','f-cond']),fb=pick(['f-serif','f-mono']),n=words.length,pad=H*.012;
  let us=words.map((w,i)=>{const sm=isSmall(w)&&n>2,f=sm?fb:(i%2?fb:fa),m=measure(w,f),tw=sm?W*.22:(i%2?W*.5:W*.78);
    const fs=Math.min(100*tw/m.w,100*H*.34/m.h);return{ids:[i],font:f,fs,w:m.w*fs/100,h:m.h*fs/100,sm}});
  let tot=us.reduce((a,u)=>a+u.h+pad,0);const k=Math.min(1,H*.78/tot);us.forEach(u=>{u.fs*=k;u.w*=k;u.h*=k});tot=us.reduce((a,u)=>a+u.h+pad,0);
  let y=(H-tot)/2-H*.03,big=0;us.forEach((u,i)=>{if(u.fs*u.w>us[big].fs*us[big].w)big=i});
  return us.map((u,i)=>{const yy=y+u.h/2;y+=u.h+pad;const side=u.sm?.5:(i%2?.72:.32),x=Math.min(W*.95-u.w/2,Math.max(W*.05+u.w/2,W*side));
    return{ids:u.ids,font:u.font,fs:u.fs,x,y:yy,r:0,mods:i===big?'acc':(u.font===fb&&!u.sm?'':i%3===2?'outline':''),from:{x:i%2?W*1.3:-W*.3,y:yy,r:0,s:1}}});
}
// climb: words step up diagonally from one corner to the other, growing as they go
function compClimb(words){
  const f=pick(['f-cond','f-black','f-impact']),n=words.length,ms=words.map(w=>measure(w,f)),up=false,mir=RR()<.4,grow=i=>.55+.45*i/Math.max(1,n-1);
  let fs=H*.3;for(let k=0;k<40;k++){const mw=Math.max(...ms.map((m,i)=>m.w*fs*grow(i)/100)),th=ms.reduce((a,m,i)=>a+m.h*fs*grow(i)/100,0)*1.02;if(mw<=W*.62&&th<=H*.78)break;fs*=.93}
  const hs=ms.map((m,i)=>m.h*fs*grow(i)/100*1.02),ws=ms.map((m,i)=>m.w*fs*grow(i)/100),tot=hs.reduce((a,b)=>a+b,0);
  let y=up?(H+tot)/2:(H-tot)/2-H*.03;
  return words.map((w,i)=>{const t0=n>1?i/(n-1):.5,t=mir?1-t0:t0,x0=W*.06+ws[i]/2,x1=W*.94-ws[i]/2,x=x0+(x1-x0)*t,yy=up?y-hs[i]/2:y+hs[i]/2;y+=up?-hs[i]:hs[i];
    return{ids:[i],font:f,fs:fs*grow(i),x,y:yy,r:0,mods:i===n-1?'acc':(i%2?'outline':''),from:{x:x-W*.15,y:yy+(up?H*.2:-H*.2),r:0,s:1}}});
}
// wave: one row of words riding a gentle wave, tilted with the slope
function compWave(words){
  const f=pick(['f-cond','f-black','f-impact','f-serif']),n=words.length,ms=words.map(w=>measure(w,f)),gap=.42,ph=rnd(0,Math.PI);
  let fs=H*.3;for(let k=0;k<40;k++){const tw=ms.reduce((a,m)=>a+m.w*fs/100,0)+gap*fs*(n-1);if(tw<=W*.9&&ms[0].h*fs/100<=H*.3)break;fs*=.94}
  const tw=ms.reduce((a,m)=>a+m.w*fs/100,0)+gap*fs*(n-1),A=Math.min(H*.2,(H*.86-ms[0].h*fs/100)/2);let x=(W-tw)/2,big=0;
  ms.forEach((m,i)=>{if(m.w>ms[big].w)big=i});
  return words.map((w,i)=>{const ww=ms[i].w*fs/100,cx=x+ww/2;x+=ww+gap*fs;const t=(cx/W)*Math.PI*1.6+ph,y=H/2+A*Math.sin(t),r=Math.cos(t)*5;
    return{ids:[i],font:f,fs,x:cx,y,r,mods:i===big?'acc':(i%3===2?'outline':''),from:{x:cx,y:y+(i%2?H*.3:-H*.3),r:0,s:1}}});
}
// sandwich: first and last word huge top and bottom, the rest small in between
function compSandwich(words){
  const n=words.length,bf=pick(['f-black','f-impact','f-cond']),sf=pick(['f-mono','f-serif']);
  const big=(i,yf,fromY)=>{const m=measure(words[i],bf),fs=Math.min(100*W*.84/m.w,100*H*.34/m.h);return{ids:[i],font:bf,fs,x:W/2,y:H*yf,r:0,h:m.h*fs/100,mods:'',from:{x:W/2,y:fromY,r:0,s:1}}};
  const top=big(0,.25,-H*.3),bot=big(n-1,.75,H*1.3);bot.mods='acc';
  const mid=words.map((_,i)=>i).slice(1,-1),room=H*.5-(top.h+bot.h)/2,us=[top,bot];
  if(mid.length){const rows=chunk(mid,words,18),rh=Math.max(H*.03,room*.8/rows.length);
    rows.forEach((r,j)=>{const m=measure(r.map(i=>words[i]).join(' '),sf),fs=Math.min(100*W*.7/m.w,100*rh*.9/m.h),y=H/2+(j-(rows.length-1)/2)*rh;
      us.push({ids:r,font:sf,fs,x:W/2,y,r:0,mods:'',from:{x:W/2,y,r:0,s:0}})})}
  // keep the big words clear of the middle if it got crowded
  top.y=Math.min(top.y,H/2-room/2-top.h/2+top.h*.02);bot.y=Math.max(bot.y,H/2+room/2+bot.h/2-bot.h*.02);
  return us.map(u=>{delete u.h;return u});
}
// billboard: the key word printed huge and faint behind, the full line crisp on top
function compBillboard(words){
  let k=0;words.forEach((w,i)=>{if(!isSmall(w)&&w.length>words[k].length||isSmall(words[k]))k=i});
  const df=pick(['f-black','f-impact']),dm=measure(words[k],df),dfs=Math.min(100*W*.96/dm.w,100*H*.7/dm.h);
  const us=[{deco:true,text:words[k],font:df,fs:dfs,x:W/2,y:H/2,r:0,op:.16,mods:'outline',from:{x:W/2,y:H/2,r:0,s:1.15}}];
  const w0=W,h0=H;let st;W=w0*.86;H=h0*.62;try{st=words.length<=3?compCenter(words):compStack(words)}finally{W=w0;H=h0}
  for(const u of st){u.x+=W*.07;u.y+=H*.19;u.from={x:u.x,y:u.y,r:0,s:1};us.push(u)}
  return us;
}
const upr=d=>{d=((d+180)%360+360)%360-180;return Math.abs(d)>90?d+(d>0?-180:180):d};
// ===== 15 prototype layouts =====
// spiral: the line winds inward, each word following the curve
function compSpiral(words){
  const f=pick(['f-cond','f-black','f-impact']),ms=words.map(w=>measure(w,f)),n=words.length,cx=W/2,cy=H/2,R0=Math.min(W,H)*.36,gap=.4,sx=Math.min(1.3,W*.4/(Math.min(W,H)*.36));
  let fs=H*.16,ok=false;
  for(let k=0;k<50&&!ok;k++){let th=-Math.PI*.95,R=R0;ok=true;
    for(const m of ms){const ww=m.w*fs/100+gap*fs;th+=ww/R;R=R0*(1-.42*(th+Math.PI*.95)/(Math.PI*2));if(R<R0*.4)ok=false}
    if(!ok)fs*=.93}
  let th=-Math.PI*.95,R=R0;const us=[];
  ms.forEach((m,i)=>{const ww=m.w*fs/100;const a=th+(ww/2)/R;th+=(ww+gap*fs)/R;R=R0*(1-.42*(th+Math.PI*.95)/(Math.PI*2));
    const rr=R0*(1-.42*(a+Math.PI*.95)/(Math.PI*2)),x=cx+rr*Math.cos(a)*sx,y=cy+rr*Math.sin(a);
    us.push({ids:[i],font:f,fs,x,y,r:upr(a*180/Math.PI+90),mods:i===n-1?'acc':(i%3===1?'outline':''),from:{x:cx,y:cy,r:0,s:.1}})});
  return us;
}
// corner: the line runs along the top edge and turns down the right side
function compCorner(words){
  const f=pick(['f-cond','f-black','f-impact']),n=words.length,h=Math.ceil(n/2),A=words.map((_,i)=>i).slice(0,h),B=words.map((_,i)=>i).slice(h);
  const ma=measure(A.map(i=>words[i]).join(' '),f),fa=Math.min(100*W*.72/ma.w,100*H*.24/ma.h),ha=ma.h*fa/100,wa=ma.w*fa/100;
  const us=[{ids:A,font:f,fs:fa,x:W*.05+wa/2,y:H*.07+ha/2,r:0,mods:'',from:{x:-W*.3,y:H*.07+ha/2,r:0,s:1}}];
  if(B.length){const mb=measure(B.map(i=>words[i]).join(' '),f),fb=Math.min(100*(H*.88-ha)/mb.w,100*W*.2/mb.h),hb=mb.h*fb/100,wb=mb.w*fb/100;
    us.push({ids:B,font:f,fs:fb,x:W*.95-hb/2,y:H*.07+ha+H*.03+wb/2,r:90,mods:'acc',from:{x:W*.95-hb/2,y:H*1.3,r:90,s:1}})}
  return us;
}
// echo: the line three times, small and faint growing to big and solid
function compEcho(words){
  const f=pick(['f-cond','f-black','f-impact']),t=words.join(' '),m=measure(t,f),fs=Math.min(100*W*.86/m.w,100*H*.22/m.h),h=m.h*fs/100;
  const us=[],y3=H*.5+h*.9;[[.5,.22,2.3],[.72,.45,1.25]].forEach(([k,op,d])=>{us.push({deco:true,text:t,font:f,fs:fs*k,x:W/2,y:y3-h*d,r:0,op,mods:'',from:{x:W/2,y:y3,r:0,s:k}})});
  us.push({ids:words.map((_,i)=>i),font:f,fs,x:W/2,y:y3,r:0,mods:'acc',from:{x:W/2,y:H*.5,r:0,s:.5}});
  return us;
}
// mirror: the line, with a faint upside-down reflection under it
function compMirror(words){
  const f=pick(['f-cond','f-black','f-serif','f-impact']),t=words.join(' '),m=measure(t,f),fs=Math.min(100*W*.86/m.w,100*H*.3/m.h),h=m.h*fs/100,y=H*.42;
  return[{ids:words.map((_,i)=>i),font:f,fs,x:W/2,y,r:0,mods:'',from:{x:W/2,y:y-H*.2,r:0,s:1}},
         {deco:true,text:t,font:f,fs,x:W/2,y:y+h*1.02,r:0,op:.28,mods:'mirror',from:{x:W/2,y:y+h*1.02+H*.2,r:0,s:1}}];
}
// quote: oversized quotation marks framing the line in a serif face
function compQuote(words){
  const f='f-serif',rows=chunk(words.map((_,i)=>i),words,words.length>6?16:12);
  const qm=measure('“',f),qfs=Math.min(H*.55,100*H*.5/qm.h),qw=qm.w*qfs/100;
  const tw=W*.9-2*qw,us=[];let tot=0;const rs=rows.map(r=>{const m=measure(r.map(i=>words[i]).join(' '),f),fs=Math.min(100*tw/m.w,100*H*.22/m.h);tot+=m.h*fs/100;return{r,fs,h:m.h*fs/100}});
  const k=Math.min(1,H*.66/tot);let y=(H-tot*k)/2;
  rs.forEach((o,j)=>{const hh=o.h*k;us.push({ids:o.r,font:f,fs:o.fs*k,x:W/2,y:y+hh/2,r:0,mods:j===rs.length-1?'acc':'',from:{x:W/2,y:y+hh/2+H*.05,r:0,s:1}});y+=hh});
  us.push({deco:true,text:'“',font:f,fs:qfs,x:W*.05+qw/2,y:H*.3,r:0,op:.5,mods:'acc',from:{x:W*.05+qw/2,y:H*.3,r:0,s:1.3}});
  us.push({deco:true,text:'”',font:f,fs:qfs,x:W*.95-qw/2,y:H*.72,r:0,op:.5,mods:'acc',from:{x:W*.95-qw/2,y:H*.72,r:0,s:1.3}});
  return us;
}
// typewriter: small mono text set left like a page, with a block cursor at the end
function compTypewriter(words){
  const f='f-mono',rows=chunk(words.map((_,i)=>i),words,14);let fs=H*.14;
  for(let k=0;k<40;k++){const mw=Math.max(...rows.map(r=>measure(r.map(i=>words[i]).join(' '),f).w))*fs/100;if(mw<=W*.78&&rows.length*fs*1.25<=H*.7)break;fs*=.93}
  const lh=fs*1.25,top=(H-rows.length*lh)/2,x0=W*.12,us=[];let lastEnd=0,lastY=0;
  rows.forEach((r,j)=>{const t=r.map(i=>words[i]).join(' '),w=measure(t,f).w*fs/100,y=top+lh*(j+.5);us.push({ids:r,font:f,fs,x:x0+w/2,y,r:0,mods:j===rows.length-1?'acc':'',from:{x:x0+w/2,y,r:0,s:1}});lastEnd=x0+w;lastY=y});
  us.push({deco:true,text:'▌',font:f,fs,x:lastEnd+fs*.45,y:lastY,r:0,op:.8,mods:'acc',from:{x:lastEnd+fs*.45,y:lastY,r:0,s:1}});
  return us;
}
// headline: a small kicker above, a giant headline, a small line beneath
function compHeadline(words){
  let k=0;words.forEach((w,i)=>{if(!isSmall(w)&&w.length>words[k].length||isSmall(words[k]))k=i});
  const before=words.map((_,i)=>i).slice(0,k),after=words.map((_,i)=>i).slice(k+1),hf=pick(['f-black','f-impact','f-cond']);
  const hm=measure(words[k],hf),hfs=Math.min(100*W*.86/hm.w,100*H*.42/hm.h),hh=hm.h*hfs/100,us=[{ids:[k],font:hf,fs:hfs,x:W/2,y:H/2,r:0,mods:'acc',from:{x:W/2,y:H/2,r:0,s:1.3}}];
  const side=(ids,dir,f)=>{if(!ids.length)return;const m=measure(ids.map(i=>words[i]).join(' '),f),fs=Math.min(100*W*.7/m.w,H*.07),y=H/2+dir*(hh/2+fs*.95);us.push({ids,font:f,fs,x:W/2,y,r:0,mods:'',from:{x:W/2,y:y+dir*H*.1,r:0,s:1}})};
  side(before,-1,'f-mono');side(after,1,'f-serif');return us;
}
// pillars: the line split into two tall vertical columns side by side
function compPillars(words){
  const f=pick(['f-cond','f-black','f-impact']),n=words.length,h=Math.ceil(n/2),G=[words.map((_,i)=>i).slice(0,h),words.map((_,i)=>i).slice(h)].filter(g=>g.length);
  const us=[];G.forEach((g,j)=>{const m=measure(g.map(i=>words[i]).join(' '),f),fs=Math.min(100*H*.84/m.w,100*W*.2/m.h),x=G.length>1?W*(j?.62:.38):W/2;
    us.push({ids:g,font:f,fs,x,y:H/2,r:-90,mods:j?'acc':'outline',from:{x,y:j?-H*.4:H*1.4,r:-90,s:1}})});
  return us;
}
// banners: each word hangs vertically from the top like a row of flags
function compBanners(words){
  const f=pick(['f-cond','f-impact','f-black']),n=words.length,ms=words.map(w=>measure(w,f)),cw=W*.86/n;
  let fs=Math.min(...ms.map(m=>Math.min(100*H*.78/m.w,100*cw*.85/m.h)));
  return words.map((w,i)=>{const len=ms[i].w*fs/100,x=W*.07+cw*(i+.5),y=H*.08+len/2;return{ids:[i],font:f,fs,x,y,r:90,mods:i%2?'outline':(len===Math.max(...ms.map(m=>m.w*fs/100))?'acc':''),from:{x,y:-len,r:90,s:1}}});
}
// fan: words radiate from a point at the bottom like rays
function compFan(words){
  const f=pick(['f-cond','f-black','f-impact']),n=words.length,ms=words.map(w=>measure(w,f)),ox=W/2,oy=H*.96,spread=Math.min(150,30+n*20)*Math.PI/180;
  let fs=H*.2;const maxW=Math.max(...ms.map(m=>m.w));for(let k=0;k<40;k++){if(maxW*fs/100+H*.12+ms[0].h*fs/100<=Math.min(H*.84,W*.42))break;fs*=.93}
  const inner=H*.12;
  return words.map((w,i)=>{const a=-Math.PI/2-spread/2+spread*(n>1?i/(n-1):.5),len=ms[i].w*fs/100,d=inner+len/2,x=ox+d*Math.cos(a),y=oy+d*Math.sin(a);
    return{ids:[i],font:f,fs,x,y,r:upr(a*180/Math.PI),mods:i===n-1?'acc':(i%2?'outline':''),from:{x:ox,y:oy,r:upr(a*180/Math.PI),s:.2}}});
}
// ransom: every word in a different face, size and slight tilt, packed into rows
function compRansom(words){
  const faces=['f-cond','f-serif','f-impact','f-black','f-mono'],maxW=W*.86,cfg=words.map((w,i)=>({f:faces[(i*3+hashStr(w))%faces.length],k:.6+((hashStr(w)>>>3)%50)/100,r:((hashStr(w)>>>5)%9)-4}));
  const lay=base=>{const rows=[];let row=[],rw=0;words.forEach((w,i)=>{const c=cfg[i],m=measure(w,c.f),fs=base*c.k,ww=m.w*fs/100,hh=m.h*fs/100,gap=base*.18;if(row.length&&rw+gap+ww>maxW){rows.push({row,rw});row=[];rw=0}row.push({i,c,fs,ww,hh});rw+=(row.length>1?gap:0)+ww});if(row.length)rows.push({row,rw});return rows};
  let base=H*.3,rows;for(let k=0;k<40;k++){rows=lay(base);const th=rows.reduce((a,r)=>a+Math.max(...r.row.map(x=>x.hh))*1.1,0);if(th<=H*.78&&rows.every(r=>r.rw<=maxW))break;base*=.92}
  const tot=rows.reduce((a,r)=>a+Math.max(...r.row.map(x=>x.hh))*1.1,0),us=[];let y=(H-tot)/2;
  for(const r of rows){const rh=Math.max(...r.row.map(x=>x.hh))*1.1;let x=(W-r.rw)/2;for(const c of r.row){us.push({ids:[c.i],font:c.c.f,fs:c.fs,x:x+c.ww/2,y:y+rh/2,r:c.c.r,mods:c.i%4===1?'acc':(c.i%4===3?'outline':''),from:{x:x+c.ww/2,y:y+rh/2,r:c.c.r*4,s:0}});x+=c.ww+base*.18}y+=rh}
  return us;
}
// tilt: a stacked block where each row leans the opposite way
function compTilt(words){
  const st=compStack(words);st.forEach((u,i)=>{u.r=i%2?3.5:-3.5;u.fs*=.92;u.from={x:u.x+(i%2?W*.6:-W*.6),y:u.y,r:u.r*3,s:1}});return st;
}
// bookends: first and last word stand vertical at the edges, the rest in the middle
function compBookends(words){
  const n=words.length,f=pick(['f-cond','f-impact']);
  RR(); // 保持 1.4.3 字体抽选后的随机序列
  const side=(i,left)=>{const m=measure(words[i],f),fs=Math.min(100*H*.86/m.w,100*W*.16/m.h),th=m.h*fs/100,x=left?W*.04+th/2:W*.96-th/2;return{u:{ids:[i],font:f,fs,x,y:H/2,r:left?-90:90,mods:left?'':'acc',from:{x:left?-W*.2:W*1.2,y:H/2,r:left?-90:90,s:1}},th}};
  const a=side(0,true),b=side(n-1,false),mid=words.map((_,i)=>i).slice(1,-1),us=[a.u,b.u];
  if(mid.length){const x0=W*.04+a.th+W*.04,x1=W*.96-b.th-W*.04,w0=W,h0=H;let st;W=x1-x0;H=h0*.8;try{st=compStack(mid.map(i=>words[i]))}finally{W=w0;H=h0}
    for(const u of st){u.ids=u.ids.map(k=>mid[k]);u.x+=x0;u.y+=H*.1;u.from={x:u.x,y:u.y,r:0,s:1};u.mods=(u.mods||'').replace('acc','').trim();us.push(u)}}
  return us;
}
// diamond: rows grow then shrink, like a diamond
function compDiamond(words){
  const f=pick(['f-cond','f-black','f-impact']),n=words.length,sizes=[];let l=n,k=1,up=true;
  while(l>0){sizes.push(Math.min(k,l));l-=k;if(up&&k>=Math.ceil(Math.sqrt(n)))up=false;k+=up?1:-1;if(k<1)k=1}
  const rows=[];let i=0;for(const z of sizes){rows.push(words.slice(i,i+z).map((_,j)=>i+j));i+=z}
  const R=rows.length,mid=(R-1)/2,us=rows.map((r,j)=>{const m=measure(r.map(q=>words[q]).join(' '),f),frac=R>1?1-Math.abs(j-mid)/Math.max(1,mid):1,tw=W*(.3+.55*frac);const fs=Math.min(100*tw/m.w,100*H*.24/m.h);return{ids:r,fs,h:m.h*fs/100}});
  let tot=us.reduce((a,u)=>a+u.h,0)*1.04;const sc=Math.min(1,H*.82/tot);tot*=sc;let y=(H-tot)/2;
  return us.map((u,j)=>{const hh=u.h*sc,yy=y+hh/2;y+=hh*1.04;return{ids:u.ids,font:f,fs:u.fs*sc,x:W/2,y:yy,r:0,mods:Math.abs(j-mid)<.6?'acc':(j%2?'outline':''),from:{x:W/2,y:H/2,r:0,s:.2}}});
}
// ring: the first word large in the centre, the rest orbiting it on an ellipse
function compRing(words){
  const cf=pick(['f-black','f-impact','f-serif']),rf=pick(['f-cond','f-mono']),cm=measure(words[0],cf);
  const cfs=Math.min(100*W*.4/cm.w,100*H*.3/cm.h),us=[{ids:[0],font:cf,fs:cfs,x:W/2,y:H/2,r:0,mods:'acc',from:{x:W/2,y:H/2,r:0,s:.3}}];
  const rest=words.map((_,i)=>i).slice(1),rx=W*.38,ry=H*.36;
  rest.forEach((id,j)=>{const a=-Math.PI/2+j*2*Math.PI/rest.length,m=measure(words[id],rf),fs=Math.min(100*W*.2/m.w,H*.1),x=W/2+rx*Math.cos(a),y=H/2+ry*Math.sin(a);
    us.push({ids:[id],font:rf,fs,x,y,r:0,mods:j%2?'outline':'',from:{x:W/2,y:H/2,r:0,s:0}})});
  return us;
}

const COMPS={zigzag:compZigzag,cross:compCross,frame:compFrame,tower:compTower,chaos:compChaos,stack:compStack,hero:compHero,scatter:compScatter,diag:compDiag,center:compCenter,flow:compFlow,stair:compStair,column:compColumn,split:compSplit,grid:compGrid,arc:compArc,pyramid:compPyramid,initial:compInitial,caps:compCaps,climb:compClimb,wave:compWave,sandwich:compSandwich,billboard:compBillboard,spiral:compSpiral,corner:compCorner,echo:compEcho,mirror:compMirror,quote:compQuote,typewriter:compTypewriter,headline:compHeadline,pillars:compPillars,banners:compBanners,fan:compFan,ransom:compRansom,tilt:compTilt,bookends:compBookends,diamond:compDiamond,ring:compRing};
S.layout='auto';S.chaos=.35;S.carry=true;
// controlled choice: decided by the line itself and where it sits in the verse
// motion-graphics layouts (drawn by the shot engine, picked here exactly like every other layout)
const MGLAY={barreveal:'bars',slamin:'slam',giant:'hero',boxed:'frame',steps:'steps',editorial:'headline',splitscreen:'split',band:'band',typeon:'type',
  marquee:'marquee',crescendo:'crescendo',sides:'columns',highlighter:'highlight',chapter:'counter',rapid:'rapid'};
// Auto keeps the two kinds woven together: never two motion-graphics lines in a row, never three kinetic ones in a row
// (when something of the other kind fits). Based on what lines i-1 and i-2 showed, so a line looks the same every time.
function layoutFor(words,ctx){
  if(S.layout!=='auto'||ctx.adlibOnly||ctx.i==null)return layoutPick(words,ctx);
  if(S.kindSong!==S.title){S.kindSong=S.title;S.kindAt={}}
  const a=S.kindAt[ctx.i-1],b=S.kindAt[ctx.i-2];
  S.wantKind=a==='m'?'k':(a==='k'&&b==='k'?'m':null);
  let L;try{L=layoutPick(words,ctx)}finally{S.wantKind=null}
  return L}
function layoutFilter(words){
  const n=words.length;
  const rtl=RTL.test(words.join(' ')),cjk=CJK.test(words.join(' '));
  const fitsAny=L=>({stair:n<=7,column:n<=7,grid:n<=9,zigzag:n>=2&&n<=6,cross:n>=3&&n<=10,frame:n>=4&&n<=10,tower:n>=3&&n<=9,chaos:n>=2&&n<=9,arc:n>=3&&n<=8,pyramid:n>=3&&n<=10,caps:n>=3&&n<=7,climb:n>=3&&n<=7,wave:n>=3&&n<=7,sandwich:n>=3&&n<=12,billboard:n>=2&&n<=9,spiral:n>=3&&n<=5,corner:n>=2&&n<=10,echo:n>=2&&n<=7,mirror:n>=2&&n<=8,quote:n>=3&&n<=14,typewriter:n>=2&&n<=16,headline:n>=2&&n<=10,pillars:n>=3&&n<=10,banners:n>=3&&n<=7,fan:n>=3&&n<=5,ransom:n>=3&&n<=10,tilt:n>=3&&n<=10,bookends:n>=3&&n<=9,diamond:n>=4&&n<=12,ring:n>=4&&n<=7,initial:n>=2&&n<=12&&/^[\p{L}\p{N}]/u.test(words[0]||'')&&!RTL.test(words.join(' ')),
    barreveal:n>=2&&n<=12,slamin:n>=2&&n<=9,giant:n<=2,boxed:n>=2&&n<=7&&!rtl,steps:n>=3&&n<=5&&!rtl,editorial:n>=3&&n<=9&&!rtl,splitscreen:n>=3&&n<=10&&!rtl,band:n>=3&&n<=9&&!rtl,
    typeon:n>=2&&n<=14&&!rtl&&!cjk,marquee:n>=4&&n<=9&&!rtl,crescendo:n>=3&&n<=6&&!rtl,sides:n>=3&&n<=6&&!rtl,highlighter:n>=3&&n<=12&&!rtl,chapter:n>=3&&n<=8&&!rtl,rapid:n>=2,
    }[L]??true)&&!(MGLAY[L]&&((S.layout==='auto'&&streamOn())));
  return fitsAny;
}
function layoutPickCore(words,ctx,fitsAny){
  const n=words.length;
  if(ctx.adlibOnly)return'center';
  const fits=L=>fitsAny(L)&&(!S.wantKind||(S.wantKind==='m')===!!MGLAY[L]);
  const kf=a=>{const f=a.filter(fits);return f.length?f:a.filter(fitsAny)};
  if(S.layout!=='auto'&&S.layout!=='classic'&&(COMPS[S.layout]||MGLAY[S.layout]))return fits(S.layout)?S.layout:MGLAY[S.layout]&&fits('barreveal')?'barreveal':'flow';
  const scn=sceneOf();
  const hash=hashStr(words.join(' ').toLowerCase()+'|'+(ctx.i||0));
  const wild=n>=3&&!(ctx.dur&&ctx.dur<1.5)&&hash%100<S.chaos*100;
  const rare=['zigzag','cross','frame','tower','chaos','scatter','spiral','fan','ransom','ring','bookends','diamond','crescendo','sides'];
  if(S.layout==='kinetic'||S.layout==='poster'){
    const source=S.layout==='poster'?Object.keys(MGLAY):Object.keys(COMPS);
    const pool=source.filter(x=>fitsAny(x)&&(!rare.includes(x)?!wild:!!wild));
    const ok=pool.length?pool:source.filter(fitsAny);
    return ok[hash%ok.length]||'hero';
  }
  if(wild){const pool=kf(rare);if(pool.length)return pool[(hash>>>8)%pool.length]}
  if(scn&&!(ctx.dur&&ctx.dur<1.5)&&n>2){
    const pool=kf(scn.layouts.filter(x=>!rare.includes(x)));
    if(pool.length){const h0=hashStr((ctx.text||words.join(' ')).toLowerCase());
      // chorus lines: fixed by their text; others: walk the pool through the section
      let j=ctx.chorus?h0+(ctx.rep||0)*3:(S.sec.i||0)+(S.sec.num||1)*2+(ctx.rep||0);let L=pool[j%pool.length];
      if(L===S.prevLay&&pool.length>1)L=pool[(j+1)%pool.length];return L}}
  if(n<=2)return ((S.wantKind==='m'||hashStr(words.join(' ').toLowerCase())%2)&&fits('giant'))?'giant':'hero';
  // fast lines (rap): words cut in on their syllables so they stay readable
  if(ctx.dur&&ctx.dur<1.5)return n>=4&&fits('rapid')&&(S.wantKind==='m'||(ctx.k||0)%2===0)?'rapid':n<=6?'center':'flow';   // fast lines alternate, never a run of one kind
  if(ctx.first)return n<=6?'hero':'diag';
  if(ctx.last)return n<=9?'stack':'flow';
  const pool=kf(n<=4?['stair','barreveal','column','grid','split','arc','boxed','initial','climb','steps','billboard','headline','crescendo','echo','mirror','sides','corner','pillars','slamin','banners','fan','chapter','ring']:n<=7?['flow','barreveal','stair','split','column','editorial','grid','arc','pyramid','caps','splitscreen','initial','climb','band','wave','sandwich','highlighter','billboard','spiral','marquee','corner','echo','slamin','mirror','quote','typeon','typewriter','headline','chapter','pillars','banners','fan','ransom','tilt','bookends','diamond','ring']:n<=12?['flow','barreveal','split','stack','highlighter','pyramid','initial','splitscreen','sandwich','quote','typewriter','ransom','tilt','diamond','corner','pillars']:['flow','stack','typewriter','quote']);
  let L=pool[(ctx.k+(ctx.rep||0))%pool.length];if(L===S.prevLay&&pool.length>1)L=pool[(ctx.k+(ctx.rep||0)+1)%pool.length];return L;
}
function composeOne(words){

  const n=words.length;
  if(S.layout==='classic'){
    let opts=n<=2?['hero','hero','diag']:n<=7?['hero','scatter','stack','diag','stack']:n<=12?['stack','diag','hero']:['stack'];
    const f=opts.filter(o=>o!==S.lastComp);if(f.length)opts=f;
    S.lastComp=pick(opts);return COMPS[S.lastComp](words);}
  const ctx=S.lineCtx||{};let lc=S.preLay||layoutFor(words,ctx);S.preLay=null;
  if(MGLAY[lc])lc=lc==='giant'||words.length<=2?'hero':'flow';   // the title card, adlibs etc. stay kinetic
  S.lastComp=lc;S.prevLay=lc;
  RNG=seeded(hashStr(words.join(' ').toLowerCase()+'|'+S.lastComp+'|'+((S.lineCtx&&S.lineCtx.rep)||0)));   // same line -> same design, every time
  try{const us=COMPS[S.lastComp](words);
    if(ctx.chorus){let big=null;for(const u of us)if(!u.deco&&(!big||u.fs>big.fs))big=u;if(big)big.mods=(big.mods||'').replace('outline','').trim()+' acc'}
    if(ctx.adlibOnly)for(const u of us){u.fs*=.6;u.mods='';u.font='f-serif'}
    return us}finally{RNG=null}
}

// run a composition inside one screen's box (compositions use W,H as their canvas)
function inScreen(scr,fn){const w=W,h=H;W=scr.w;H=scr.h;try{return fn()}finally{W=w;H=h}}
function compose(words){const R0=streamOn()&&S.idx>=0?S.scene:(S.region||S.scene);return[{scr:R0,units:inScreen(R0,()=>{const us=(streamOn()&&S.idx>=0?compStream(words):declutter(sizeUnits(composeOne(words)),words));
  if(RTL.test(words.join(' ')))for(const u of us){u.x=W-u.x;if(u.from)u.from.x=W-u.from.x;if(u.r)u.r=-u.r}
  S.followZ=0;
  if(camEff()==='follow'&&camOn()&&words.length>=4&&!(S.lineCtx&&S.lineCtx.dur&&S.lineCtx.dur<2)&&camPick(words)){
    let Z=1.6;for(const u of us){if(u.deco)continue;const b=boxOf(u,words);Z=Math.min(Z,.8*W/Math.max(1,b.x1-b.x0),.62*H/Math.max(1,b.y1-b.y0))}
    if(Z>=1.3){const cx=W/2,cy=H/2;for(const u of us){u.x=cx+(u.x-cx)*Z;u.y=cy+(u.y-cy)*Z;u.fs*=Z;if(u.from){u.from.x=cx+(u.from.x-cx)*Z;u.from.y=cy+(u.from.y-cy)*Z}}S.followZ=Z;
      const L=S.lastComp||'',path=['arc','spiral','wave','climb','banners','fan','zigzag','chaos','diag'],stacked=['stack','caps','pyramid','diamond','typewriter','quote','sandwich','stair','column','tilt','tower','headline','split','grid'],
        rows=new Set(us.filter(u=>!u.deco).map(u=>Math.round(u.y/(H*.08)))).size,h=hashStr(words.join(' ')+'|shot');
      S.camShot=path.includes(L)?(h%4===0?'open':'follow'):stacked.includes(L)&&rows>=2?(h%3===0?'open':'crane'):rows<=1?(h%2?'dolly':'open'):['follow','open','dolly'][h%3]}}
  if(camEff()==='stream'&&camOn()&&S.lastComp!=='stream'){let y0=1e9,y1=-1e9;for(const u of us){if(u.deco)continue;const b=boxOf(u,words);y0=Math.min(y0,b.y0);y1=Math.max(y1,b.y1)}
    const f=y1>y0?Math.max(.55,Math.min(1,.4*H/(y1-y0))):1;
    if(f<1){const cx=W/2,cy=(y0+y1)/2;for(const u of us){u.x=cx+(u.x-cx)*f;u.y=cy+(u.y-cy)*f;u.fs*=f;if(u.from){u.from.x=cx+(u.from.x-cx)*f;u.from.y=cy+(u.from.y-cy)*f}}}}
  return us})}]}
// real footprint of a unit (rotated box), then shrink anything that touches until nothing overlaps
function boxOf(u,words){
  const txt=u.deco?u.text:u.ids.map(i=>words[i]).join(' '),m=measure(txt,u.font),k=u.fs/100;
  const w=m.w*k,h=m.h*k,a=Math.abs((u.r||0)*Math.PI/180),c=Math.cos(a),sn=Math.sin(a);
  const bw=w*c+h*sn,bh=w*sn+h*c;return{x0:u.x-bw/2,x1:u.x+bw/2,y0:u.y-bh/2,y1:u.y+bh/2,w,h};
}
function declutter(units,words){
  const real=units.filter(u=>!u.deco);if(real.length<2&&!real.some(u=>boxOf(u,words).x1>W))return fit(units,words);
  const pad=Math.min(W,H)*.012;real.forEach(u=>u.fs0=u.fs0||u.fs);
  for(let it=0;it<80;it++){
    let hit=false;const B=real.map(u=>boxOf(u,words));
    for(let i=0;i<real.length;i++)for(let j=i+1;j<real.length;j++){
      const a=B[i],b=B[j];
      if(a.x0<b.x1+pad&&b.x0<a.x1+pad&&a.y0<b.y1+pad&&b.y0<a.y1+pad){
        hit=true;
        // shrink the bigger one more; also nudge them apart along the axis of least overlap
        const big=(a.w*a.h>b.w*b.h)?i:j,sm=big===i?j:i;
        if(real[big].fs>real[big].fs0*.5)real[big].fs*=.92;if(real[sm].fs>real[sm].fs0*.6)real[sm].fs*=.97;
        const ox=Math.min(a.x1,b.x1)-Math.max(a.x0,b.x0),oy=Math.min(a.y1,b.y1)-Math.max(a.y0,b.y0);
        const ui=real[i],uj=real[j];
        if(ox<oy){const d=(ui.x<uj.x?-1:1)*(ox+pad)*.3;ui.x+=d;uj.x-=d}else{const d=(ui.y<uj.y?-1:1)*(oy+pad)*.3;ui.y+=d;uj.y-=d}
      }
    }
    if(!hit)break;
  }
  return fit(units,words);
}
// keep every unit fully inside the scene
function fit(units,words){
  const m=Math.min(W,H)*.02;
  for(const u of units){if(u.deco)continue;
    for(let k=0;k<8;k++){const b=boxOf(u,words);const bw=b.x1-b.x0,bh=b.y1-b.y0;
      if(bw>W-2*m||bh>H-2*m){u.fs*=.9;continue}
      if(b.x0<m)u.x+=m-b.x0;if(b.x1>W-m)u.x-=b.x1-(W-m);if(b.y0<m)u.y+=m-b.y0;if(b.y1>H-m)u.y-=b.y1-(H-m);break}
    u.from.x+=0;}
  return units;
}
/* ---------- line rendering ---------- */
const CJK=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,RTL=/[\p{Script=Arabic}\p{Script=Hebrew}]/u;
const SEG=typeof Intl!=='undefined'&&Intl.Segmenter?new Intl.Segmenter(undefined,{granularity:'word'}):null;
// split a line into words; Chinese/Japanese have no spaces, so segment them into words/characters
function tokenize(text){
  if(!CJK.test(text))return text.split(/\s+/).filter(Boolean);
  const out=[];
  if(SEG){for(const sg of SEG.segment(text)){const t=sg.segment.trim();if(!t)continue;if(!sg.isWordLike&&out.length&&/^[\p{P}\p{S}]+$/u.test(t)){out[out.length-1]+=t;continue}out.push(t)}}
  else for(const ch of text.replace(/\s+/g,''))out.push(ch);
  // merge tiny fragments so a line isn't 30 one-character units
  const m=[];for(const t of out){if(m.length&&m[m.length-1].length<2&&CJK.test(t)&&t.length<2)m[m.length-1]+=t;else m.push(t)}
  return m;
}
function wordTimes(words,t0,t1){
  const span=Math.min((t1-t0)*.72,words.length*.42),wt=words.map(w=>w.length+2),tot=wt.reduce((a,b)=>a+b,0);
  let acc=0;return wt.map(x=>{const t=t0+span*acc/tot;acc+=x;return t});
}
function fallOut(e,stagger=55){
  let k=0,end=0;const vh=H;
  for(const el of e.querySelectorAll('.u')){if(el.style.visibility==='hidden')continue;
    const r=el.getBoundingClientRect();if(!r.height)continue;
    const f=S.exitFast||1,dist=vh-(r.top-root.getBoundingClientRect().top)+r.height*.15+60,dur=Math.round((650+520*Math.min(1.6,dist/vh))*f),delay=Math.round(k++*stagger*f);
    el.animate([{translate:'0 0',rotate:'0deg',opacity:1},{opacity:1,offset:.35},{translate:`${rnd(-r.width*.15,r.width*.15)}px ${dist}px`,rotate:`${rnd(-28,28)}deg`,opacity:0}],
      {duration:dur,delay,easing:'cubic-bezier(.5,0,.85,.4)',fill:'forwards'});
    end=Math.max(end,delay+dur)}
  return end;
}
// y (in scene coords) that is fully above the top of the whole canvas
const aboveTop=(i=0)=>-(S.scene?S.scene.y:0)-H*.45-i*H*.08;
const THEMES={
  slam:{in:(u,i)=>({x:u.x+(i%2?1:-1)*W*.7,y:u.y,r:u.r||0,s:1}),
        out:(e,sc)=>{e.style.transform=`translateX(${pick([-1,1])*sc.w*.6}px) skewX(${rnd(-20,20)}deg)`;e.style.opacity=0}},
  drop:{in:u=>({x:u.x,y:aboveTop(),r:(u.r||0)+rnd(-8,8),s:1}),
        out:e=>fallOut(e,30)},
  zoom:{in:u=>({x:u.x,y:u.y,r:u.r||0,s:3.2}),
        out:e=>{e.style.transform='scale(2.2)';e.style.opacity=0}},
  spin:{in:u=>({x:u.x,y:u.y,r:(u.r||0)+pick([-1,1])*160,s:.15}),
        out:e=>{e.style.transform=`rotate(${pick([-1,1])*30}deg) scale(.2)`;e.style.opacity=0}},
  fade:{in:u=>({x:u.x,y:u.y+H*.03,r:u.r||0,s:1.04}),
        out:e=>{e.style.transform=`translateY(${-H*.03}px)`;e.style.opacity=0}},
  wipe:{in:u=>({x:u.x,y:u.y,r:u.r||0,s:1}),
        out:(e,sc)=>{e.style.transform=`translateX(${sc.w*.15}px)`;e.style.opacity=0}},
  rise:{in:u=>({x:u.x,y:u.y+H*.06,r:u.r||0,s:1}),
        out:(e,sc)=>{e.style.transform=`translateY(${-sc.h*.3}px)`;e.style.opacity=0}},
  glitch:{in:u=>({x:u.x,y:u.y,r:u.r||0,s:1}),
        out:e=>{e.classList.add('ex-glitch')}},
  pop:{in:u=>({x:u.x,y:u.y,r:u.r||0,s:.3}),
        out:e=>{e.style.transform='scale(.6)';e.style.opacity=0}},
  collide:{in:u=>({x:u.x,y:u.y,r:u.r||0,s:1}),
        out:(e,sc)=>{const cx=sc.w/2,cy=sc.h/2;for(const el of e.querySelectorAll('.u')){if(el.style.visibility==='hidden')continue;
          const m=/translate\(([-\d.]+)px, ?([-\d.]+)px\)/.exec(el.style.transform)||[0,cx,cy],dx=m[1]-cx,dy=m[2]-cy,d=Math.hypot(dx,dy)||1;
          el.animate([{translate:'0 0',scale:1,opacity:1},{translate:`${dx/d*sc.w*.35}px ${dy/d*sc.h*.35}px`,scale:1.6,opacity:0}],
            {duration:Math.round(520*(S.exitFast||1)),easing:'cubic-bezier(.1,.7,.3,1)',fill:'forwards'})}}},
  gravity:{in:(u,i)=>({x:u.x+rnd(-W*.03,W*.03),y:aboveTop(i),r:(u.r||0)+rnd(-14,14),s:1}),
        out:e=>fallOut(e,55)},
  // 3D
  flip:{in:u=>({x:u.x,y:u.y,r:u.r||0,s:1,ex:'rotateX(-100deg)',id:'rotateX(0deg)'}),
        out:e=>{e.style.transform='perspective(1600px) rotateX(85deg)';e.style.opacity=0}},
  swing:{in:(u,i)=>({x:u.x,y:u.y,r:u.r||0,s:1,ex:`rotateY(${i%2?95:-95}deg)`,id:'rotateY(0deg)'}),
        out:e=>{e.style.transform='perspective(1600px) rotateY(-80deg)';e.style.opacity=0}},
  // shape
  stretch:{in:(u,i)=>({x:u.x+(i%2?1:-1)*W*.25,y:u.y,r:u.r||0,s:1,ex:'scale(3.2,.35)',id:'scale(1,1)'}),
        out:(e,sc)=>{e.style.transform=`translateX(${sc.w*.2}px) scale(3,.3)`;e.style.opacity=0}},
  squash:{in:u=>({x:u.x,y:u.y,r:u.r||0,s:1,ex:'scale(1.4,0)',id:'scale(1,1)'}),
        out:e=>{e.style.transform='scale(1.3,0)';e.style.opacity=0}},
  rubber:{in:u=>({x:u.x,y:u.y,r:u.r||0,s:1,ex:'scale(.2,1.9)',id:'scale(1,1)'}),
        out:e=>{e.style.transform='scale(.1,1.6)';e.style.opacity=0}},
  skew:{in:u=>({x:u.x,y:u.y+H*.25,r:u.r||0,s:1,ex:'skewX(-38deg)',id:'skewX(0deg)'}),
        out:(e,sc)=>{e.style.transform=`translateY(${-sc.h*.2}px) skewX(35deg)`;e.style.opacity=0}},
  // movement
  fly:{in:u=>{const a=RR()*Math.PI*2,d=Math.max(W,H)*.8;return{x:u.x+Math.cos(a)*d,y:u.y+Math.sin(a)*d,r:(u.r||0)+rnd(-120,120),s:.6}},
        out:(e,sc)=>{const a=Math.random()*Math.PI*2;e.style.transform=`translate(${Math.cos(a)*sc.w*.6}px,${Math.sin(a)*sc.h*.6}px) rotate(${rnd(-60,60)}deg)`;e.style.opacity=0}},
  orbit:{in:u=>{const cx=W/2,cy=H/2,dx=u.x-cx,dy=u.y-cy,a=pick([-1,1])*1.4,c=Math.cos(a),sn=Math.sin(a);return{x:cx+dx*c-dy*sn,y:cy+dx*sn+dy*c,r:(u.r||0)+a*57,s:.5}},
        out:e=>{e.style.transform=`rotate(${pick([-1,1])*45}deg) scale(.4)`;e.style.opacity=0}},
  // reveals
  split:{in:u=>({x:u.x,y:u.y,r:u.r||0,s:1}),
        out:e=>{e.style.transform='scale(1,.02)';e.style.opacity=0}},
  iris:{in:u=>({x:u.x,y:u.y,r:u.r||0,s:1.08}),
        out:e=>{e.style.transform='scale(.85)';e.style.opacity=0}},
  // letter by letter
  cascade:{letters:true,in:u=>({x:u.x,y:u.y,r:u.r||0,s:1}),
        out:(e,sc)=>{e.style.transform=`translateY(${sc.h*.25}px)`;e.style.opacity=0}},
  wave:{letters:true,in:u=>({x:u.x,y:u.y,r:u.r||0,s:1}),
        out:(e,sc)=>{e.style.transform=`translateY(${-sc.h*.2}px)`;e.style.opacity=0}},
};
const THEME_SETS={mixed:Object.keys(THEMES).filter(t=>t!=='glitch'),energetic:['collide','gravity','slam','drop','pop','spin','zoom','stretch','squash','rubber','fly','flip','skew'],smooth:['fade','wipe','rise','zoom','iris','split','swing','cascade','wave','orbit'],letters:['cascade','wave']};
S.theme='mixed';
function pickThemeCore(){
  if(S.low)return pick(['fade','rise','wipe']);
  if(THEMES[S.theme]&&S.theme!=='glitch')return S.theme;
  // a chorus line always gets the same transition, so the chorus feels like a recurring 'shot'
  if(S.lineCtx&&S.lineCtx.chorus&&S.lineCtx.text){const scn0=sceneOf();const set=(scn0&&S.theme==='mixed'?scn0.themes:(THEME_SETS[S.theme]||THEME_SETS.mixed)).filter(t=>t!=='glitch');let j=hashStr(S.lineCtx.text.toLowerCase())+(S.lineCtx.rep||0)*5,t=set[j%set.length];if(t===S.lastTheme&&set.length>1)t=set[(j+1)%set.length];return S.lastTheme=t}
  let set=THEME_SETS[S.theme]||THEME_SETS.mixed;
  if(S.theme==='mixed'&&S.moodOn){const m=S.moodNow;set=m<.35?THEME_SETS.smooth:m>.66?THEME_SETS.energetic:set}
  const scn=sceneOf();if(scn&&S.theme==='mixed')set=scn.themes;
  const o=set.filter(t=>t!==S.lastTheme);
  return S.lastTheme=pick(o.length?o:set);
}
function build(words,times,lineT,lineDur,custom){
  const g=document.createElement('div');g.className='grp';
  const parts=custom?[{scr:S.scene,units:custom}]:compose(words),U=[],spans=[],P=[];let th=pickTheme();if(THEMES[th]&&THEMES[th].letters&&RTL.test(words.join(' ')))th='fade';const TH=THEMES[th];
  // fast lines (rap verses): squeeze every animation so it finishes well inside the line
  let fast=lineDur&&lineDur<2.4?Math.max(.28,lineDur/2.4):1;
  if(S.moodOn){const b=S.mood.bpm,sp=b?(b>140?.82:b<85?1.25:1):1,e=S.moodNow<.3?1.15:S.moodNow>.7?.88:1;fast=Math.min(1.35,fast*sp*e)}
  for(const part of parts){
    const sc=part.scr,box=document.createElement('div'),exit=document.createElement('div'),cam=document.createElement('div');
    box.className='box';exit.className='exit';cam.className='cam';
    Object.assign(box.style,{left:sc.x+'px',top:sc.y+'px',width:sc.w+'px',height:sc.h+'px'});
    box.appendChild(exit);exit.appendChild(cam);g.appendChild(box);P.push({scr:sc,exit,cam});

    for(const u of part.units){
      const el=document.createElement('div');el.className='u '+u.font+' '+(u.mods||'');el.style.fontSize=u.fs+'px';
      if(u.deco){if((u.mods||'').includes('mirror')){const sp=document.createElement('span');sp.style.cssText='display:inline-block;transform:scaleY(-1);-webkit-mask-image:linear-gradient(to top,#000,transparent 85%)';sp.textContent=u.text;el.appendChild(sp)}else el.textContent=u.text}
      else{if(RTL.test(words.join(' ')))el.dir='rtl';u.ids.forEach((id,j)=>{const sp=document.createElement('span');sp.className='ws';sp.textContent=words[id];el.appendChild(sp);if(j<u.ids.length-1)el.appendChild(document.createTextNode(CJK.test(words[id])?'':' '));spans.push({el:sp,t:times[id],w:words[id],i:id,next:times[id+1]??null})})}
      const fr=inScreen(sc,()=>TH.in(u,U.length));el.classList.add('t-'+th);
      if(fast<1){el.style.transitionDuration=(.7*fast).toFixed(2)+'s';el.style.transitionDelay='0s';el.style.animationDuration=(.45*fast).toFixed(2)+'s'}
      else if(fast>1.02)el.style.transitionDuration=(.9*fast).toFixed(2)+'s';
      const pre=fr.ex?'perspective(1600px) ':'',post=fr.ex?' '+fr.ex:'',postF=fr.ex?' '+fr.id:'';
      el.style.transform=pre+T(fr.x,fr.y,fr.r,fr.s)+post;el.style.opacity=0;
      // reveal masks (wipe/rise/split/iris) would clip the glow into a hard box once finished -> drop the mask after the reveal
      if(th==='wipe'||th==='rise'||th==='split'||th==='iris')el.addEventListener('transitionend',ev=>{if(ev.propertyName==='clip-path'&&el.classList.contains('on'))el.style.clipPath='none'});
      if(TH.letters&&!u.deco){let li=0;for(const sp of el.querySelectorAll('.ws')){const txt=sp.textContent,trail=/\s$/.test(txt);sp.textContent='';
        for(const ch of txt.trimEnd()){const l=document.createElement('span');l.className='l';l.textContent=ch;l.style.setProperty('--i',li++%14);sp.appendChild(l)}
        if(trail)sp.appendChild(document.createTextNode(' '))}}
      cam.appendChild(el);
      const key=u.deco?null:u.ids.map(i=>words[i]).join(' ').toLowerCase().replace(/[^\p{L}\p{N}' ]/gu,'');
      const rec={el,t:u.deco?lineT:Math.min(...u.ids.map(i=>times[i])),final:pre+T(u.x,u.y,u.r||0,1)+postF,from:el.style.transform,op:u.op??1,on:false,key,deco:!!u.deco,theta:u.theta,geo:{x:u.x,y:u.y,r:u.r||0,fs:u.fs}};
      // a word that was on screen in the previous line travels from its old spot instead of re-entering
      const old=!opts.preview&&S.carryFrom&&key&&S.carryFrom.find(o=>o.key===key&&o.on&&!o.used);
      if(old&&S.carry&&!fr.ex){old.used=true;old.el.style.visibility='hidden';
        rec.from=T(old.geo.x,old.geo.y,old.geo.r,old.geo.fs/u.fs);el.style.transform=rec.from;el.style.opacity=1;
        el.classList.remove('t-'+th);el.classList.add('t-carry','carried');rec.t=lineT}
      if(th==='collide'&&!u.deco&&!el.classList.contains('carried'))rec.collide=true;
      U.push(rec);
    }
  }
  if(th==='collide'){
    const C=U.filter(r=>r.collide),sc=parts[0].scr,dur=Math.round(1000*Math.max(.45,fast));
    C.forEach((r,k)=>{
      const mate=C[k^1]||null,g0=r.geo,mid=mate?{x:(g0.x+mate.geo.x)/2,y:(g0.y+mate.geo.y)/2}:{x:sc.w/2,y:g0.y};
      let dir=Math.sign(g0.x-mid.x)||(k%2?1:-1);
      const st=T(mid.x+dir*sc.w*.75,mid.y+(g0.y-mid.y)*.3,g0.r,1),hit=T(mid.x+dir*sc.w*.012,mid.y,g0.r,.55)+' scale(.6,1.35)',
            over=T(g0.x,g0.y,g0.r,1.16)+' scale(1.12,.9)',fin=T(g0.x,g0.y,g0.r,1)+' scale(1,1)';
      r.kf=[{transform:st+' scale(1,1)',offset:0,easing:'cubic-bezier(.5,0,.9,.5)'},{transform:hit,offset:.42,easing:'cubic-bezier(.1,.8,.3,1)'},
            {transform:over,offset:.72,easing:'cubic-bezier(.3,0,.3,1)'},{transform:fin,offset:1}];
      r.kfDur=dur;r.final=fin;r.t=lineT;r.el.classList.add('carried');r.el.style.transform=st+' scale(1,1)';
      r.impact={x:sc.x+mid.x,y:sc.y+mid.y,at:dur*.42};
    });
  }
  stage.appendChild(g);g.offsetWidth;
  if(S.dive&&(S.dive.idx!==S.idx||performance.now()-S.dive.at>1500))S.dive=null;
  if(S.dive){const d=S.dive;S.dive=null;const K=d.sc.length-1,at=`at ${d.cx.toFixed(1)}px ${d.cy.toFixed(1)}px`;
    g.style.clipPath=`circle(${d.r0.toFixed(1)}px ${at})`;
    const a=g.animate(d.sc.map((s,k)=>({clipPath:`circle(${(d.r0*s).toFixed(1)}px ${at})`,offset:k/K})),{duration:d.dur,easing:d.ease});
    a.onfinish=()=>{g.style.clipPath=''}}
  // choreography camera: only inside detected sections (no push-in on ordinary lines)
  const scn=sceneOf(),R6=S.react||.6;
  if(!S.low&&lineDur>1.2&&scn&&S.sec&&!camOn()&&S.camMode!=='off'){
    const f0=S.sec.n>1?S.sec.i/(S.sec.n-1):0,f1=S.sec.n>1?Math.min(1,(S.sec.i+1)/(S.sec.n-1)):1;
    const push=scn.push,s0=scn.ramp?1+push*f0*1.6:1,dir=(S.sec.num%2?1:-1),pan0=(f0-.5)*2*scn.pan*dir,pan1=(f1-.5)*2*scn.pan*dir;
    const W0=(S.region||S.scene||{w:1000}).w;
    for(const q of P){q.cam.animate([{scale:s0},{scale:s0+push*R6}],{duration:lineDur*1000,easing:'linear',fill:'forwards',composite:'add'});
      if(pan0||pan1)q.cam.animate([{translate:`${(pan0*W0).toFixed(1)}px`},{translate:`${(pan1*W0).toFixed(1)}px`}],{duration:lineDur*1000,easing:'linear',fill:'forwards'})}}
  const follow=camEff()==='follow'&&S.followZ>0;
  if(camOn()&&!follow&&(S.camMode==='tiktok'||S.camMode==='subtle'))camEnter(P,U,lineDur);
  const C={g,P,U,spans,hot:null,th,fast,follow,z:S.followZ,shot:S.camShot||'follow',end:lineDur?lineT+lineDur:0,start:lineT,isTitle:lineT<-1e8};if(follow)camFollowStart(C);
  if(journey()&&S.canvasMove)canvasArrange(C);
  if(streamOn()&&S.pathLine)pathArrange(C);
  return C;
}
function entryLead(u){
  let d=0;try{if(u.kf)d=(u.kfDur||0)/1000;else{const cs=getComputedStyle(u.el);const ds=cs.transitionDuration.split(',').map(parseFloat),dl=cs.transitionDelay.split(',').map(parseFloat);
    for(let i=0;i<ds.length;i++)d=Math.max(d,(ds[i]||0)*.55+(dl[i]||0))}}catch(e){}
  return Math.max(0,Math.min(.5,d));
}
// lines other than c that are still visible: leaving, parked by the follow camera, stacked by stream, or a motion-graphics shot
function clearClashes(c,first){
  const others=[...root.querySelectorAll('#stage .grp')].filter(g=>g!==c.g&&!g.dataset.gone);
  if(c.prevEl&&c.prevEl.isConnected&&!c.prevEl.dataset.gone)others.push(c.prevEl);
  let hit=false;
  for(const g of others){if(+getComputedStyle(g).opacity<.08)continue;if(!lineOverlap(g,c,first))continue;hit=true;g.dataset.gone=1;
    try{g.animate([{opacity:getComputedStyle(g).opacity},{opacity:0}],{duration:first?140:1,fill:'forwards'})}catch(e){g.style.opacity=0}
    for(const o of CV.live)if(o.c.g===g){o.c.bg=false}CV.live=CV.live.filter(o=>o.c.g!==g);ST.live=ST.live.filter(o=>o.g!==g);
    later(()=>{try{g.remove()}catch(e){}},170)}
  return hit}
// does a line that is still visible sit where the new line's words are (or, at the hand-off, will land)?
function lineOverlap(oldEl,c,atFinal){
  const vis=e=>{for(let x=e;x&&x!==root;x=x.parentElement)if(+getComputedStyle(x).opacity<.08)return false;return true};
  const A=[];for(const e of oldEl.querySelectorAll('.ws,.mgi')){const r=e.getBoundingClientRect();if(r.width>2&&r.height>2&&vis(e))A.push(r)}
  if(!A.length)return false;const B=[];
  for(const u of c.U){if(u.deco||!u.el)continue;let r;if(atFinal){const f=u.el.style.transform;u.el.style.transform=u.final;r=u.el.getBoundingClientRect();u.el.style.transform=f}else{if(!u.on)continue;r=u.el.getBoundingClientRect()}if(r.width>2)B.push(r)}
  for(const a of A)for(const b of B){const w=Math.min(a.right,b.right)-Math.max(a.left,b.left)-6,hh=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)-6;if(w>0&&hh>0)return true}
  return false}
function retire(c){
  if(!c)return;
  if(c.mg){mgRetire(c);return}
  // a line leaving early (head start of the next one) never hides words that were not reached yet
  try{if(c.U)for(const u of c.U)if(!u.on&&!u.deco){u.on=true;u.el.style.transform=u.final;u.el.style.opacity=u.op;u.el.classList.add('on')}
    if(c.spans)for(const sp of c.spans)sp.el.classList.add('on')}catch(e){}
  if(!c.noCanvas&&c.P&&streamOn()){if(CV.live.length)canvasClear();if(streamKeep(c))return}else if(!c.noCanvas&&ST.live.length)streamClear();
  if(!c.noCanvas){if(journey()&&c.P){if(canvasKeep(c))return;if(diveMaybe(c))return}else if(CV.live.length)canvasClear()}
  if(c.bg)return;
  for(const {scr,exit} of c.P){
    if(c.fast<1)exit.style.transitionDuration=(.4*c.fast).toFixed(2)+'s';
    S.exitFast=c.fast<1?Math.max(.35,c.fast*.8):1;
    const ms=inScreen(scr,()=>(THEMES[c.th]||THEMES.slam).out(exit,scr));if(ms)c.exitMs=Math.max(c.exitMs||0,ms);
    if(c.fast<1&&ms){exit.style.transition=`opacity ${(.45*c.fast+.25).toFixed(2)}s ease ${(.1*c.fast).toFixed(2)}s`;exit.style.opacity=0}
  }
  later(()=>{c.g.style.transition='opacity .45s ease';c.g.style.opacity=0;later(()=>c.g.remove(),500)},Math.max(700,(c.exitMs||0)+60));
}
/* ---------- motion-graphics layouts: extra layouts in the normal Word layout list (Bar reveal, Stamp, Marquee...) ----------
   layoutFor() picks them like any other layout; this engine draws them in its own layer (#mgl, same area and
   section region as the kinetic text). The rest of the wallpaper sees a small stand-in object (S.cur.mg), so clock,
   song card, self-heal and sync keep working. Transforms + opacity only. */
const MG={on:true,n:0,dir:1,last:[],outgoing:null,panel:'none',panelEl:null,prevRapid:false,chorusN:0,verseN:0,inChorus:false,afterBreak:true,song:''};
const MGL=$('mgl'),MGPAN=$('mgpan'),MGTOP=$('mgtop');
const MG_LH={'mg-big':.9,'mg-blk':.98,'mg-mono':1.3,'mg-mono2':1.3};
const mgC=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),mgOX=x=>x>=1?1:1-Math.pow(2,-10*x),
  mgBack=x=>{const c=1.4,c3=c+1;return 1+c3*Math.pow(x-1,3)+c*Math.pow(x-1,2)};
const MG_STOP=new Set('a an the and or but to of in on at for with my your our his her its their i you we they he she it me us them is am are was were be been do did so if as by from up out no not oh yeah ooh ah la na hey just that this'.split(' '));
function mgDiv(cls,css,parent){const d=document.createElement('div');d.className=cls;if(css)d.style.cssText=css;if(parent)parent.appendChild(d);return d}
function mgRand(seed){let s=(seed>>>0)||1;return()=>{s=(s*16807)%2147483647;return s/2147483647}}
function mgHash(t){let h=7;for(const ch of String(t))h=(h*31+ch.codePointAt(0))>>>0;return h}
// colours for the current panel
function mgInk(panel){
  if(panel==='accent')return{text:'#0b0b0d',key:'#f4f1ea',bar:'#0b0b0d',line:'#0b0b0d',soft:'rgba(11,11,13,.55)',hl:'#f4f1ea',box:'#0b0b0d',boxText:'#f4f1ea'};
  if(panel==='paper')return{text:'#0b0b0d',key:'var(--accent)',bar:'var(--accent)',line:'#0b0b0d',soft:'rgba(11,11,13,.5)',hl:'var(--accent)',box:'#0b0b0d',boxText:'#efece6'};
  return{text:'var(--text)',key:'var(--accent)',bar:'var(--accent)',line:'var(--text)',soft:'rgba(244,241,234,.5)',hl:'var(--accent)',box:'var(--text)',boxText:'#0b0b0d'};
}
// safe area: keeps clear of the song card at the bottom-left
function mgSafe(){const w=W,h=H;let bot=h*Math.max(.3,.88-(S.tracking?0:inset()));const inf=$('info');
  try{if(S.showInfo&&inf&&inf.offsetParent){const r=inf.getBoundingClientRect(),m=MGL.getBoundingClientRect(),sx=m.width/Math.max(1,w);
    if(r.width&&r.right>m.left&&r.left<m.right&&r.bottom>m.top&&r.top<m.bottom){const top=(r.top-m.top)/sx-h*.035;if(top<bot)bot=Math.max(h*.5,top)}}}catch(e){}
  return{x:w*.07,y:h*.11,w:w*.86,h:bot-h*.11}}
// the area a line may use: the kinetic engine's section region (verses alternate sides, bridges sit smaller), inside the safe area
function mgBox(){if(S.tracking)return mgSafe();const sf=mgSafe(),R=S.region,B=S.scene;if(!R||!B||R===B)return sf;
  const x=R.x-B.x+R.w*.04,y=R.y-B.y+R.h*.06,w=R.w*.92,h=R.h*.88;
  // portrait screens are already narrow: keep the full width there, use the region only for height
  const port=W<H*1.1,x0=port?sf.x:Math.max(sf.x,x),y0=Math.max(sf.y,y),x1=port?sf.x+sf.w:Math.min(sf.x+sf.w,x+w),y1=Math.min(sf.y+sf.h,y+h);
  return x1-x0>W*.3&&y1-y0>H*.3?{x:x0,y:y0,w:x1-x0,h:y1-y0}:sf}
// split words into up to maxRows rows and find the biggest font size that fits the box
function mgFit(words,font,box,maxRows,cap){
  const ww=words.map(w=>measure(w,font).w),sp=Math.max(1,measure('n n',font).w-measure('nn',font).w),lh=MG_LH[font]||1;
  const n=words.length;let best=null;
  for(let r=1;r<=Math.min(maxRows,n);r++){
    // balanced contiguous split: greedy against a target width, then fix up the remainder
    const tot=ww.reduce((a,b)=>a+b,0)+sp*(n-1),target=tot/r;const rows=[];let cur=[],cw=0;
    for(let k=0;k<n;k++){const add=(cur.length?sp:0)+ww[k];
      if(cur.length&&cw+add/2>target&&rows.length<r-1&&n-k>=r-1-rows.length){rows.push(cur);cur=[];cw=0}
      cur.push(k);cw+=(cur.length>1?sp:0)+ww[k]}
    rows.push(cur);
    const rw=rows.map(rr=>rr.reduce((a,k,j)=>a+ww[k]+(j?sp:0),0)),mw=Math.max(...rw);
    let fs=Math.min(box.w*100/mw,box.h*100/(rows.length*lh*100));if(cap)fs=Math.min(fs,cap);
    if(!best||fs>best.fs*1.08)best={rows,rw,fs}}
  const k=best.fs/100;
  return{rows:best.rows,rowW:best.rw.map(x=>x*k),fs:best.fs,lh:lh*best.fs,ww:ww.map(x=>x*k),sp:sp*k};
}
// the "Transition style" setting also decides how motion-graphics words enter
const MG_THEME={fade:'fadeup',smooth:'fadeup',iris:'fadeup',wave:'fadeup',orbit:'fadeup',slam:'slam',fly:'slam',collide:'slam',skew:'slam',swing:'slam',
  rise:'up',cascade:'up',letters:'up',drop:'drop',gravity:'drop',zoom:'pop',pop:'pop',stretch:'pop',squash:'pop',rubber:'pop',wipe:'bar',split:'bar',flip:'flip',spin:'flip'};
function mgKind(k,o){if(o.keep||!['up','side','slam','pop','bar'].includes(k))return k;return MG_THEME[S.theme]||k}
// a word (or letter) that reveals itself through a mask; everything moves with transforms only
function mgItem(shot,text,x,y,fs,font,o){
  // the mask gets headroom above and below, so accents and descenders are never clipped
  const w=measure(text,font).w*fs/100,lk=MG_LH[font]||1,h=lk*fs,pad=fs*.16;
  const m=mgDiv('mgm','left:'+x.toFixed(1)+'px;top:'+(y-pad).toFixed(1)+'px;width:'+(w+fs*.08).toFixed(1)+'px;height:'+(h+pad*2).toFixed(1)+'px',shot.el);
  const inner=mgDiv('mgi '+font,'top:'+pad.toFixed(1)+'px;font-size:'+fs.toFixed(1)+'px;color:'+(o.color||'inherit'),m);inner.textContent=text;
  if(o.rtl)inner.dir='rtl';
  if(o.outline){inner.classList.add('mgo');inner.style.webkitTextStrokeColor=o.color}
  const it={m,inner,trackTime:o.trackTime??o.t,t:o.t,kind:mgKind(o.kind||'up',o),dir:o.dir||1,dur:o.dur||.34,lead:o.lead??.2,w,h,x,y,last:''};
  if(it.kind==='bar'){it.bar=mgDiv('mgb','background:'+(o.bar||'var(--accent)'),m)}
  if(it.kind==='flip'){m.style.perspective=(fs*6).toFixed(0)+'px';inner.style.transformOrigin='50% 100%'}
  if(o.hl){it.hl=mgDiv('mgb','background:'+o.hl+';top:'+(pad+h*.08).toFixed(1)+'px;bottom:'+(pad*.6).toFixed(1)+'px');m.insertBefore(it.hl,inner);it.hlt=o.t}   // marker highlight behind the word
  if(o.box){m.style.background=o.box;m.style.width=(w+fs*.36).toFixed(1)+'px';inner.style.left=(fs*.16).toFixed(1)+'px';m.style.overflow='hidden'}   // stamp: word in a solid box
  if(o.tilt)m.style.rotate=o.tilt.toFixed(2)+'deg';
  if(it.kind==='fill'){ // outline word that fills solid as it's sung
    inner.classList.add('mgo');inner.style.webkitTextStrokeColor=o.color;
    it.fw=mgDiv('mgfw','',m);it.fi=mgDiv('mgi '+font,'top:'+pad.toFixed(1)+'px;font-size:'+fs.toFixed(1)+'px;color:'+(o.fill||o.color),it.fw);it.fi.textContent=text;}
  shot.items.push(it);return it;
}
function mgLine(shot,x,y,w,h,o){ // a thin rule that draws itself
  const d=mgDiv('mgl1','left:'+x+'px;top:'+y+'px;width:'+w+'px;height:'+h+'px;background:'+(o.color||'currentColor')+';transform-origin:'+(o.origin||'0 0')+';transform:'+(o.axis==='y'?'scaleY(0)':'scaleX(0)'),shot.el);
  shot.deco.push({el:d,t:o.t,dur:o.dur||.5,axis:o.axis||'x',last:''});return d;
}
function mgLabel(shot,text,x,y,fs,color,t,align){
  const it=mgItem(shot,text,x,y,fs,'mg-mono',{color,t,kind:'side',dir:1,dur:.4,lead:0,keep:true});
  if(align==='right'){it.m.style.left=(x-it.w-fs*.06).toFixed(1)+'px'}
  it.decor=true;it.m.style.opacity='.75';return it;
}
const mgFmt=s=>{s=Math.max(0,Math.floor(s));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')};
// ---------- shot templates ----------
const MG_SHOTS={
  // rows of words, each one revealed by a bar that sweeps across and pulls back
  bars(sh,c){const f='mg-big',fit=mgFit(c.words,f,{x:0,y:0,w:c.box.w,h:c.box.h*.8},c.n<=4?2:c.n<=8?3:4,H*.24);
    const y0=c.box.y+(c.box.h-fit.rows.length*fit.lh)/2;let maxR=0;
    fit.rows.forEach((row,r)=>{let x=c.rtl?c.box.x+c.box.w:c.box.x;
      for(const k of (c.rtl?row:row)){const w=fit.ww[k];if(c.rtl)x-=w;
        mgItem(sh,c.words[k],x,y0+r*fit.lh,fit.fs,f,{color:k===c.key?c.ink.key:c.ink.text,t:c.times[k],kind:'bar',dir:c.rtl?-1:1,bar:c.ink.bar,rtl:c.rtl});
        if(c.rtl)x-=fit.sp;else x+=w+fit.sp}maxR=Math.max(maxR,fit.rowW[r])});
    const ly=y0+fit.rows.length*fit.lh+fit.fs*.08,lt=c.times[c.n-1]+.15;
    mgLine(sh,c.rtl?c.box.x+c.box.w-maxR:c.box.x,ly,maxR,Math.max(2,H*.004),{color:c.ink.line,t:lt,origin:c.rtl?'100% 0':'0 0'});
    if(c.label)mgLabel(sh,c.label,c.box.x,c.box.y-H*.02,Math.max(11,H*.018),c.ink.soft,c.t0-.3);},
  // words slam in from alternating sides, centred, big
  slam(sh,c){const f='mg-big',fit=mgFit(c.words,f,c.box,3,H*.3);const y0=c.box.y+(c.box.h-fit.rows.length*fit.lh)/2;
    fit.rows.forEach((row,r)=>{let x=c.box.x+(c.box.w-fit.rowW[r])/2;const d=(r%2?-1:1)*(c.rtl?-1:1)*MG.dir;
      const order=c.rtl?row.slice().reverse():row;
      for(const k of order){mgItem(sh,c.words[k],x,y0+r*fit.lh,fit.fs,f,{color:k===c.key?c.ink.key:c.ink.text,t:c.times[k],kind:'slam',dir:d,dur:.38,rtl:c.rtl});x+=fit.ww[k]+fit.sp}});},
  // one or two giant words, letters rise out of a mask one after another; thin grid behind
  hero(sh,c){const f='mg-big';const fit=mgFit(c.words,f,c.box,2,H*.46);const y0=c.box.y+(c.box.h-fit.rows.length*fit.lh)/2;
    if(!S.low){for(let k=1;k<4;k++)mgLine(sh,W*k/4,0,1,H,{color:c.ink.soft,t:c.t0-.3+k*.06,axis:'y',dur:.7})}
    fit.rows.forEach((row,r)=>{let x=c.box.x+(c.box.w-fit.rowW[r])/2;
      for(const k of row){const word=c.words[k],letters=c.split?[...word]:[word];let lx=x;
        letters.forEach((ch,j)=>{const it=mgItem(sh,ch,lx,y0+r*fit.lh,fit.fs,f,{color:k===c.key||c.n===1?c.ink.key:c.ink.text,t:c.times[k]+j*.045,kind:'up',dur:.4});lx+=it.w});
        x+=fit.ww[k]+fit.sp}});
    mgLabel(sh,mgFmt(c.t0),c.box.x+c.box.w,c.box.y-H*.02,Math.max(11,H*.018),c.ink.soft,c.t0-.3,'right');},
  // the key word huge and framed; the rest small above and below
  frame(sh,c){const kf='mg-big',sf='mg-big',key=c.key;const before=c.words.slice(0,key),after=c.words.slice(key+1);
    // small rows (up to 2 each) above and below; the key word gets what height is left, the whole stack is centred in the box
    const sTarget=Math.max(Math.min(W,H)*.034,Math.min(H*.075,c.box.h*.07));
    const sFit=ws=>ws.length?mgFit(ws,sf,{x:0,y:0,w:c.box.w*.86,h:sTarget*MG_LH[sf]*2},2,sTarget):null;
    const fb=sFit(before),fa=sFit(after),hS=f=>f?f.rows.length*f.lh:0;
    let kfit=mgFit([c.words[key]],kf,{x:0,y:0,w:c.box.w*.86,h:c.box.h*.5},1,H*.34);
    const room=c.box.h*.94-hS(fb)-hS(fa);let pad0=kfit.fs*.12,gap=pad0*1.4;
    if(kfit.lh+2*gap>room){kfit=mgFit([c.words[key]],kf,{x:0,y:0,w:c.box.w*.86,h:Math.max(c.box.h*.18,room/1.35)},1,H*.34);pad0=kfit.fs*.12;gap=pad0*1.4}
    const tot=hS(fb)+(fb?gap:0)+kfit.lh+(fa?gap:0)+hS(fa);let y=c.box.y+(c.box.h-tot)/2;
    const small=(f,ws,y0,t0i)=>{f.rows.forEach((row,ri)=>{let x=c.box.x+(c.box.w-f.rowW[ri])/2;
      row.forEach(wi=>{mgItem(sh,ws[wi],x,y0+ri*f.lh,f.fs,sf,{color:c.ink.text,t:c.times[t0i+wi],kind:'up',dur:.3});x+=f.ww[wi]+f.sp})})};
    if(fb){small(fb,before,y,0);y+=hS(fb)+gap}
    const kx=c.box.x+(c.box.w-kfit.rowW[0])/2,ky=y;
    const it=mgItem(sh,c.words[key],kx,ky,kfit.fs,kf,{color:c.ink.key,t:c.times[key],kind:'pop',dur:.36});
    if(fa)small(fa,after,ky+kfit.lh+gap,key+1);
    const pad=kfit.fs*.12,bx=kx-pad,by=ky-pad*.6,bw=it.w+pad*2,bh=kfit.lh+pad*1.2,lw=Math.max(2,H*.005),t=c.times[key]+.1;
    mgLine(sh,bx,by,bw,lw,{color:c.ink.line,t,dur:.3});mgLine(sh,bx+bw-lw,by,lw,bh,{color:c.ink.line,t:t+.12,axis:'y',dur:.3});
    mgLine(sh,bx,by+bh-lw,bw,lw,{color:c.ink.line,t:t+.24,dur:.3,origin:'100% 0'});mgLine(sh,bx,by,lw,bh,{color:c.ink.line,t:t+.36,axis:'y',dur:.3,origin:'0 100%'});},
  // a staircase: one word per step, each pushed in by a solid bar
  steps(sh,c){const f='mg-big',n=c.n,stepX=c.box.w*.07;const fit=mgFit([c.words.reduce((a,b)=>a.length>b.length?a:b)],f,{x:0,y:0,w:c.box.w-stepX*(n-1),h:c.box.h/n},1,H*.2);
    const fs=fit.fs,lh=fit.lh,y0=c.box.y+(c.box.h-n*lh)/2;
    c.words.forEach((w,k)=>mgItem(sh,w,c.box.x+stepX*k,y0+k*lh,fs,f,{color:k===c.key?c.ink.key:c.ink.text,t:c.times[k],kind:'bar',dir:1,bar:c.ink.text}));
    if(c.label)mgLabel(sh,c.label,c.box.x,c.box.y-H*.02,Math.max(11,H*.018),c.ink.soft,c.t0-.3);},
  // editorial: small kicker, giant key word, small tail with a rule under it
  headline(sh,c){const key=c.key,kick=c.words.slice(0,key),tail=c.words.slice(key+1),kf='mg-big';
    const kfit=mgFit([c.words[key]],kf,{x:0,y:0,w:c.box.w*.92,h:c.box.h*.52},1,H*.36),ky=c.box.y+(c.box.h-kfit.lh)/2;
    const kx=c.box.x;const mfs=Math.max(12,Math.min(H*.03,kfit.fs*.13));
    if(kick.length){let x=kx;const fit=mgFit(kick,'mg-mono',{x:0,y:0,w:c.box.w*.9,h:mfs*1.4},1,mfs);
      kick.forEach((w,j)=>{mgItem(sh,w,x,ky-fit.lh*1.4,fit.fs,'mg-mono',{color:c.ink.text,t:c.times[j],kind:'side',dir:1,dur:.3});x+=fit.ww[j]+fit.sp})}
    mgItem(sh,c.words[key],kx,ky,kfit.fs,kf,{color:c.ink.key,t:c.times[key],kind:'up',dur:.42});
    if(tail.length){const tfs=Math.min(kfit.fs*.3,H*.07);const fit=mgFit(tail,'mg-big',{x:0,y:0,w:c.box.w*.9,h:tfs*1.3},1,tfs);let x=kx;const ty=ky+kfit.lh+tfs*.2;
      tail.forEach((w,j)=>{mgItem(sh,w,x,ty,fit.fs,'mg-big',{color:c.ink.text,t:c.times[key+1+j],kind:'up',dur:.3});x+=fit.ww[j]+fit.sp});
      mgLine(sh,kx,ty+fit.lh+tfs*.15,Math.min(c.box.w,fit.rowW[0]),Math.max(2,H*.004),{color:c.ink.line,t:c.times[c.n-1]+.1})}},
  // the line split in two: top half comes from one side, bottom half from the other, a rule draws between them
  split(sh,c){const f='mg-big',h1=Math.ceil(c.n/2),A=c.words.slice(0,h1),B=c.words.slice(h1);
    const fa=mgFit(A,f,{x:0,y:0,w:c.box.w,h:c.box.h*.42},1,H*.26),fb=mgFit(B,f,{x:0,y:0,w:c.box.w,h:c.box.h*.42},1,H*.26);const fs=Math.min(fa.fs,fb.fs);
    const mid=c.box.y+c.box.h/2,k1=fs/fa.fs,k2=fs/fb.fs;
    let x=c.box.x;A.forEach((w,j)=>{mgItem(sh,w,x,mid-fa.lh*k1-H*.012,fs,f,{color:j===c.key?c.ink.key:c.ink.text,t:c.times[j],kind:'side',dir:-1,dur:.36});x+=(fa.ww[j]+fa.sp)*k1});
    x=c.box.x+c.box.w-fb.rowW[0]*k2;B.forEach((w,j)=>{mgItem(sh,w,x,mid+H*.012,fs,f,{color:h1+j===c.key?c.ink.key:c.ink.text,t:c.times[h1+j],kind:'side',dir:1,dur:.36});x+=(fb.ww[j]+fb.sp)*k2});
    mgLine(sh,c.box.x,mid-1,c.box.w,Math.max(2,H*.003),{color:c.ink.line,t:c.t0-.25,dur:.6});},
  // one long outlined band that fills solid word by word while the band drifts; faint echoes above and below
  band(sh,c){const f='mg-big',fit=mgFit(c.words,f,{x:0,y:0,w:W*.88,h:c.box.h*.34},1,H*.26);
    if(fit.fs<H*.085)return MG_SHOTS.bars(sh,c);
    const y=c.box.y+(c.box.h-fit.lh)/2;let x=(W-fit.rowW[0])/2;
    if(!S.low)for(const dy of[-1,1]){const g=mgDiv('mgm','left:'+x+'px;top:'+(y+dy*fit.lh*1.05)+'px;width:'+(fit.rowW[0]+fit.fs*.1)+'px;height:'+(fit.lh*1.1)+'px;opacity:.16',sh.el);const gi=mgDiv('mgi mgo '+f,'font-size:'+fit.fs+'px;-webkit-text-stroke-color:'+c.ink.text,g);gi.textContent=c.words.join(' ')}
    c.words.forEach((w,k)=>{mgItem(sh,w,x,y,fit.fs,f,{color:c.ink.text,fill:k===c.key?c.ink.key:c.ink.text,t:c.times[k],kind:'fill',dur:Math.max(.2,(c.times[k+1]??c.t0+c.dur*.8)-c.times[k])*.9,lead:.05});x+=fit.ww[k]+fit.sp});
    sh.drift=MG.dir;sh.slack=Math.max(0,(W-fit.rowW[0])/2-W*.015);},
  // calm: typewriter text with a block cursor
  type(sh,c){const f='mg-mono2',fit=mgFit(c.words,f,c.box,4,H*.09);const y0=c.box.y+(c.box.h-fit.rows.length*fit.lh)/2;
    const all=[];fit.rows.forEach((row,r)=>{let x=c.box.x;for(const k of row){const w=c.words[k],cw=fit.ww[k]/Math.max(1,[...w].length);
      [...w].forEach((ch,j)=>{all.push({ch,x:x+j*cw,y:y0+r*fit.lh,t:c.times[k]+j*Math.min(.06,.5/Math.max(1,w.length))})});x+=fit.ww[k]+fit.sp}});
    all.forEach(a=>mgItem(sh,a.ch,a.x,a.y,fit.fs,f,{color:c.ink.text,t:a.t,kind:'cut',dur:.05,lead:0}));
    sh.cursor={el:mgDiv('mgcur','background:'+c.ink.key+';width:'+(fit.fs*.55)+'px;height:'+(fit.lh*.8)+'px',sh.el),all,lh:fit.lh,cw:fit.fs*.6};},
  // fast lines: centred rows, each word cuts in on its syllable; nothing slides, so it stays readable at rap speed
  rapid(sh,c){const f='mg-big',fit=mgFit(c.words,f,c.box,c.n>14?4:3,H*.2);const y0=c.box.y+(c.box.h-fit.rows.length*fit.lh)/2;
    fit.rows.forEach((row,r)=>{let x=c.box.x+(c.box.w-fit.rowW[r])/2;const order=c.rtl?row.slice().reverse():row;
      for(const k of order){mgItem(sh,c.words[k],x,y0+r*fit.lh,fit.fs,f,{color:k===c.key?c.ink.key:c.ink.text,trackTime:c.times[k],t:c.instant?-1e9:c.times[k],kind:'cut',dur:.09,lead:.04,rtl:c.rtl});x+=fit.ww[k]+fit.sp}});},
  // every word stamped in its own solid box; a little tilt that grows with the Chaos setting
  stamp(sh,c){const f='mg-big',fit=mgFit(c.words,f,{x:0,y:0,w:c.box.w*.8,h:c.box.h*.78},c.n<=3?2:3,H*.2);const y0=c.box.y+(c.box.h-fit.rows.length*fit.lh*1.12)/2;
    const tiltMax=1.5+5*(S.chaos||0);
    fit.rows.forEach((row,r)=>{const rw=fit.rowW[r]+fit.fs*.36*row.length;let x=c.box.x+(c.box.w-rw)/2;
      for(const k of (c.rtl?row.slice().reverse():row)){const key=k===c.key;
        const it=mgItem(sh,c.words[k],x,y0+r*fit.lh*1.12,fit.fs,f,{color:key?c.ink.key:c.ink.boxText,box:key?c.ink.bar:c.ink.box,t:c.times[k],kind:'pop',dur:.3,rtl:c.rtl,tilt:(c.rnd()*2-1)*tiltMax});
        if(key&&c.ink.bar===c.ink.key)it.inner.style.color=c.ink.boxText;
        x+=it.w+fit.fs*.36+fit.sp*.6}});},
  // three rows of the same line sliding in opposite directions, the middle one fills word by word
  marquee(sh,c){const f='mg-big',fit=mgFit(c.words,f,{x:0,y:0,w:W*.84,h:c.box.h*.26},1,H*.2);
    if(fit.fs<H*.07)return MG_SHOTS.bars(sh,c);
    const y=c.box.y+(c.box.h-fit.lh)/2,x0=(W-fit.rowW[0])/2;sh.rows=[];
    if(!S.low)for(const dy of[-1,1]){const g=mgDiv('mgm','left:'+x0+'px;top:'+(y+dy*fit.lh*1.15)+'px;width:'+(fit.rowW[0]+fit.fs*.1)+'px;height:'+(fit.lh*1.1)+'px;opacity:.22',sh.el);
      const gi=mgDiv('mgi mgo '+f,'font-size:'+fit.fs+'px;-webkit-text-stroke-color:'+c.ink.text,g);gi.textContent=c.words.join(' ');sh.rows.push({el:g,dir:dy})}
    let x=x0;c.words.forEach((w,k)=>{mgItem(sh,w,x,y,fit.fs,f,{color:c.ink.text,fill:k===c.key?c.ink.key:c.ink.text,t:c.times[k],kind:'fill',dur:Math.max(.2,(c.times[k+1]??c.t0+c.dur*.8)-c.times[k])*.9,lead:.05});x+=fit.ww[k]+fit.sp});
    sh.slack=Math.max(0,(W-fit.rowW[0])/2-W*.015);},
  // each word bigger than the one before, stepping down the screen
  crescendo(sh,c){const f='mg-big',n=c.n,sc=k=>.42+.58*k/Math.max(1,n-1);
    const fit=mgFit([c.words.reduce((a,b)=>a.length>b.length?a:b)],f,{x:0,y:0,w:c.box.w*.62,h:c.box.h/n*1.6},1,H*.3);
    let tot=0;for(let k=0;k<n;k++)tot+=fit.lh*sc(k);const k0=Math.min(1,c.box.h/tot);let y=c.box.y+(c.box.h-tot*k0)/2;
    c.words.forEach((w,k)=>{const fs=fit.fs*sc(k)*k0,x=c.box.x+(c.box.w-measure(w,f).w*fs/100)*(k/Math.max(1,n-1));
      mgItem(sh,w,x,y,fs,f,{color:k===c.key?c.ink.key:c.ink.text,t:c.times[k],kind:'up',dur:.36});y+=fit.lh*sc(k)*k0});},
  // one word per row, alternating left and right edges, each sliding in from its own side
  columns(sh,c){const f='mg-big',n=c.n;const fit=mgFit([c.words.reduce((a,b)=>a.length>b.length?a:b)],f,{x:0,y:0,w:c.box.w*.7,h:c.box.h/n},1,H*.22);
    const y0=c.box.y+(c.box.h-n*fit.lh)/2;
    c.words.forEach((w,k)=>{const ww=measure(w,f).w*fit.fs/100,right=k%2===1,x=right?c.box.x+c.box.w-ww:c.box.x;
      mgItem(sh,w,x,y0+k*fit.lh,fit.fs,f,{color:k===c.key?c.ink.key:c.ink.text,t:c.times[k],kind:'side',dir:right?-1:1,dur:.34})});
    mgLine(sh,c.box.x+c.box.w/2,c.box.y,Math.max(1,H*.002),c.box.h,{color:c.ink.soft,t:c.t0-.3,axis:'y',dur:.7});},
  // marker highlight sweeping behind each word as it's sung
  highlight(sh,c){const f='mg-big',fit=mgFit(c.words,f,{x:0,y:0,w:c.box.w*.9,h:c.box.h*.7},c.n<=5?2:3,H*.2);const y0=c.box.y+(c.box.h-fit.rows.length*fit.lh*1.08)/2;
    fit.rows.forEach((row,r)=>{let x=c.box.x;for(const k of row){
      mgItem(sh,c.words[k],x,y0+r*fit.lh*1.08,fit.fs,f,{color:c.ink.text,hl:c.ink.hl,t:c.times[k],kind:'fadeup',keep:true,dur:.25});x+=fit.ww[k]+fit.sp}});},
  // a giant outlined line number behind a bar reveal, like a chapter marker
  counter(sh,c){const num=String((c.k||0)+1).padStart(2,'0'),f='mg-big',fs=Math.min(H*.7,W*.42);
    const g=mgItem(sh,num,0,c.box.y+(c.box.h-fs*.9)/2,fs,f,{color:c.ink.soft,t:c.t0-.25,kind:'up',keep:true,dur:.6,outline:true,lead:0});
    g.m.style.left=(c.box.x+c.box.w-g.w).toFixed(1)+'px';g.decor=true;g.m.style.opacity='.5';
    MG_SHOTS.bars(sh,{...c,box:{x:c.box.x,y:c.box.y,w:c.box.w*.72,h:c.box.h},label:''});},
};
// pick a shot that suits the line: length, speed, section, script, mood and the Chaos / Transition style settings; never the same twice in a row
function mgPick(c,rnd){
  if(c.rapid)return'rapid';
  let pool;const n=c.n,ch=S.chaos||0;
  if(c.rtl)pool=n<=6?['bars','slam','stamp']:['bars','rapid'];
  else if(n<=2)pool=c.cjk?['hero','slam','stamp']:['hero','hero','slam','frame','stamp'];
  else if(n<=5)pool=['bars','slam','steps','frame','headline','split','stamp','crescendo','columns','highlight','counter'];
  else if(n<=9)pool=['bars','headline','split','band','slam','marquee','highlight','stamp','counter'];
  else pool=['bars','rapid','highlight'];
  if(c.calm)pool=pool.filter(x=>!['stamp','slam','crescendo'].includes(x)).concat(c.rtl||c.cjk||n>14?['bars']:['type','highlight','bars']);
  if(c.chorus&&!c.calm)pool=pool.concat(pool.filter(x=>['slam','band','hero','frame','headline','marquee','stamp'].includes(x)));
  if(ch>.6)pool=pool.concat(pool.filter(x=>['stamp','slam','crescendo','columns'].includes(x)));
  if(c.cjk)pool=pool.filter(x=>x!=='type');
  if(n<2)pool=pool.filter(x=>!['frame','headline','split','columns','crescendo'].includes(x));
  if(!pool.length)pool=['bars'];
  const fresh=pool.filter(x=>!MG.last.includes(x));const p=(fresh.length?fresh:pool);
  return p[Math.floor(rnd()*p.length)];
}
function mgSetPanel(kind,delayMs){
  const col=kind==='accent'?'var(--accent)':kind==='paper'?'#efece6':'transparent';
  const go=()=>{
    // one panel per screen (not the whole canvas), so a multi-monitor desk gets the takeover on every monitor and nothing in the gaps
    const scr=(S.screens&&S.screens.length?S.screens:[{x:0,y:0,w:W,h:H}]);
    if(MGPAN.querySelectorAll('.mgp').length!==scr.length||MGPAN.dataset.k!==JSON.stringify(scr)){MGPAN.innerHTML='';MGPAN.dataset.k=JSON.stringify(scr);
      for(const r of scr)mgDiv('mgp','left:'+r.x+'px;top:'+r.y+'px;width:'+r.w+'px;height:'+r.h+'px',MGPAN)}
    for(const p of MGPAN.querySelectorAll('.mgp'))p.style.background=col;
    root.classList.toggle('mgLight',kind==='accent'||kind==='paper');root.classList.toggle('mgAcc',kind==='accent');root.classList.toggle('mgPaper',kind==='paper')};
  MG.panel=kind;if(delayMs)later(()=>{if(MG.panel===kind)go()},delayMs);else go();
}
// ---------- transitions (time-based, short) ----------
function mgGone(el,ms){later(()=>{try{el.remove()}catch(e){}},ms)}
function mgTransition(kind,old,nu){
  const d=MG.dir,X=W,Y=H;const ez='cubic-bezier(.7,0,.84,0)',eo='cubic-bezier(.16,1,.3,1)';
  const A=(el,kf,o)=>{try{return el.animate(kf,o)}catch(e){return null}};
  const wipeCol=MG.panel==='accent'?'#0b0b0d':'var(--accent)';
  if(old){
    if(kind==='cut'){if(MG.hold){MG.hold.el.remove();MG.hold=null}if(MG.cutUntil!=null)MG.hold={el:old,until:MG.cutUntil};else old.remove()}
    else if(kind==='fade'){A(old,[{opacity:1},{opacity:0}],{duration:160,fill:'forwards'});mgGone(old,180)}
    else if(kind==='push'){A(old,[{transform:'translateX(0)'},{transform:`translateX(${-d*X*1.05}px)`}],{duration:240,easing:ez,fill:'forwards'});mgGone(old,260)}
    else if(kind==='slideup'){A(old,[{transform:'translateY(0)'},{transform:`translateY(${-Y*1.05}px)`}],{duration:240,easing:ez,fill:'forwards'});mgGone(old,260)}
    else if(kind==='zoom'){old.style.transformOrigin='50% 50%';A(old,[{transform:'scale(1)',opacity:1},{transform:'scale(1.7)',opacity:0}],{duration:220,easing:ez,fill:'forwards'});mgGone(old,240)}
    else if(kind==='split'){const a=old.cloneNode(true),b=old.cloneNode(true);a.style.clipPath='inset(0 0 50% 0)';b.style.clipPath='inset(50% 0 0 0)';MGL.appendChild(a);MGL.appendChild(b);old.remove();
      A(a,[{transform:'translateX(0)'},{transform:`translateX(${-X*1.05}px)`}],{duration:280,easing:ez,fill:'forwards'});A(b,[{transform:'translateX(0)'},{transform:`translateX(${X*1.05}px)`}],{duration:280,easing:ez,fill:'forwards'});mgGone(a,300);mgGone(b,300)}
    else if(kind==='squash'){old.style.transformOrigin='50% 50%';A(old,[{transform:'scaleY(1)',opacity:1},{transform:'scaleY(.012)',opacity:1,offset:.85},{transform:'scaleY(.012)',opacity:0}],{duration:240,easing:ez,fill:'forwards'});mgGone(old,260)}
    else if(kind==='wipe'||kind==='flashwipe'||kind==='stripes'){mgGone(old,280)}
    else if(kind==='iris'){A(old,[{opacity:1},{opacity:0}],{duration:160,fill:'forwards'});mgGone(old,180)}
    else{A(old,[{opacity:1},{opacity:0}],{duration:160,fill:'forwards'});mgGone(old,180)}
  }
  if(!nu)return;
  if(kind==='push')A(nu,[{transform:`translateX(${d*X*.35}px)`,opacity:0},{transform:'translateX(0)',opacity:1}],{duration:460,easing:eo});
  else if(kind==='slideup')A(nu,[{transform:`translateY(${Y*.35}px)`,opacity:0},{transform:'translateY(0)',opacity:1}],{duration:460,easing:eo});
  else if(kind==='zoom'){nu.style.transformOrigin='50% 50%';A(nu,[{transform:'scale(.82)',opacity:0},{transform:'scale(1)',opacity:1}],{duration:420,delay:120,easing:eo,fill:'backwards'})}
  else if(kind==='squash'){nu.style.transformOrigin='50% 50%';A(nu,[{transform:'scaleY(.012)',opacity:0},{transform:'scaleY(.012)',opacity:1,offset:.01},{transform:'scaleY(1)',opacity:1}],{duration:320,delay:240,easing:eo,fill:'backwards'})}
  else if(kind==='iris')A(nu,[{clipPath:'circle(0% at 50% 50%)'},{clipPath:'circle(75% at 50% 50%)'}],{duration:480,easing:eo});
  else if(kind==='wipe'||kind==='flashwipe'){
    const blk=mgDiv('mgwipe','background:'+wipeCol,MGL);
    A(blk,[{transform:`translateX(${-d*102}%)`},{transform:'translateX(0)',offset:.5},{transform:`translateX(${d*102}%)`}],{duration:560,easing:'cubic-bezier(.65,0,.35,1)',fill:'forwards'});mgGone(blk,580);
    A(nu,[{opacity:0},{opacity:0,offset:.49},{opacity:1,offset:.5},{opacity:1}],{duration:560});
    if(kind==='flashwipe'&&!S.low&&S.flashes!==false){const fl=mgDiv('mgflash','',MGL);A(fl,[{opacity:0},{opacity:0,offset:.47},{opacity:.85,offset:.5},{opacity:0}],{duration:760,fill:'forwards'});mgGone(fl,780)}}
  else if(kind==='stripes'){
    for(let k=0;k<5;k++){const b=mgDiv('mgwipe','background:'+(k%2?'var(--text)':wipeCol)+';top:'+(k*20)+'%;height:20.5%',MGL);
      A(b,[{transform:`translateX(${-d*102}%)`},{transform:'translateX(0)',offset:.5},{transform:`translateX(${d*102}%)`}],{duration:520,delay:k*35,easing:'cubic-bezier(.65,0,.35,1)',fill:'both'});mgGone(b,700)}
    A(nu,[{opacity:0},{opacity:0,offset:.55},{opacity:1,offset:.56},{opacity:1}],{duration:600});}
  else if(kind==='split')A(nu,[{opacity:0},{opacity:1}],{duration:260,delay:120,fill:'backwards'});
  else if(kind==='cut'){}
  else A(nu,[{opacity:0},{opacity:1}],{duration:240,fill:'backwards'});
}
const MG_EXIT={cut:0,fade:.18,push:.26,slideup:.26,zoom:.24,split:.3,squash:.26,wipe:.3,flashwipe:.3,stripes:.33,iris:.18};
function mgPickTrans(c){
  if(c.rapid||MG.prevRapid)return'cut';
  const calm=c.calm||['smooth','fade','iris','wave','orbit'].includes(S.theme);
  if(S.low)return'fade';
  if(c.secChange)return c.chorusStart?(S.flashes===false?'stripes':(c.rnd()<.6?'flashwipe':'stripes')):(calm?'slideup':['squash','split','slideup'][MG.n%3]);
  const opts=(calm?['fade','slideup','zoom']:['push','push','fade','squash','split','zoom','slideup','iris','stripes']).filter(x=>x!==MG.lastTrans);
  return opts[Math.floor(c.rnd()*opts.length)];
}
// ---------- sections (both looks): verses keep the background, a chorus can take over every screen ----------
function mgSection(i){
  const L=i>=0?S.lines[i]:null;
  if(MG.song!==S.title||MG.nLines!==S.lines.length){MG.song=S.title;MG.nLines=S.lines.length;MG.chorusN=0;MG.verseN=0;MG.inChorus=false;MG.afterBreak=true;MG.panelRun=false;
    // songs where most lines repeat (chant/rap hooks everywhere): no colour takeover, or the whole song would be one flat colour
    const tl=S.lines.filter(l=>l.text);MG.chFrac=tl.length?tl.filter(l=>l.chorus).length/tl.length:0;
    // steady sections: one odd line inside a chorus keeps the chorus going, a chorus of a single line doesn't count
    const c=S.lines.map(l=>!!(l&&l.text&&l.chorus)),n=c.length,tx=k=>!!(S.lines[k]&&S.lines[k].text);
    for(let k=1;k<n-1;k++)if(!c[k]&&tx(k)&&c[k-1]&&c[k+1])c[k]=true;
    for(let k=0;k<n;k++)if(c[k]&&!(c[k-1]&&tx(k-1))&&!(c[k+1]&&tx(k+1)))c[k]=false;
    MG.chS=c}
  const isCh=!!(L&&MG.chS&&MG.chS[i]),chorusStart=isCh&&!MG.inChorus,chorusEnd=!isCh&&MG.inChorus;
  if(chorusStart)MG.chorusN++;if(!isCh&&(chorusEnd||MG.afterBreak))MG.verseN++;
  const secChange=chorusStart||chorusEnd||MG.afterBreak;MG.inChorus=isCh;MG.afterBreak=false;
  // chorus = colour takeover on every monitor (not in chant/hook-everywhere songs, not with the Echo side screen)
  if(chorusStart)MG.panelRun=S.choreo&&S.chorusBg!==false&&MG.chFrac<=.75;if(!isCh)MG.panelRun=false;
  const label=chorusStart?'副歌 '+String(MG.chorusN).padStart(2,'0'):secChange?'主歌 '+String(MG.verseN).padStart(2,'0'):'';
  return{L,isCh,chorusStart,secChange:secChange&&i>0,label,panel:MG.panelRun?(MG.chorusN%2?'accent':'paper'):'none'};
}
// background sweep across every detected monitor (full screen, not just the lyric area) at section changes
function mgBgSweep(toPanel){if(S.tracking)return 0;
  if(S.low){return 0}
  const scr=(S.screens&&S.screens.length?S.screens:[{x:0,y:0,w:W,h:H}]).slice().sort((p,q)=>p.x-q.x||p.y-q.y);
  // every kind covers the screen fully at the half-way point (~300 ms) and is gone by ~650 ms
  const kinds=['wipe','grid','stripes','slash','doubleWipe','blinds','bars','doors','tiles'];
  const kind=kinds[(MG.chorusN*5+MG.verseN*3+(MG.brkN||0))%kinds.length];MG.dir=-MG.dir||1;const d=MG.dir;
  const col=toPanel==='paper'?'#efece6':'var(--accent)',col2=toPanel==='paper'?'var(--accent)':'#0b0b0d';
  const A=(el,kf,o)=>{try{el.animate(kf,Object.assign({fill:'both',easing:'cubic-bezier(.65,0,.35,1)'},o))}catch(e){}};
  const thru=(ax,from,to)=>[{transform:`translate${ax}(${from}%)`},{transform:`translate${ax}(0)`,offset:.5},{transform:`translate${ax}(${to}%)`}];
  // monitors sweep one after another in the direction of travel, so it reads as one move across the whole desk
  const stag=Math.min(70,240/scr.length),order=d>0?scr:scr.slice().reverse();let maxD=0;
  order.forEach((r,si)=>{const D=si*stag;maxD=Math.max(maxD,D);
    const box=mgDiv('mgsw','left:'+r.x+'px;top:'+r.y+'px;width:'+r.w+'px;height:'+r.h+'px;position:absolute;overflow:hidden',MGTOP);
    const blk=(css,c)=>mgDiv('mgwipe','background:'+(c||col)+';'+(css||''),box);
    if(kind==='wipe'){A(blk(),thru('X',-d*102,d*102),{duration:620,delay:D})}
    else if(kind==='doubleWipe'){A(blk('',col2),thru('X',-d*102,d*102),{duration:640,delay:D+60});A(blk(),thru('X',-d*102,d*102),{duration:600,delay:D})}
    else if(kind==='stripes'){for(let k=0;k<5;k++)A(blk('top:'+(k*20)+'%;height:20.5%',k%2?col2:col),thru('X',-d*102,d*102),{duration:560,delay:D+k*40})}
    else if(kind==='bars'){for(let k=0;k<4;k++)A(blk('left:'+(k*25)+'%;width:25.5%',k%2?col2:col),thru('Y',-d*102,d*102),{duration:560,delay:D+k*45})}
    else if(kind==='slash'){const b=blk('left:-40%;width:180%;transform-origin:50% 50%');
      A(b,[{transform:`translateX(${-d*110}%) skewX(${-d*24}deg)`},{transform:`translateX(0) skewX(${-d*24}deg)`,offset:.5},{transform:`translateX(${d*110}%) skewX(${-d*24}deg)`}],{duration:660,delay:D})}
    else if(kind==='doors'){const L=blk('width:50.5%'),R=blk('left:49.5%;width:50.5%',col);
      A(L,[{transform:'translateX(-101%)'},{transform:'translateX(0)',offset:.5},{transform:'translateY(0)',offset:.62},{transform:'translateY(-101%)'}],{duration:660,delay:D});
      A(R,[{transform:'translateX(101%)'},{transform:'translateX(0)',offset:.5},{transform:'translateY(0)',offset:.62},{transform:'translateY(101%)'}],{duration:660,delay:D})}
    else if(kind==='blinds'){const n=8;for(let k=0;k<n;k++){const b=blk('left:'+(k*100/n)+'%;width:'+(100/n+.6)+'%;transform-origin:'+(d>0?'0':'100%')+' 50%');
      const kk=d>0?k:n-1-k;A(b,[{transform:'scaleX(0)'},{transform:'scaleX(1)',offset:.5},{transform:'scaleX(1)',offset:.55},{transform:'scaleX(0)'}],{duration:600,delay:D+kk*18})}}
    else if(kind==='grid'||kind==='tiles'){const cols=r.w>r.h*1.3?6:3,rows=r.w>r.h*1.3?3:6;
      for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const b=blk('left:'+(x*100/cols)+'%;top:'+(y*100/rows)+'%;width:'+(100/cols+.4)+'%;height:'+(100/rows+.4)+'%',kind==='tiles'&&(x+y)%2?col2:col);
        const o=(d>0?x:cols-1-x)+y,st=o*22;
        A(b,kind==='grid'?[{transform:'scale(0)'},{transform:'scale(1)',offset:.5},{transform:'scale(1)',offset:.56},{transform:'scale(0)'}]
                         :[{transform:'rotate(90deg) scale(0)'},{transform:'rotate(0) scale(1)',offset:.5},{transform:'rotate(0) scale(1)',offset:.56},{transform:'rotate(-90deg) scale(0)'}],{duration:560,delay:D+st})}
      maxD=Math.max(maxD,D+(cols+rows-2)*22-120)}
    mgGone(box,1100+D)});
  MG.lastSweep=kind;MG.sweeps=(MG.sweeps||0)+1;
  const cover=300+Math.max(0,maxD);
  // once every screen is covered, whatever is left of the old line goes (no old text peeking out after it passes)
  later(()=>{const keep=S.cur;try{for(const g of stage.querySelectorAll('.grp'))if(!keep||g!==keep.g){g.style.transition='none';g.style.opacity=0;later(()=>{try{g.remove()}catch(e){}},30)}
    for(const g of MGL.querySelectorAll('.mgs'))if(!keep||g!==keep.g)g.remove()}catch(e){}},cover-10);
  return cover}   // the panel colour swaps when the sweep covers the screens
// ---------- entry points (called from showLine / showBreak / retire / frame) ----------
function mgRetire(c){const sh=c.shot;if(!sh||!sh.el.isConnected)return;MG.outgoing=sh;
  afterTurn(()=>{if(MG.outgoing===sh){MG.outgoing=null;try{sh.el.animate([{opacity:1},{opacity:0}],{duration:120,fill:'forwards'})}catch(e){}mgGone(sh.el,140)}})}
// the kinetic line that was on screen leaves quickly when a shot takes over
function mgKineticOut(){let n=0;for(const g of stage.querySelectorAll('.grp')){if(g.dataset.mgOut)continue;g.dataset.mgOut=1;n++;
  try{g.animate([{opacity:getComputedStyle(g).opacity},{opacity:0}],{duration:140,fill:'forwards'})}catch(e){g.style.opacity=0}later(()=>{try{g.remove()}catch(e){}},170)}MG.kinOut=n>0}
// a kinetic line: only keeps the section/panel state in step (kinetic text is re-inked by CSS on a coloured panel)
function mgKinetic(sec){root.classList.remove('mgShot');const sw=sec.secChange&&sec.panel!==MG.panel?mgBgSweep(sec.panel):0;if(sec.panel!==MG.panel)mgSetPanel(sec.panel,sw||(MG.outgoing?220:0))}
function mgShow(i,words,times,t0,nextT,text,sec,forced){
  const L=sec.L;
  const n=words.length,dur=Math.max(.2,(nextT||t0+4)-t0),wps=n/Math.max(.35,dur);
  const rtl=RTL.test(text),cjk=CJK.test(text);
  const rapid=n>=4&&(dur<1.3||wps>3.4)||n>=16||dur<.75;const instant=dur<.75||wps>7;
  const rnd=mgRand(mgHash((S.title||'')+'|'+i+'|'+text));
  // key word: the longest meaningful word (song title words win)
  const tw=new Set(String(S.title||'').toLowerCase().split(/\s+/));let key=0,kb=-1;
  words.forEach((w,k)=>{const lw=w.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');let sc=lw.length+(MG_STOP.has(lw)?-6:0)+(tw.has(lw)?4:0);if(sc>kb){kb=sc;key=k}});
  const panel=sec.panel,ink=mgInk(panel);
  const calm=(L&&L.sec&&L.sec.type==='bridge')||(S.moodOn&&S.mood&&S.mood.intensity<.33)||S.theme==='smooth';
  const c={words,times:times.map(t=>t<-1e8?-1e9:t),t0,dur,n,key,ink,box:mgBox(),rtl,cjk,rapid,instant,chorus:sec.isCh,calm,label:S.choreo?sec.label:'',text,
    secChange:sec.secChange,chorusStart:sec.chorusStart,rnd,k:S.lineCtx&&S.lineCtx.k,split:!rtl&&n<=2&&[...words.join('')].length<=14};
  const type=forced&&MG_SHOTS[forced]?forced:mgPick(c,rnd);
  const el=mgDiv('mgs','',MGL),sh={el,items:[],deco:[],type,t0,drift:0};root.classList.add('mgShot');
  try{MG_SHOTS[type](sh,c)}catch(e){el.innerHTML='';sh.items=[];sh.deco=[];MG_SHOTS.rapid(sh,{...c,instant:true})}
  const trans=S.tracking?'cut':MG.outgoing?mgPickTrans(c):(S.low?'fade':['fade','zoom','slideup'][Math.floor(rnd()*3)]);
  // a hard cut keeps the old line until the new first word lands (song time), so fast verses never flash an empty screen
  MG.cutUntil=trans==='cut'?Math.min(pos()+.8,(c.instant?t0:Math.min(...c.times.filter(x=>x>-1e8),t0+9))):null;
  const sw=sec.secChange&&panel!==MG.panel?mgBgSweep(panel):0;
  if(panel!==MG.panel)mgSetPanel(panel,sw||(trans==='wipe'||trans==='flashwipe'||trans==='stripes'?280:0));
  // new words never appear while the previous line is still leaving (no collisions)
  sh.floor=trans==='cut'&&MG.cutUntil!=null&&MG.outgoing?MG.cutUntil+.005:pos()+(MG.outgoing?MG_EXIT[trans]??.2:MG.kinOut?.16:0);MG.kinOut=false;
  mgTransition(trans,MG.outgoing&&MG.outgoing.el,el);MG.outgoing=null;
  MG.lastTrans=trans;MG.prevRapid=rapid;MG.last=[type,MG.last[0]].filter(Boolean);MG.n++;MG.lastType=type;
  if(rnd()<.3&&!rapid)MG.dir=-MG.dir;
  if(L&&S.lineCtx&&S.lineCtx.adlib&&!rapid){const a=mgItem(sh,'('+S.lineCtx.adlib+')',0,c.box.y,Math.max(12,H*.024),'mg-mono',{color:ink.soft,t:t0+.4,kind:'side',dir:-1,keep:true});a.m.style.left=(c.box.x+c.box.w-a.w)+'px'}
  return{mg:true,shot:sh,U:[],spans:[],P:[],g:el,noHot:true,noCanvas:true};
}
// per frame: everything follows the song position, so seeks and pauses just work
function mgTick(p,now){
  if(MG.hold&&(p>=MG.hold.until||p<MG.hold.until-2)){MG.hold.el.remove();MG.hold=null}
  const c=S.cur;if(!c||!c.shot)return;const sh=c.shot;
  if(!S.playing&&sh.floor!=null&&p<sh.floor)sh.floor=null;   // paused or scrubbing: show it straight away
  // nothing of the new shot shows until the old line is gone (song time, so pauses and seeks stay right)
  const wait=sh.floor!=null&&p<sh.floor&&p>sh.floor-3;if(wait!==!!sh.waiting){sh.waiting=wait;sh.el.style.visibility=wait?'hidden':''}
  
  for(const it of sh.items){
    const st=Math.max(it.t-it.lead,sh.floor||-1e9),r=it.t<-1e8&&!(sh.floor>p)?1:mgC((p-st)/it.dur);let tr='',op=1;
    if(it.kind==='up'){const e=mgOX(r);tr=`translateY(${((1-e)*105).toFixed(1)}%)`}
    else if(it.kind==='side'){const e=mgOX(r);tr=`translateX(${(-(1-e)*105*it.dir).toFixed(1)}%)`}
    else if(it.kind==='slam'){const e=mgBack(mgC(r));tr=`translateX(${(-(1-e)*110*it.dir).toFixed(1)}%)`;op=r>0?1:0}
    else if(it.kind==='pop'){const e=mgOX(r);tr=`scale(${(1.35-.35*e).toFixed(3)})`;op=Math.min(1,r*3)}
    else if(it.kind==='fadeup'){const e=mgOX(r);tr=`translateY(${((1-e)*22).toFixed(1)}%)`;op=e}
    else if(it.kind==='drop'){const e=mgBack(mgC(r));tr=`translateY(${(-(1-e)*105).toFixed(1)}%)`;op=r>0?1:0}
    else if(it.kind==='flip'){const e=mgOX(r);tr=`rotateX(${((1-e)*90).toFixed(1)}deg)`;op=r>0?1:0}
    else if(it.kind==='cut'){op=r>0?1:0;tr=`scale(${(1.06-.06*mgOX(r)).toFixed(3)})`}
    else if(it.kind==='bar'){const a=mgC(r*2),b=mgC(r*2-1);
      it.bar.style.transform=a<1?`scaleX(${mgOX(a).toFixed(3)})`:`scaleX(${(1-mgOX(b)).toFixed(3)})`;
      it.bar.style.transformOrigin=(a<1)===(it.dir>0)?'0 0':'100% 0';
      op=b>0?1:0;tr=`translateX(${(-(1-mgOX(b))*14*it.dir).toFixed(1)}%)`}
    else if(it.kind==='fill'){const e=mgC(r);it.fw.style.transform=`translateX(${(-(1-e)*100).toFixed(2)}%)`;it.fi.style.transform=`translateX(${((1-e)*100).toFixed(2)}%)`;tr=''}
    if(it.hl){const e=mgOX(mgC((p-it.hlt+.05)/.3)),hs=`scaleX(${e.toFixed(3)})`;if(hs!==it.lastH){it.lastH=hs;it.hl.style.transformOrigin='0 0';it.hl.style.transform=hs}}
    const s=tr+'|'+op;if(s!==it.last){it.last=s;it.inner.style.transform=tr;it.inner.style.opacity=op}
  }
  for(const d of sh.deco){const r=mgC((p-d.t)/d.dur),e=mgOX(r),s=(d.axis==='y'?'scaleY(':'scaleX(')+e.toFixed(3)+')';if(s!==d.last){d.last=s;d.el.style.transform=s}}
  // camera setting: Off = completely still; movement amount scales the drift
  const camF=camOn()&&!S.tracking?Math.max(0,Math.min(1.5,(S.camAmt??50)/50)):0;
  let dx=0;
  if(sh.drift&&camF){dx=-(p-sh.t0)*sh.drift*W*.012*camF;if(sh.slack!=null)dx=Math.max(-sh.slack,Math.min(sh.slack,dx))}
  if(sh.rows&&camF)for(const rw of sh.rows){let x=(p-sh.t0)*rw.dir*W*.015*camF;if(sh.slack!=null)x=Math.max(-sh.slack,Math.min(sh.slack,x));rw.el.style.translate=x.toFixed(1)+'px 0'}
  const rs=dx.toFixed(1)+'px 0';if(rs!==sh.lastR){sh.lastR=rs;sh.el.style.translate=rs}
  if(sh.cursor){const a=sh.cursor.all;let k=-1;for(let j=0;j<a.length;j++)if(p>=a[j].t)k=j;const q=a[Math.max(0,k)];
    const x=k<0?a[0].x:q.x+sh.cursor.cw,y=q.y+sh.cursor.lh*.1,blink=(Math.floor(now/450)%2)?1:.15;
    sh.cursor.el.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;sh.cursor.el.style.opacity=blink}
}

function showLine(i){

  const prevC=S.cur;
  S.carryFrom=S.cur&&!journey()&&!streamOn()?S.cur.U:null;retire(S.cur);S.cur=null;S.idx=i;
  let words,times,t0;
  if(i<0){ if(!S.title)return; words=S.title.split(/\s+/).filter(Boolean); times=words.map(()=>-1e9); t0=-1e9; }
  else{
    const L=S.lines[i],next=S.lines[i+1];t0=L.t;
    // verse = run of lines without a gap >3s or an empty line
    const gapBefore=i===0||!S.lines[i-1].text||L.t-S.lines[i-1].t>Math.max(3,(L.t-S.lines[i-1].t)*0+3.2);
    const gapAfter=!next||!next.text||next.t-L.t>4.5;
    let st=i;while(st>0&&S.lines[st-1].text&&S.lines[st].t-S.lines[st-1].t<=3.2)st--;
    S.lineCtx={i,first:gapBefore&&!gapAfter,last:gapAfter&&!gapBefore,k:i-st,dur:next?next.t-L.t:0,chorus:!!L.chorus,rep:L.rep||0,adlib:L.adlib||null,adlibOnly:!!L.adlibOnly,text:L.text};
    if(!L.text){S.region=null;showBreak(t0);return}
    if(S.choreo&&L.sec){const k0=S.sec&&(S.sec.type+S.sec.num),k1=L.sec.type+L.sec.num;if(k0!==k1)sectionChange(L.sec);else S.sec=L.sec;S.region=regionRect()}
    else{S.sec=null;S.region=null}
    words=L.groups;
    times=(L.wt&&L.wt.length===words.length)?L.wt:wordTimes(words,t0,next?next.t:t0+5);
  }
  if(i<0){S.lineCtx={first:true,k:0};S.region=null;S.sec=null}
  if(i>=0){const nT=S.lines[i+1]?S.lines[i+1].t:S.lines[i].end,sec=mgSection(i);
    // motion-graphics layouts are picked by layoutFor like every other layout; the shot engine draws them
    const lay=S.layout==='classic'?null:(streamOn()&&S.layout==='auto'?null:layoutFor(words,S.lineCtx||{}));
    S.preLay=lay&&!MGLAY[lay]?lay:null;
    if(S.kindAt&&S.kindSong===S.title)S.kindAt[i]=lay&&MGLAY[lay]?'m':'k';
    if(lay&&MGLAY[lay]){S.prevLay=lay;S.lastComp=lay;if(streamOn())try{streamClear()}catch(e){}if(journey())try{canvasClear()}catch(e){}mgKineticOut();
      S.cur=posterShow(i,words,times,t0,nT,S.lines[i].text,sec,MGLAY[lay]);return}
    mgKinetic(sec)}
  S.carryFrom=S.carryFrom||null;
  // a line repeated straight after itself (or mostly the same words) gets a fresh look instead of words sliding in place
  if(S.carryFrom&&i>0&&S.lines[i-1]&&S.lines[i-1].text){const k=t=>t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu,'').split(/\s+/).filter(Boolean),
    a=k(S.lines[i-1].text),b=k(S.lines[i].text||'');const sh=b.filter(w=>a.includes(w)).length;if(b.length&&sh/b.length>.6)S.carryFrom=null}
  S.cur=build(words,times,t0,i>=0&&S.lines[i+1]?S.lines[i+1].t-t0:S.lines[i].end-t0);S.carryFrom=null;
  if(prevC&&prevC.mg)S.cur.prevEl=prevC.shot&&prevC.shot.el;
  
}
function showBreak(t0){
  MG.afterBreak=true;MG.brkN=(MG.brkN||0)+1;MG.inChorus=false;MG.panelRun=false;
  root.classList.remove('mgShot');if(MG.panel!=='none')mgSetPanel('none',mgBgSweep('none')||0);
  const words=[S.title||'♪',S.artist||''].filter(Boolean);S.lineCtx={k:0};
  const units=inScreen(S.scene,()=>{const f='f-serif',m=measure(words[0],f),fs=Math.min(100*W*.5/m.w,H*.16),th=m.h*fs/100;
    const us=[{ids:[0],font:f,fs,x:W/2,y:H*.48,r:0,mods:'ghost',op:.7,from:{x:W/2,y:H*.5,r:0,s:1}}];
    if(words[1]){const mf=Math.min(H*.03,100*W*.4/measure(words[1],'f-mono').w);us.push({ids:[1],font:'f-mono',fs:mf,x:W/2,y:H*.48+th/2+mf*1.6,r:0,mods:'',op:.6,from:{x:W/2,y:H*.5+th,r:0,s:1}})}
    return us});
  const th0=S.theme;S.theme='fade';S.cur=build(words,words.map(()=>-1e9),t0,0,units);S.theme=th0;S.cur.noHot=true;S.cur.isBreak=true;
}
S.choreo=true;S.sec=null;S.region=null;
const SCENES={
  verse:{region:n=>n%2?{x:.04,y:.06,w:.64,h:.88}:{x:.32,y:.06,w:.64,h:.88},layouts:['flow','barreveal','stair','split','editorial','column','grid','highlighter','caps','initial','steps','climb','splitscreen','sandwich','typewriter','chapter','quote','corner','sides','tilt'],themes:['fade','rise','wipe','slam','skew','fly'],
         sat:.55,light:.85,bg:.8,pan:.035,push:.03,kick:.8,chaos:.6,hue:0},
  pre:   {region:()=>({x:.14,y:.1,w:.72,h:.8}),layouts:['center','crescendo','stack','zigzag','slamin','flow','arc','slamin','pyramid','climb','boxed','wave','echo','fan','diamond'],themes:['zoom','stretch','pop','iris'],
         sat:.8,light:1,bg:.95,pan:0,push:.09,kick:1,chaos:.8,hue:0,ramp:true},
  chorus:{region:()=>({x:0,y:0,w:1,h:1}),layouts:['hero','slamin','stack','diag','band','cross','frame','giant','tower','marquee','flow','arc','slamin','pyramid','billboard','boxed','wave','headline','editorial','banners','ransom','bookends'],themes:['collide','slam','gravity','zoom','flip','split'],
         sat:1.15,light:1.35,bg:1.2,pan:0,push:.05,kick:1.6,chaos:1.2,hue:0,cut:'burst'},
  bridge:{region:()=>({x:.27,y:.2,w:.46,h:.6}),layouts:['center','typeon','hero','flow','column','highlighter','arc','initial','barreveal','billboard','mirror','quote','ring','spiral'],themes:['fade','iris','wave','cascade','orbit'],
         sat:.5,light:.6,bg:.45,pan:.015,push:.06,kick:.5,chaos:.2,hue:-70,cut:'dip'},
};
const sceneOf=()=>S.choreo&&S.sec?SCENES[S.sec.type]:null;
// a sub-rectangle of the scene for this section (keeps the same screen geometry rules)
function regionRect(){if(S.tracking)return S.scene;
  const sc=SCENES[S.sec&&S.sec.type],base=S.scene;if(!S.choreo||!sc||!base)return base;
  const r=sc.region(S.sec.num||1),out={x:base.x+base.w*r.x,y:base.y+base.h*r.y,w:base.w*r.w,h:base.h*r.h};
  if(out.w<base.w*.25||out.h<base.h*.25)return base;return out;
}
function markSections(lines){
  const blocks=[];let cur=null;
  lines.forEach((L,i)=>{
    if(!L.text){cur=null;return}
    const prev=lines[i-1];
    if(!cur||!prev||!prev.text||L.t-prev.t>3.6||L.chorus!==prev.chorus||cur.lines.length>=8){cur={lines:[],start:L.t};blocks.push(cur)}
    cur.lines.push(L);cur.end=L.t;
  });
  const T=lines.length?lines[lines.length-1].t:1;
  blocks.forEach(b=>{const c=b.lines.filter(l=>l.chorus).length;b.type=c/b.lines.length>=.5?'chorus':'verse'});
  // pre-chorus: a repeating block that leads straight into another repeating block (the real chorus)...
  blocks.forEach((b,i)=>{const n=blocks[i+1];if(b.type==='chorus'&&n&&n.type==='chorus'&&n.start-b.end<7&&b.lines.length<=4)b.type='pre'});
  // ...or a short non-repeating lead-in right before a chorus
  blocks.forEach((b,i)=>{const n=blocks[i+1];if(b.type==='verse'&&n&&n.type==='chorus'&&b.lines.length<=3&&i>0)b.type='pre'});
  // bridge: the last non-chorus block that comes after at least two choruses, late in the song
  let seen=0;blocks.forEach(b=>{if(b.type==='chorus')seen++;b.after=seen});
  for(let i=blocks.length-1;i>=0;i--){const b=blocks[i];if(b.type!=='chorus'&&b.after>=2&&b.start>T*.5){b.type='bridge';break}}
  const num={};blocks.forEach(b=>{num[b.type]=(num[b.type]||0)+1;b.num=num[b.type];
    b.lines.forEach((L,k)=>{L.sec={type:b.type,num:b.num,i:k,n:b.lines.length,start:b.start,end:b.end}})});
}
const _cx=document.createElement('canvas').getContext('2d');
function rgbaOf(css,a){_cx.fillStyle='#000';_cx.fillStyle=css;const v=_cx.fillStyle;let r,g,b;
  if(v[0]==='#'){r=parseInt(v.slice(1,3),16);g=parseInt(v.slice(3,5),16);b=parseInt(v.slice(5,7),16)}else{[r,g,b]=v.match(/[\d.]+/g).map(Number)}
  return[r|0,g|0,b|0,a]}
function drawLight(){const L=$('light');if(!L||!L.getContext)return;const acc=getComputedStyle(root).getPropertyValue('--accent').trim()||'#fff';
  if(acc===drawLight.k)return;drawLight.k=acc;const x=L.getContext('2d');x.clearRect(0,0,256,256);
  const [r,g,b]=rgbaOf(acc,1),c=(rr,gg,bb,a)=>`rgba(${rr},${gg},${bb},${a})`,w=v=>Math.round(v*.85+255*.15);
  const G=x.createRadialGradient(128,128,0,128,128,128);G.addColorStop(0,c(w(r),w(g),w(b),1));G.addColorStop(.18,c(r,g,b,.7));G.addColorStop(.4,c(r,g,b,.3));G.addColorStop(.68,c(r,g,b,0));
  x.fillStyle=G;x.fillRect(0,0,256,256)}
function linePulse(kf,o){const c=S.cur;if(c&&c.P)for(const q of c.P){const bx=q.exit.parentNode;if(bx&&bx.animate)bx.animate(kf,o)}}
function liveUnits(){const c=S.cur;return c?c.U.filter(u=>u.on):[]}
// put the light behind the middle of the current line
function aimLight(){
  const c=S.cur,L=$('light');if(!c||!S.scene){return}
  let x=0,y=0,n=0;for(const u of c.U){if(!u.on)continue;const r=u.el.getBoundingClientRect();if(!r.width)continue;x+=r.left+r.width/2;y+=r.top+r.height/2;n++}
  if(!n)return;const bounds=root.getBoundingClientRect();x=x/n-bounds.left;y=y/n-bounds.top;
  const sz=Math.round(Math.max(S.scene.h*1.7,700));if(sz!==S.lsz){S.lsz=sz;L.style.setProperty('--lsz',sz+'px')}
  L.style.transform=`translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
}
// words that act out what they mean
const WORD_FX=[
  [/^(fall|falls|falling|fell|drop|drops|dropping|down|sink|sinking|crash|crashing|gravity)$/,'fall'],
  [/^(rise|rising|rose|up|high|higher|fly|flying|float|floating|sky|heaven|lift|soar)$/,'rise'],
  [/^(spin|spinning|turn|turning|around|twist|round|roll|rolling|circle|world)$/,'spin'],
  [/^(shake|shaking|tremble|shiver|scared|nervous|rage|angry|fire|burn|burning|crazy|insane)$/,'shake'],
  [/^(explode|exploding|boom|bang|blow|blowing|burst|blast|bomb|kaboom|pop)$/,'boom'],
  [/^(whisper|whispers|quiet|small|little|soft|softly|shh|tiny|silent|silence)$/,'small'],
  [/^(loud|louder|big|bigger|huge|scream|screaming|shout|giant|massive|everything|forever)$/,'big'],
  [/^(fade|fading|gone|disappear|vanish|away|lost|goodbye|ghost|empty)$/,'fade'],
  [/^(stretch|long|longer|slow|slowly|wait|waiting)$/,'stretch'],
  [/^(heart|love|loving|beat|beating|pulse|alive)$/,'pulse'],
];

/* ---------- camera: tiktok-edit style moves (short, one at a time, zoom capped) ---------- */
S.camMode='auto';
const CAM={pulse:null,lastNudge:0};
const camOn=()=>S.camMode&&S.camMode!=='off'&&!S.low;
// auto: mostly the Follow canvas; an occasional verse flows as a Stream
function camEff(){
  if(S.tracking)return 'tracked';if(S.camMode!=='auto')return S.camMode;if(S.layout!=='auto')return 'follow';
  const L=S.lines&&S.lines[S.idx];
  // Stream only now and then: some verses (not every one), never pre-choruses, choruses or bridges
  if(L&&L.sec)return L.sec.type==='verse'&&L.sec.num>1&&hashStr((S.title||'')+'|v'+L.sec.num+'|stream')%100<40?'stream':'follow';
  // no sections found: pick one for the whole song, livelier songs lean to Follow
  const h=hashStr((S.title||'')+'|'+(S.artist||'')+'|cam')%100;return h<(S.fontBias==='intense'?85:70)?'follow':'stream';
}
const camK=()=>(S.camMode==='subtle'?.45:1)*S.camAmt/65;
function camCams(){const c=S.cur;return c&&c.P?c.P.map(q=>({cam:q.cam,scr:q.scr})):[]}
function camEnter(P,U,lineDur){
  if(!camOn())return;const k=camK(),ctx=S.lineCtx||{},h=hashStr((ctx.text||'')+'|cam|'+(ctx.rep||0)),dir=h&1?1:-1;
  const moves=['whip','spin','swing','punch','rise','whipV','dutch','punch','whip'];
  let mv=moves[(h>>>2)%moves.length];
  if(S.sec&&S.sec.type==='chorus'&&S.sec.i===0)mv='punch';          // chorus opens on a punch-in
  if(lineDur&&lineDur<1.4)mv=pick(['whip','whipV','rise']);           // fast lines: quick moves only
  let big=null;for(const u of U)if(u.geo&&!u.el.classList.contains('ghost')&&(!big||u.geo.fs>big.geo.fs))big=u;
  for(const q of P){const cam=q.cam,W0=q.scr.w,H0=q.scr.h;let kf,o;
    cam.style.transformOrigin='';
    if(mv==='whip'){kf=[{transform:`translateX(${dir*W0*.32*k}px) skewX(${-dir*16*k}deg)`},{transform:`translateX(${-dir*W0*.025*k}px) skewX(${dir*2.5*k}deg)`,offset:.62},{transform:'none'}];o={duration:520,easing:'cubic-bezier(.15,.9,.3,1)'}}
    else if(mv==='whipV'){kf=[{transform:`translateY(${dir*H0*.38*k}px) skewY(${dir*6*k}deg)`},{transform:`translateY(${-dir*H0*.03*k}px)`,offset:.65},{transform:'none'}];o={duration:480,easing:'cubic-bezier(.15,.9,.3,1)'}}
    else if(mv==='spin'){kf=[{transform:`rotate(${dir*16*k}deg) scale(${1+.12*k})`},{transform:`rotate(${-dir*1.8*k}deg) scale(${1-.02*k})`,offset:.6},{transform:'none'}];o={duration:640,easing:'cubic-bezier(.2,.9,.25,1)'}}
    else if(mv==='swing'){kf=[{transform:`perspective(1600px) rotateY(${dir*40*k}deg) rotateZ(${-dir*3*k}deg)`},{transform:`perspective(1600px) rotateY(${-dir*7*k}deg)`,offset:.58},{transform:'perspective(1600px) rotateY(0deg)'}];o={duration:780,easing:'cubic-bezier(.2,.85,.3,1)'}}
    else if(mv==='punch'){if(big)cam.style.transformOrigin=`${big.geo.x}px ${big.geo.y}px`;const z=Math.min(1.3,1+.3*k);
      kf=[{transform:`scale(${z})`},{transform:`scale(${(z-1)*.88+1})`,offset:.3},{transform:'scale(1)'}];o={duration:Math.min(1100,Math.max(650,(lineDur||1)*380)),easing:'cubic-bezier(.75,0,.2,1)'}}
    else if(mv==='rise'){kf=[{transform:`translateY(${H0*.2*k}px) scale(${1+.05*k})`},{transform:'none'}];o={duration:560,easing:'cubic-bezier(.05,.9,.1,1)'}}
    else {kf=[{transform:'rotate(0deg) scale(1)'},{transform:`rotate(${dir*3.2*k}deg) scale(${1+.045*k})`}];o={duration:Math.max(800,(lineDur||2)*1000),easing:'cubic-bezier(.3,0,.2,1)',fill:'forwards'}}
    try{cam.animate(kf,o)}catch(e){}}
}
// which lines get the camera: by section, never two in a row (except inside a chorus), scaled by the slider
function camPick(words){
  const ctx=S.lineCtx||{},sec=S.sec&&S.sec.type,base={verse:.25,pre:.4,chorus:.6,bridge:.3}[sec]??.35,amt=(S.camAmt??50)/50;
  const want=Math.min(1,base*amt),h=(hashStr(words.join(' ').toLowerCase()+'|cam|'+(ctx.rep||0))%1000)/1000;
  const prev=S.lastCamLine===S.idx-1&&sec!=='chorus';
  const ok=!prev&&h<want;if(ok)S.lastCamLine=S.idx;return ok;
}
// follow cam: smooth, design-style camera. It only glides (no tilts, no shakes, no zoom-ins):
// glide to each word, drift gently on held notes, pull back to reveal the line, travel to the next line
const EASE='cubic-bezier(.65,0,.35,1)';
function camCur(cam,prop){const v=getComputedStyle(cam)[prop];return v&&v!=='none'?v:(prop==='scale'?'1':'0px 0px')}
function camAnim(c,cam,kf,opt){
  if(c.fa){try{c.fa.commitStyles()}catch(e){}c.fa.cancel()}
  const a=cam.animate(kf,Object.assign({fill:'forwards'},opt));c.fa=a;
  a.onfinish=()=>{try{a.commitStyles()}catch(e){}a.cancel();if(c.fa===a){c.fa=null;if(a.next)a.next()}};return a;
}
function camFollowTo(c,x,y,instant,hold,gap){
  for(const q of c.P){const cam=q.cam,tx=q.scr.w/2-x,ty=q.scr.h/2-y,tgt=`${tx.toFixed(1)}px ${ty.toFixed(1)}px`;
    if(instant){cam.style.translate=tgt;cam.style.scale='1';continue}
    const dur=Math.round(Math.max(280,Math.min(620,(gap||.6)*1000*.85)));
    const a=camAnim(c,cam,[{translate:camCur(cam,'translate'),scale:camCur(cam,'scale')},{translate:tgt,scale:'1'}],{duration:dur,easing:EASE});
    // held note: keep drifting gently instead of freezing
    if(hold>1.1){const ang=(hashStr(tgt)%628)/100,d=Math.min(q.scr.w,q.scr.h)*.035,dx=Math.cos(ang)*d,dy=Math.sin(ang)*d;
      a.next=()=>camAnim(c,cam,[{translate:tgt},{translate:`${(tx+dx).toFixed(1)}px ${(ty+dy).toFixed(1)}px`}],{duration:Math.round((hold-dur/1000)*1000),easing:'cubic-bezier(.3,0,.4,1)'})}}
}
function camFollowStart(c){
  if(!c||!c.follow)return;let first=null;for(const u of c.U)if(u.geo&&!u.el.classList.contains('ghost')&&(!first||u.t<first.t))first=u;
  if(!first)return;
  for(const q of c.P){const cam=q.cam,tx=q.scr.w/2-first.geo.x,ty=q.scr.h/2-first.geo.y;
    cam.style.translate=`${tx.toFixed(1)}px ${ty.toFixed(1)}px`}
  if(c.shot==='crane')for(const q of c.P)q.cam.style.translate=`0px ${(q.scr.h/2-first.geo.y).toFixed(1)}px`;
  if(c.shot==='dolly'){let last=first;for(const u of c.U)if(u.geo&&!u.el.classList.contains('ghost')&&u.t>=last.t)last=u;
    const dur=Math.max(1200,((c.end||0)-(c.start||0))*1000*.82);
    for(const q of c.P){const cam=q.cam,from=`${(q.scr.w/2-first.geo.x).toFixed(1)}px ${(q.scr.h/2-first.geo.y).toFixed(1)}px`,to=`${(q.scr.w/2-last.geo.x).toFixed(1)}px ${(q.scr.h/2-last.geo.y).toFixed(1)}px`;
      cam.style.translate=from;camAnim(c,cam,[{translate:from},{translate:to}],{duration:dur,easing:'cubic-bezier(.45,0,.55,1)'});}}
}
function camFollowWord(c,s){
  if(!c||!c.follow||!s||!s.el)return;const u=c.U.find(q=>q.el===s.el||q.el.contains(s.el));if(!u||!u.geo)return;
  const ur=u.el.getBoundingClientRect(),sr=s.el.getBoundingClientRect(),dx=(sr.left+sr.width/2)-(ur.left+ur.width/2),dy=(sr.top+sr.height/2)-(ur.top+ur.height/2);
  const gap=s.next!=null?s.next-s.t:1.2,last=!c.spans.some(o=>o.t>s.t);
  if(c.shot==='dolly'){if(last)c.revealAt=Math.max(s.t+.55,(c.end||s.t+2)-1.0);return}
  if(c.shot==='open'){if(!c.opened){c.opened=true;c.revealed=true;const z=1/(c.z||1),dur=Math.max(1400,Math.min(3200,((c.end||0)-s.t)*1000*.7));
    for(const q of c.P)camAnim(c,q.cam,[{translate:camCur(q.cam,'translate'),scale:camCur(q.cam,'scale')},{translate:'0px 0px',scale:z.toFixed(3)}],{duration:dur,easing:'cubic-bezier(.33,0,.15,1)'})}return}
  if(c.shot==='crane'){camFollowTo(c,c.P[0].scr.w/2,u.geo.y+dy,false,last?0:gap,gap)}
  else camFollowTo(c,u.geo.x+dx,u.geo.y+dy,false,last?0:gap,gap);
  if(last)c.revealAt=Math.max(s.t+.55,(c.end||s.t+2)-1.0);
}
// pull back to show the whole line (a zoom-out, so it's free on memory)
function camReveal(c){
  if(!c||!c.follow||c.revealed)return;c.revealed=true;const z=1/(c.z||1);
  for(const q of c.P)camAnim(c,q.cam,[{translate:camCur(q.cam,'translate'),scale:camCur(q.cam,'scale')},{translate:'0px 0px',scale:z.toFixed(3)}],{duration:900,easing:EASE});
}
function journey(){return camEff()==='follow'&&camOn()}
// ---- stream: each line pops up below the last, the camera moves down, older lines slide up and off the top ----
function streamOn(){return camEff()==='stream'&&camOn()}
const ST={live:[],lastIdx:-9};
function streamClear(){const L=ST.live;ST.live=[];ST.path=null;ST.cam=null;for(const o of L){o.noCanvas=true;retire(o)}}
function streamKeep(c){
  const i=S.idx,L=S.lines[i];
  if(c.isTitle||!c.end||!L||!L.text||ST.lastIdx!==i-1||!c.path){streamClear();ST.lastIdx=i;return false}
  ST.lastIdx=i;ST.live.push(c);return true;
}
const PATH_AIM={right:[.4,.52],down:[.42,.4],diag:[.42,.42],vert:[.5,.38],wave:[.42,.5],crescendo:[.42,.56],rise:[.42,.58],slam:[.5,.5],arc:[.5,.5]};
function pathCamTo(x,y,dur,ease){
  ST.cam={x,y};const all=ST.live.concat(S.cur?[S.cur]:[],ST.pending?[ST.pending]:[]);
  for(const c of all)for(const q of c.P){if(q.pa){try{q.pa.commitStyles()}catch(e){}q.pa.cancel()}
    const o=c.o||{x:0,y:0},from=getComputedStyle(q.exit).translate,to=`${(o.x-x).toFixed(1)}px ${(o.y-y).toFixed(1)}px`;q.exit.style.translate=to;
    q.pa=dur?q.exit.animate([{translate:from==='none'?'0px 0px':from},{translate:to}],{duration:dur,easing:ease||'cubic-bezier(.33,0,.2,1)'}):null}
  // words far from the camera don't render at all, so no line ever turns into a giant texture
  {const q0=all[0]&&all[0].P[0];if(q0){const W0=q0.scr.w,H0=q0.scr.h;
    for(const c of all)for(const u of c.U){if(!u.geo)continue;const o=c.o||{x:0,y:0},r=u.geo.fs*2.5,sx=u.geo.x+o.x-x,sy=u.geo.y+o.y-y;
      const far=sx+r<-W0*.5||sx-r>W0*1.5||sy+r<-H0*.5||sy-r>H0*1.5;const d=far?'none':'';if(u.el.style.display!==d)u.el.style.display=d}}}
  // drop lines that have run well off screen
  const W0=S.cur&&S.cur.P[0]?S.cur.P[0].scr.w:1920,H0=S.cur&&S.cur.P[0]?S.cur.P[0].scr.h:1080;
  ST.live=ST.live.filter((o,k)=>{const b=o.bbox,far=!b||b.x1<x-W0*.6||b.x0>x+W0*1.6||b.y1<y-H0*.6||b.y0>y+H0*1.6;
    if(far||ST.live.length-k>6){o.g.style.transition='opacity .8s ease';o.g.style.opacity=0;later(()=>o.g.remove(),850);return false}return true});
}
function pathAim(c,u){const q=c.P[0],W=q.scr.w,H=q.scr.h;
  const o=c.o||{x:0,y:0};if(c.wheel)return[c.wheel.cx+o.x-W*.5,c.wheel.cy+o.y-H*.55];
  const a=PATH_AIM[c.phase]||[.45,.45];return[u.geo.x+o.x-W*a[0],u.geo.y+o.y-H*a[1]]}
function pathArrange(C){
  const pl=S.pathLine;S.pathLine=null;C.path=true;C.phase=pl.phase;C.wheel=pl.wheel;C.o={x:pl.ox,y:pl.oy};ST.lastIdx=S.idx;
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const u of C.U){if(!u.geo)continue;const r=u.geo.fs*3;x0=Math.min(x0,u.geo.x-r);x1=Math.max(x1,u.geo.x+r);y0=Math.min(y0,u.geo.y-r);y1=Math.max(y1,u.geo.y+r)}
  C.bbox={x0:x0+C.o.x,y0:y0+C.o.y,x1:x1+C.o.x,y1:y1+C.o.y};
  if(C.wheel)for(const q of C.P){q.cam.style.transformOrigin=`${C.wheel.cx.toFixed(1)}px ${C.wheel.cy.toFixed(1)}px`;q.cam.style.animation='none'}
  const first=C.U.filter(u=>u.geo&&!u.deco).sort((a,b)=>a.t-b.t)[0];if(!first)return;
  const [tx,ty]=pathAim(C,first),fresh=!ST.cam||!ST.live.length;
  if(fresh){ST.pending=C;pathCamTo(tx,ty,0);ST.pending=null;return}
  for(const q of C.P)q.exit.style.translate=`${(C.o.x-ST.cam.x).toFixed(1)}px ${(C.o.y-ST.cam.y).toFixed(1)}px`;
  ST.pending=C;pathCamTo(tx,ty,650);ST.pending=null;
  // older lines dim a little as the path moves on
  const n=ST.live.length;ST.live.forEach((o,k)=>{const age=n-k;o.g.style.transition='opacity .7s';o.g.style.opacity=age===1?.6:age===2?.38:.22});
}
function pathWord(c,s){
  if(c!==S.cur||!s||!s.el)return;const u=c.U.find(q=>q.el===s.el||q.el.contains(s.el));if(!u||!u.geo)return;
  const gap=s.next!=null?s.next-s.t:.8,dur=c.phase==='slam'?190:Math.round(Math.max(280,Math.min(620,gap*800)));
  if(c.wheel&&u.theta!=null){for(const q of c.P){if(q.wa){try{q.wa.commitStyles()}catch(e){}q.wa.cancel()}
      const from=getComputedStyle(q.cam).rotate,to=`${(-(u.theta+90)).toFixed(2)}deg`;q.cam.style.rotate=to;
      q.wa=q.cam.animate([{rotate:from==='none'?'0deg':from},{rotate:to}],{duration:dur,easing:'cubic-bezier(.33,0,.2,1)'})}return}
  const [tx,ty]=pathAim(c,u);pathCamTo(tx,ty,dur,c.phase==='slam'?'cubic-bezier(.12,.9,.2,1)':null);
}
// ---- song canvas: lines stay where they were written, the camera travels to the next one ----
const CV={live:[],cam:{x:0,y:0},dir:null,n:0,limit:0,lastIdx:-9};
function canvasClear(){for(const o of CV.live){o.c.bg=false;o.c.noCanvas=true;retire(o.c)}CV.live=[];CV.cam={x:0,y:0};CV.dir=null;CV.n=0;S.canvasMove=null}
// ---- letter dive: the camera flies through the hole of a letter (O, A, R, e...) into the next line ----
const DIVE_CH=/[OoAaRrPpBbDdQqegG04689@&]/;
function counterOf(span,ch){ // find the enclosed hole of a glyph by drawing it and flood-filling from the outside
  const cs=getComputedStyle(span),w=span.offsetWidth,h=span.offsetHeight;if(w<4||h<4)return null;
  const k=Math.min(4,140/h),W=Math.ceil(w*k)+8,H=Math.ceil(h*k)+8,cv=document.createElement('canvas');cv.width=W;cv.height=H;
  const x=cv.getContext('2d',{willReadFrequently:true});x.font=`${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize)*k}px ${cs.fontFamily}`;
  const t=cs.textTransform==='uppercase'?ch.toUpperCase():cs.textTransform==='lowercase'?ch.toLowerCase():ch;
  const m=x.measureText(t);x.fillStyle='#000';x.textBaseline='alphabetic';x.fillText(t,4,4+m.fontBoundingBoxAscent);
  const a=x.getImageData(0,0,W,H).data,N=W*H,lab=new Int32Array(N);for(let i=0;i<N;i++)lab[i]=a[i*4+3]>110?-1:0;
  const fill=(s0,id)=>{const st=[s0];lab[s0]=id;let n=0,sx=0,sy=0,x0=1e9,y0=1e9,x1=-1,y1=-1;while(st.length){const p=st.pop(),px=p%W,py=(p/W)|0;n++;sx+=px;sy+=py;if(px<x0)x0=px;if(px>x1)x1=px;if(py<y0)y0=py;if(py>y1)y1=py;
    for(const q of [px>0?p-1:-1,px<W-1?p+1:-1,py>0?p-W:-1,py<H-1?p+W:-1])if(q>=0&&lab[q]===0){lab[q]=id;st.push(q)}}return{n,sx,sy,bw:x1-x0+1,bh:y1-y0+1}};
  fill(0,1);let best=null,id=2;
  for(let i=0;i<N;i++)if(lab[i]===0){const r=fill(i,id++);if(r.n>40&&(!best||r.n>best.n))best=r}
  if(!best)return null;
  // only round, roomy holes: a sliver like A's triangle leaves the letter's ink filling the screen (a white flash)
  const round=best.n/(best.bw*best.bh),aspect=Math.min(best.bw,best.bh)/Math.max(best.bw,best.bh);
  if(round<.6||aspect<.45)return null;
  return{fx:(best.sx/best.n-4)/k/w,fy:(best.sy/best.n-4)/k/h,r:Math.min(best.bw,best.bh)*.45/k};
}
function diveMaybe(c){try{return diveTry(c)}catch(e){return false}}
function diveTry(c){
  const L=S.lines[S.idx];if(!L||!L.text||c.isTitle||!c.end||S.low||!c.P||!c.P[0])return false;
  if(!S.diveAll){
    // only at a real moment: a new section starting, or a breath before the line; never twice close together
    const prev=S.lines[S.idx-1],secK=x=>x&&x.sec?x.sec.type+x.sec.num:'';
    const newSec=prev&&L.sec&&secK(L)!==secK(prev),intoBig=L.sec&&(L.sec.type==='chorus'||L.sec.type==='bridge'),breath=prev&&L.t-prev.t>=2.6;
    if(!(newSec&&intoBig)&&!(breath&&!L.sec))return false;
    if(S.lastDiveT!=null&&Math.abs(L.t-S.lastDiveT)<45)return false;
    if(hashStr(L.text+'|dive'+S.idx)%100>=60)return false}
  const st=stage.getBoundingClientRect(),cands=[];
  for(const u of c.U){if(u.deco||!u.geo||!u.on||u.el.classList.contains('ghost')||u.el.style.visibility==='hidden')continue;cands.push(u)}
  cands.sort((a,b)=>b.geo.fs-a.geo.fs);
  for(const u of cands.slice(0,4)){
    const full=u.el.textContent,pos=[];for(let j=0;j<full.length&&pos.length<6;j++)if(DIVE_CH.test(full[j]))pos.push(j);
    for(const gp of pos){
      const walker=document.createTreeWalker(u.el,NodeFilter.SHOW_TEXT);let tn,acc=0,j=-1;
      while((tn=walker.nextNode())){const n=tn.nodeValue.length;if(gp<acc+n){j=gp-acc;break}acc+=n}
      if(!tn||j<0)continue;const ch=tn.nodeValue[j];{
        const sp=document.createElement('span');sp.style.display='inline-block';const after=j?tn.splitText(j):tn;if(after.nodeValue.length>1)after.splitText(1);after.parentNode.insertBefore(sp,after);sp.appendChild(after);
        const co=counterOf(sp,ch),R=sp.getBoundingClientRect(),ratio=R.width/Math.max(1,sp.offsetWidth);
        if(!co||co.r*ratio<(S.diveAll?5:12)||R.right<st.left||R.left>st.right||R.bottom<st.top||R.top>st.bottom){sp.replaceWith(...sp.childNodes);u.el.normalize();continue}
        const cx=R.left-st.left+co.fx*R.width,cy=R.top-st.top+co.fy*R.height,r0=co.r*ratio;
        const far=Math.max(Math.hypot(cx,cy),Math.hypot(st.width-cx,cy),Math.hypot(cx,st.height-cy),Math.hypot(st.width-cx,st.height-cy));
        const Z=Math.min(140,far/r0*2.2);if(Z<4){sp.replaceWith(...sp.childNodes);u.el.normalize();continue}
        return diveRun(c,u,sp,co,{cx,cy,r0,Z});
      }}
  }
  return false;
}
function diveRun(c,u,sp,co,d){
  // the whole line flies toward the camera around the hole (words rush past), the letter carries on through
  const dur=1000,ease='cubic-bezier(.4,0,.2,1)',K=10,E=Math.min(6,d.Z),sc=[],ex=[],lt=[];
  for(let k=0;k<=K;k++){const z=Math.pow(d.Z,k/K),e=Math.min(E,z);sc.push(z);ex.push(e);lt.push(z/e)}
  c.g.style.zIndex=4;
  for(const q of c.P){q.exit.style.transformOrigin=`${(d.cx-q.scr.x).toFixed(1)}px ${(d.cy-q.scr.y).toFixed(1)}px`;
    q.exit.animate(ex.map((e,k)=>({transform:`scale(${e.toFixed(3)})`,offset:k/K})),{duration:dur,easing:ease,fill:'forwards'})}
  for(const o of c.U)if(o!==u)o.el.animate([{opacity:getComputedStyle(o.el).opacity},{opacity:1,offset:.3},{opacity:0,offset:.68},{opacity:0}],{duration:dur,easing:ease,fill:'forwards'});
  // the hole letter's own word flies with the line too; only the letter keeps going
  const fade=[{opacity:1},{opacity:1,offset:.3},{opacity:0,offset:.68},{opacity:0}];
  for(const n of [sp.previousSibling,sp.nextSibling])if(n&&n.nodeType===3&&n.nodeValue){const w=document.createElement('span');n.replaceWith(w);w.appendChild(n);w.animate(fade,{duration:dur,easing:ease,fill:'forwards'})}
  for(const w of u.el.querySelectorAll('.ws,.l'))if(!w.contains(sp))w.animate(fade,{duration:dur,easing:ease,fill:'forwards'});
  sp.style.transformOrigin=`${(co.fx*100).toFixed(2)}% ${(co.fy*100).toFixed(2)}%`;
  sp.animate(lt.map((s,k)=>({transform:`scale(${s.toFixed(3)})`,opacity:k/K>.8?Math.max(0,1-(k/K-.8)*5):1,offset:k/K})),{duration:dur,easing:ease,fill:'forwards'});
  S.dive={...d,sc,dur,ease,at:performance.now(),idx:S.idx};S.lastDiveT=(S.lines[S.idx]||{}).t;
  later(()=>{c.g.style.transition='opacity .3s';c.g.style.opacity=0;later(()=>c.g.remove(),320)},dur);
  return true;
}
function lineRects(c){ // where this line's words actually sit on each screen right now
  return c.P.map(q=>{const br=q.exit.parentNode.getBoundingClientRect();let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
    for(const u of c.U){if(!u.geo||u.el.classList.contains('ghost')||u.el.style.visibility==='hidden')continue;const r=u.el.getBoundingClientRect();if(!r.width)continue;
      x0=Math.min(x0,r.left-br.left);y0=Math.min(y0,r.top-br.top);x1=Math.max(x1,r.right-br.left);y1=Math.max(y1,r.bottom-br.top)}
    return x1>x0?{x0,y0,x1,y1}:null})}
function canvasKeep(c){
  const i=S.idx,L=S.lines[i],prev=S.lines[i-1];
  const secK=x=>x&&x.sec?x.sec.type+x.sec.num:'';
  const clear=c.isTitle||!c.end||!L||!L.text||!prev||CV.lastIdx!==i-1||L.t-prev.t>4.2||secK(L)!==secK(prev)||CV.n>=CV.limit||S.low;
  if(clear){canvasClear();CV.lastIdx=i;CV.n=0;CV.limit=2+hashStr((L&&L.text||'')+'|cv')%4;return false}
  // park this line where it is in the world; the camera then travels to the next spot
  if(!CV.live.find(o=>o.c===c))CV.live.push({c,x:CV.cam.x,y:CV.cam.y,rects:lineRects(c),tx:0,ty:0,s:1});
  c.bg=true;
  const dirs=[[1,0],[0,1],[-1,0],[.8,.8],[-.8,.8],[.8,-.8],[0,-1]],h=hashStr(L.text+'|dir'+i);
  let d=dirs[h%dirs.length];if(CV.dir&&d[0]===-CV.dir[0]&&d[1]===-CV.dir[1])d=dirs[(h+1)%dirs.length];CV.dir=d;
  const from={...CV.cam},to={x:CV.cam.x+d[0]*.8,y:CV.cam.y+d[1]*.72};CV.cam=to;CV.n++;CV.lastIdx=i;
  S.canvasMove={from,to};
  while(CV.live.length>2){const o=CV.live.shift();o.c.g.style.transition='opacity .8s ease';o.c.g.style.opacity=0;later(()=>o.c.g.remove(),850)}
  return true;
}
// once the new line exists: older lines shrink, fade with age and get pushed clear of it
function canvasArrange(C){
  const m=S.canvasMove;S.canvasMove=null;if(!m)return;
  for(const q of C.P){const a=`${((m.to.x-m.from.x)*q.scr.w).toFixed(1)}px ${((m.to.y-m.from.y)*q.scr.h).toFixed(1)}px`;q.exit.animate([{translate:a},{translate:'0px 0px'}],{duration:750,easing:EASE})}
  const n=CV.live.length;
  CV.live.forEach((o,k)=>{const age=n-k,op=age===1?.22:.08,sc=age===1?.62:.45;
    o.c.g.style.transition='opacity .8s ease';o.c.g.style.opacity=op;
    C.P.forEach((q,qi)=>{const pq=o.c.P[qi];if(!pq)return;const W=q.scr.w,H=q.scr.h,r=o.rects[qi];
      // new line's footprint (layout spot, before any zoom), padded
      let nx0=1e9,ny0=1e9,nx1=-1e9,ny1=-1e9;
      for(const u of C.U){if(!u.geo||u.el.classList.contains('ghost'))continue;const w=u.el.offsetWidth*.5,hh=u.el.offsetHeight*.5;
        nx0=Math.min(nx0,u.geo.x-w);nx1=Math.max(nx1,u.geo.x+w);ny0=Math.min(ny0,u.geo.y-hh);ny1=Math.max(ny1,u.geo.y+hh)}
      const pad=Math.min(W,H)*.05;nx0-=pad;ny0-=pad;nx1+=pad;ny1+=pad;
      let tx=(o.x-CV.cam.x)*W,ty=(o.y-CV.cam.y)*H;
      if(r){const cx=(r.x0+r.x1)/2,cy=(r.y0+r.y1)/2,hw=(r.x1-r.x0)/2*sc,hh=(r.y1-r.y0)/2*sc;
        pq.exit.style.transformOrigin=`${cx.toFixed(1)}px ${cy.toFixed(1)}px`;
        // push away from the new line until the shrunken old line no longer overlaps it
        let dx=cx+tx-(nx0+nx1)/2,dy=cy+ty-(ny0+ny1)/2;const L=Math.hypot(dx,dy)||1;dx/=L;dy/=L;
        if(Math.abs(dx)<.15&&Math.abs(dy)<.15){dx=CV.dir?-CV.dir[0]:1;dy=CV.dir?-CV.dir[1]:0}
        for(let t=0;t<40;t++){const X=cx+tx,Y=cy+ty;if(X+hw<nx0||X-hw>nx1||Y+hh<ny0||Y-hh>ny1)break;tx+=dx*W*.03;ty+=dy*H*.03}
        // older lines also stay clear of the newer parked ones
        if(age>1){const nb=CV.live[k+1];if(nb&&nb.place&&nb.place[qi]){const b=nb.place[qi];
          for(let t=0;t<30;t++){const X=cx+tx,Y=cy+ty;if(X+hw<b.x0||X-hw>b.x1||Y+hh<b.y0||Y-hh>b.y1)break;tx+=dx*W*.03;ty+=dy*H*.03}}}
        (o.place=o.place||[])[qi]={x0:cx+tx-hw,x1:cx+tx+hw,y0:cy+ty-hh,y1:cy+ty+hh}}
      const cs=getComputedStyle(pq.exit),fromT=cs.translate==='none'?'0px 0px':cs.translate,fromS=cs.scale==='none'?'1':cs.scale;
      if(pq.cv){try{pq.cv.commitStyles()}catch(e){}pq.cv.cancel()}
      const toT=`${tx.toFixed(1)}px ${ty.toFixed(1)}px`;pq.exit.style.translate=toT;pq.exit.style.scale=String(sc);
      pq.cv=pq.exit.animate([{translate:fromT,scale:fromS},{translate:toT,scale:String(sc)}],{duration:750,easing:EASE})})});
}
// follow: a small look toward each word as it's sung
function camWord(s){
  if(!camOn()||!s||!s.el)return;const now=performance.now();if(now<160||now-CAM.lastNudge<140)return;CAM.lastNudge=now;
  const k=camK();for(const {cam,scr} of camCams()){if(!cam.contains(s.el))continue;
    const r=s.el.getBoundingClientRect(),b=cam.parentNode.getBoundingClientRect(),cx=r.left+r.width/2-b.left,cy=r.top+r.height/2-b.top;
    const dx=(scr.w/2-cx)*.07*k,dy=(scr.h/2-cy)*.07*k;
    CAM.pulse&&CAM.pulse.playState==='running'&&CAM.pulse.cancel();
    CAM.pulse=cam.animate([{translate:'0px 0px',scale:'1'},{translate:`${dx.toFixed(1)}px ${dy.toFixed(1)}px`,scale:`${1+.03*k}`,offset:.35},{translate:'0px 0px',scale:'1'}],{duration:460,easing:'cubic-bezier(.25,.8,.3,1)'})}
}
// held words ("loooove", "nooo", "yeahhh"): the word starts squeezed and stretches out over the time it's sung
const HELD=/(\p{L})\1{2,}/iu;
function stretchWord(s,p){
  if(S.low||!s.el||!HELD.test(s.w||''))return;
  const end=s.next&&s.next>s.t?s.next:s.t+1.2,d=Math.max(.35,Math.min(2.6,end-Math.max(p,s.t)));
  const k=Math.min(1,(s.w.match(HELD)[0].length-2)/4);   // more repeated letters, more stretch
  const sx=(.78-.18*k).toFixed(2);
  try{s.el.style.transformOrigin='50% 60%';s.el.animate([{scale:`${sx} 1.06`},{scale:'1.04 .98',offset:.82},{scale:'1 1'}],{duration:d*1000,easing:'cubic-bezier(.3,.1,.3,1)'})}catch(e){}}
function wordFx(s,p){
  try{stretchWord(s,p)}catch(e){}
  if(S.low||!S.react)return;
  const w=(s.w||'').toLowerCase().replace(/[^\p{L}']/gu,''),el=s.el,R=S.react;
  let kind=null;for(const [re,k] of WORD_FX)if(re.test(w)){kind=k;break}
  const hold=s.next!=null?Math.max(0,s.next-s.t):0;
  const A=(kf,o)=>el.animate(kf,Object.assign({easing:'cubic-bezier(.2,.8,.3,1)'},o));
  switch(kind){
    case'fall':A([{translate:'0 -.7em',rotate:'-6deg'},{translate:'0 .12em',rotate:'3deg',offset:.7},{translate:'0 0',rotate:'0deg'}],{duration:700,easing:'cubic-bezier(.5,0,.5,1.4)'});return;
    case'rise':A([{translate:'0 .6em',opacity:.3},{translate:'0 -.08em',opacity:1,offset:.7},{translate:'0 0'}],{duration:1100});return;
    case'spin':A([{rotate:'-360deg',scale:.6},{rotate:'0deg',scale:1}],{duration:800});return;
    case'shake':A([{translate:'0 0'},{translate:'-.05em .02em'},{translate:'.05em -.02em'},{translate:'-.04em 0'},{translate:'.04em .02em'},{translate:'-.02em 0'},{translate:'0 0'}],{duration:450,iterations:2,easing:'linear'});return;
    case'boom':A([{scale:2.1,opacity:.2},{scale:.92,opacity:1,offset:.55},{scale:1}],{duration:650});if(S.flashes!==false){const r=el.getBoundingClientRect();impactFlash(r.left+r.width/2,r.top+r.height/2)}return;
    case'small':A([{scale:1},{scale:.78,opacity:.75}],{duration:600,fill:'forwards'});return;
    case'big':A([{scale:1.55},{scale:1}],{duration:700,easing:'cubic-bezier(.2,1.4,.4,1)'});return;
    case'fade':A([{opacity:1},{opacity:.35}],{duration:Math.max(900,hold*1000),fill:'forwards',easing:'ease-in'});return;
    case'stretch':A([{scale:'1.7 1'},{scale:'1 1'}],{duration:Math.max(700,hold*900),easing:'cubic-bezier(.2,.9,.3,1)'});return;
    case'pulse':A([{scale:1},{scale:1.18},{scale:1},{scale:1.12},{scale:1}],{duration:900,easing:'ease-in-out'});return;
  }
  // held note: the word swells for as long as it's sung
  if(hold>.75){A([{scale:1},{scale:1+Math.min(.16,hold*.05)*R+.03}],{duration:hold*1000,easing:'cubic-bezier(.3,0,.3,1)',fill:'forwards'});return}
  // belted words land bigger
  const v=AU.mid||0;if(v>.72)A([{scale:1+.22*R*(v-.6)/.4},{scale:1}],{duration:320});
}
function impactFlash(x,y){
  const L=$('light');if(!L)return;L.style.transform=`translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
  if(S.flashes!==false){S.fxAnim=true;const a=L.animate([{opacity:1,scale:.4},{opacity:+(S.fxBase||.25),scale:1.3}],{duration:650,easing:'cubic-bezier(.1,.8,.3,1)'});a.onfinish=()=>{S.fxAnim=false;L.style.opacity=S.fxBase||.25}}
  for(const u of liveUnits())if(!u.kf)u.el.animate([{scale:1.05},{scale:1}],{duration:180})
}
function runFx(now){
  const R=S.low?Math.min(S.react,.25):Math.max(S.react,AU.ev.kick?.01:0),L=$('light');
  if(!R||!S.playing||S.clockMode){if(S.fxOn){S.fxOn=false;L.style.opacity=0;}return}
  S.fxOn=true;
  if(S.cur&&(S.cur!==S.fxLine||now-(S.fxAimT||0)>700)&&now-(S.fxAimT||0)>250){S.fxLine=S.cur;S.fxAimT=now;aimLight()}   // follow the words as they land
  const ev=AU.ev;
  // base glow: bass breathes it, heavy/distorted sections push it brighter
  const heat=Math.min(1,AU.dist*1.6);
  const scf=sceneOf(),chorusBoost=S.lineCtx&&S.lineCtx.chorus?.12:0,brk=S.cur&&S.cur.isBreak?-.05:0,lm=scf?scf.light:1;
  // 'Light bursts + swells' off: the light stays steady (no bass breathing, kick swells or bursts)
  const base=S.flashes===false?Math.max(.06,.18*lm).toFixed(2):Math.min(1,Math.max(.06,(.18+AU.low*AU.low*.35*R+heat*.3*R+chorusBoost*R+brk)*lm)).toFixed(2);
  if(base!==S.fxBase){S.fxBase=base;if(!S.fxAnim)L.style.opacity=base}
  // bg also lifts a little with bass/heat
  const bg=Math.min(1,(.42+AU.low*.25*R+heat*.2*R)*(scf?scf.bg:1)).toFixed(2);if(bg!==S.fxBg){S.fxBg=bg;}
  const pulse=(peak,dur)=>{S.fxAnim=true;const a=L.animate([{opacity:Math.min(1,peak)},{opacity:+S.fxBase}],{duration:dur,easing:'cubic-bezier(.2,.7,.3,1)'});a.onfinish=()=>{S.fxAnim=false;L.style.opacity=S.fxBase}};
  if(ev.kick){const k=ev.kick;ev.kick=0;if(S.flashes!==false)pulse(+S.fxBase+.42*k,260);
    }
  if(ev.hat)ev.hat=0;   // (hi-hat glint removed: it strobed a white shadow on the sung word)
  if(ev.drop){ev.drop=0;if(S.flashes){S.fxAnim=true;
      const a=L.animate([{opacity:1,scale:1.9},{opacity:+S.fxBase,scale:1}],{duration:900,easing:'cubic-bezier(.15,.8,.25,1)'});a.onfinish=()=>{S.fxAnim=false;L.style.opacity=S.fxBase}}
    linePulse([{scale:1+.07*R},{scale:1}],{duration:420,easing:'cubic-bezier(.2,1.4,.4,1)'})}
  // heavy sections: slow shimmering swell instead of flicker
  if(heat>.3&&S.flashes&&!S.fxAnim&&now-(S.fxSwT||0)>520){S.fxSwT=now;pulse(Math.min(1,+S.fxBase+.3*R*heat),500)}
  if(now-(S.fxGlowT||0)>350){S.fxGlowT=now;const g=((Math.round((.08+AU.vocal*.22*R)/.04)*.04)*(opts.glowScale??100)/100).toFixed(2);if(g!==S.fxGlow){S.fxGlow=g;stage.style.setProperty('--glow',g+'em')}}
}
 root.appendChild(meas);
 function tick(p,now,settle){
   const c=S.cur;if(!c)return;
  if(c.mg){mgTick(p,now);return}
  const kickNow=S.moodOn&&now-AU.lastKick<40;
  // no two lines on top of each other: when the new words are due (and every 100 ms after), anything left over where they land clears quickly
  if(!S.tracking&&(!c.handed||now-(c.lastClash||0)>(now-(c.handT||0)<700?0:100))){let due=false;for(const u of c.U){if(u.lead==null)u.lead=entryLead(u);if(!u.deco&&(u.on||p+u.lead>=u.t)){due=true;break}}
    if(due){const first=!c.handed;if(first)c.handT=now;c.handed=true;c.lastClash=now;try{if(clearClashes(c,first)&&first)c.holdUntil=now+130}catch(e){}}}
  const held=c.holdUntil&&now<c.holdUntil;
  for(const u of c.U){if(u.lead==null)u.lead=entryLead(u);const on=!(held&&!u.on)&&(p+u.lead>=u.t||(kickNow&&!u.on&&u.t-p<.12+u.lead&&u.t-p>0));if(on!==u.on){u.on=on;
    if(on&&u.kf){u.el.style.opacity=u.op;u.el.classList.add('on');const a=u.el.animate(u.kf,{duration:u.kfDur,fill:'forwards'});
      a.onfinish=()=>{u.el.style.transform=u.final;a.cancel()};
      if(!settle&&u.impact&&!c.flashed){c.flashed=true;later(()=>impactFlash(u.impact.x,u.impact.y),u.impact.at)}
      continue}
    u.el.style.transform=on?u.final:u.from;u.el.style.opacity=on?u.op:0;u.el.classList.toggle('on',on)}}
  if(c.follow&&c.revealAt&&p>=c.revealAt)camReveal(c);
  let hot=null;for(const s of c.spans){const on=p>=s.t,vis=p+.12>=s.t;
    if(on&&settle)s.fired=true;if(on&&!s.fired&&!c.noHot&&!settle){s.fired=true;wordFx(s,p);if(c.follow)camFollowWord(c,s);else if(c.path)pathWord(c,s);else if(S.camMode==='tiktok'||S.camMode==='subtle')camWord(s)}
    s.el.classList.toggle('on',vis);if(on&&(!hot||s.t>=hot.t))hot=s}
  if(hot!==c.hot){c.hot&&c.hot.el.classList.remove('hot');hot&&hot.el.classList.add('hot');c.hot=hot}
}
  // 相机和文字动画分层。相机只按歌词时间采样；暂停、慢放都不会改变落点。
 // 方向序列仅用于一镜到底。
 const sides={right:[1,0],down:[0,1],left:[-1,0],up:[0,-1]};
 const path=['right','down','left','down','right','up','right','down','left','up'];
 const routeSeed=hashStr(S.title+'|'+ctx.seed);
 const unit=t=>Math.max(0,Math.min(1,t));
 function resetPlane(){
   plane.style.transform='';plane.style.opacity='';sub.style.opacity='';beat.style.transform='';S.beatTransform='';root.dataset.phase='sing';
 }
 function placeScene(translated,display){
   S.usable=usableH(!!(translated||!info.hidden));
   const w=W,h=S.usable;
   const z=Math.min(S.tracking&&!ctx.staticMode?140:100,opts.zoom)/100;
   S.scene={x:w*(1-z)/2,y:h*(1-z)/2,w:w*z,h:h*z};
   S.fontScale=Math.min(2,Math.max(.4,opts.fontScale*(display.lyricsFontScale||1)));
 }
 // 海报也在自己的安全区里排版，不让横幅、跑马灯使用整个屏幕侵占旧句。
 function posterShow(...args){
   const b=S.scene,k=Math.min(1.08,Math.pow(S.fontScale,.85));
   const box={x:b.x+b.w*(1-k)/2,y:b.y+b.h*(1-k)/2,w:b.w*k,h:b.h*k};
   const c=inScreen(box,()=>mgShow(...args));
   Object.assign(c.g.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});
   if(S.tracking)c.shot.floor=null;
   return c;
 }
 function sizeUnits(units){
   for(const u of units){u.fs*=S.fontScale;if(u.fs0)u.fs0*=S.fontScale}
   return units;
 }
 // 勾选版：把被取消的构图、海报、进场从当前这行的选池里换掉；默认全选时完全不介入。
 function layoutPick(words,ctx){
   if(opts.preview)return S.layout;const fits=layoutFilter(words),L=layoutPickCore(words,ctx,fits),A=S.pick;
   if(!A||COMPS[S.layout]||MGLAY[S.layout])return L;
   const poster=!!MGLAY[L],allowed=poster?A.mgs:A.comps;
   if(!allowed||allowed.has(L)||A.mgs?.size===0&&A.comps?.size===0)return L;
   let list=[...allowed].filter(fits);
   if(!list.length&&S.layout==='auto'){
     const other=poster?A.comps:A.mgs;
     list=[...(other??Object.keys(poster?COMPS:MGLAY))].filter(fits);
   }
   const h=hashStr((ctx.text||words.join(' '))+'|'+(ctx.i||0)+'|pick');
   return list.length?list[h%list.length]:'flow';
 }
 function pickTheme(){
   if(opts.preview&&THEMES[opts.enter])return opts.enter;const th=pickThemeCore(),A=S.pick;
   if(!A||!A.trans||A.trans.has(th))return th;
   const list=[...A.trans].filter(t=>THEMES[t]&&t!=='glitch');
   return list.length?list[hashStr((S.lineCtx&&S.lineCtx.text)||S.title||'pick')%list.length]:th;
 }
 const COLOR=/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i,colorOf=v=>COLOR.test(String(v||'').trim())?String(v).trim():'';
 const inset=()=>Math.max(0,Math.min(.3,(opts.bottomInset||0)/100));
 function usableH(withText){
   return H*(withText?.865:1)*(1-inset());
 }

  // 同一个世界坐标系，逐句添加排版。按留影时长回收旧句 DOM，不为整首歌分配巨幅纹理。
 let track=null;
 // 相机位移再用指数平滑跟一次目标，和第一版一样：换词的落点不变，只是不再逐帧硬切。
 // 平滑度 0–100：50 为默认（与旧行为一致），越高越慢越柔，0 直接吸附到目标。
 const smoothK=()=>{const s=Number.isFinite(+opts.smooth)?+opts.smooth:50;return s<=0?0:8*Math.pow(2,(50-s)/25)};
 let smooth=null;
 const mix=(a,b,u)=>a+(b-a)*u;
 function ease(v){const t=unit(v);return t*t*(3-2*t)}
 function resetTrack(){
   track=null;smooth=null;plane.style.transformOrigin='';rig.style.transform='';rig.style.removeProperty('--reserve');
   memory.style.cssText='';delete root.dataset.targets;
 }
 // 按歌词秒数衰减：暂停、拖动进度或改设置后第一帧直接落在目标上，不会拖出残影。
 function glide(t,dt){
   if(!smooth)return smooth={x:t.x,y:t.y,z:t.z,angle:t.angle,view:t.view};
   if(!(dt>0))return smooth;
   const k=smoothK();if(k<=0){smooth.x=t.x;smooth.y=t.y;smooth.z=t.z;smooth.angle=t.angle;smooth.view=t.view;return smooth}
   // 位移越大追得越紧：小跳保持柔和拖尾，跨屏大跳不会一直落在后面。
   const far=Math.min(2.2,Math.hypot(t.x-smooth.x,t.y-smooth.y)/(.35*W));
   const a=1-Math.exp(-k*(1+far)*Math.min(.12,dt));
   smooth.x+=(t.x-smooth.x)*a;smooth.y+=(t.y-smooth.y)*a;smooth.z+=(t.z-smooth.z)*a;
   smooth.angle+=(t.angle-smooth.angle)*a;smooth.view+=(t.view-smooth.view)*a;
   if(Math.abs(t.x-smooth.x)<.05&&Math.abs(t.y-smooth.y)<.05)smooth.x=t.x,smooth.y=t.y;
   return smooth;
 }
 function trackClock(index){
   const l=S.lines[S.idx],next=S.lines[l?.next];
   if(l&&position>=l.t){
     // Folia 有时提前报下一句，或在尾音报 -1。按真正的起唱时间接镜，跳过空白行。
     if(next&&position<next.t&&(S.long||position<l.end+.48))return S.idx;
     if(next&&position>=next.t&&(index<=l.next||position<S.lines[index]?.t))return l.next;
     if(!next&&index<0&&position<l.end)return S.idx;
   }
   return S.lines[index]?.t>position?-1:index;
 }
 // 只在换句/重新排版时读布局。offset 是入场、鼓点、相机缩放之前的局部坐标。
 // 一整行可能只有一个 .u，不能拿这个大盒子的中心代替其中每个词的位置。
 function anchors(c){
   const a=[];
   function addPoint(t,x,y,w,h,rad,el,index){
     const co=Math.abs(Math.cos(rad)),si=Math.abs(Math.sin(rad));
     if(Number.isFinite(t+x+y+w+h+rad))a.push({t,x,y,rad,el,index,w:w*co+h*si,h:w*si+h*co});
   }
   if(c.mg){
     const left=c.g.offsetLeft,top=c.g.offsetTop;
     for(const it of c.shot.items){
       if(it.decor)continue;
       const x=left+it.m.offsetLeft+it.inner.offsetLeft+it.w/2,y=top+it.y+it.h/2;
       addPoint(it.trackTime,x,y,it.w,it.h,(parseFloat(it.m.style.rotate)||0)*Math.PI/180,it.inner);
     }
   }else{
     const box=c.P[0].scr,blocks=new Map(c.U.filter(u=>!u.deco).map(u=>[u.el,u.geo]));
     for(const {el,t,i} of c.spans){
       const b=el.parentNode,g=blocks.get(b);if(!g)continue;
       const w=el.offsetWidth,h=el.offsetHeight,dx=el.offsetLeft+(w-b.offsetWidth)/2,dy=el.offsetTop+(h-b.offsetHeight)/2;
       const r=g.r*Math.PI/180,co=Math.cos(r),si=Math.sin(r);
       addPoint(t,box.x+g.x+co*dx-si*dy,box.y+g.y+si*dx+co*dy,w,h,r,el,i);
     }
   }
   if(!a.length)addPoint(S.lines[S.idx].t,W/2,S.usable/2,1,1,0);
   a.sort((p,q)=>p.t-q.t);
   let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,mw=1,mh=1;
   for(const p of a){
     x0=Math.min(x0,p.x-p.w/2);x1=Math.max(x1,p.x+p.w/2);
     y0=Math.min(y0,p.y-p.h/2);y1=Math.max(y1,p.y+p.h/2);
     mw=Math.max(mw,p.w);mh=Math.max(mh,p.h);
   }
   const full=Math.min(1,.94*W/Math.max(1,x1-x0),.9*S.usable/Math.max(1,y1-y0));
   const amount=ctx.staticMode?0:unit(S.camAmt/100);
   const scale=mix(full,Math.min(1,.86*W/mw,.78*S.usable/mh),unit(amount*2));
   return {a,x0,x1,y0,y1,cx:(x0+x1)/2,cy:(y0+y1)/2,amount,scale,full:Math.min(full,scale)};
 }
 // 以歌词秒数而非帧数插值，先轻轻预移，再落到正在唱的词。快速字串的窗口互不重叠。
 function focusAt(r,p){
   const {a,cx,cy,amount}=r;let x=a[0].x,y=a[0].y,z=r.scale;
   for(let j=1;j<a.length;j++){
     const b=a[j],gap=b.t-a[j-1].t,after=(a[j+1]?.t??Infinity)-b.t;
     const from=b.t-Math.min(.19,.46*gap),to=b.t+Math.min(.245,.53*gap,.51*after);
     if(p<from)break;
     if(p>=to){x=b.x;y=b.y;continue}
     const u=ease((p-from)/(to-from));x=mix(x,b.x,u);y=mix(y,b.y,u);break;
   }
   // 长单词/只有一个字的句子也有一个缓慢的推镜，不虚构额外的高亮时刻。
   if(a.length===1){
     const u=ease((p-r.line.t)/Math.max(.25,Math.min(3.5,r.until-r.line.t)));
     x+=(u-.5)*.09*W;z*=1+u*.055*amount;
   }
   let k=amount;
   // 唱完最后一句或词后是否回到画面正中：多选版固定不回正，完全自定义版可开关。
   if(opts.recenter&&(!S.long||!r.next)){
     const start=a.at(-1).t+.32,room=r.until-start;
     if(room>.38){const u=ease((p-start)/Math.min(room,.84));k*=1-u;z=mix(z,r.full,u)}
   }
   return {x:r.ox+mix(cx,x,k),y:r.oy+mix(cy,y,k),z,angle:0,view:r.height/2};
 }
 // 送出与接入是同一条曲线的两半。终点是下句的第一个取景点，不是下句排版的左上角。
 // 因而无需提前显示下一句，也不必在起唱帧重置相机或挪动前句。
 function nextMove(r){
   if(!S.long||!r.next||ctx.staticMode)return null;
   const l=r.line,n=r.next,T=n.t,d=opts.travelMs/1000;
   const earliest=Math.max(r.incoming?.end??l.t,l.t+.12,r.a.at(-1).t+.14,l.lastStart+.12,opts.waitEnd?l.voiceEnd:T-d*.56);
   const start=Math.min(T,Math.max(T-d*.56,earliest));
   const span=Math.max(.04,(S.lines[n.next]?.t??n.end)-T),gap=Math.max(.04,(n.wt[1]??T+span)-T);
   const end=T+Math.min(span*.44,Math.max(.16,gap*.83),d-(T-start));
   const dir=opts.direction==='auto'?path[(S.idx+routeSeed)%path.length]:opts.direction;
   const [x,y]=sides[dir],v=focusAt(r,start),extent=x?W:r.height;
   const remaining=x?x*((x>0?r.x1:r.x0)+r.ox-v.x):y*((y>0?r.y1:r.y0)+r.oy-v.y);
   // 尾音紧贴下句时缩短横移距离，剩余行程在新句开头完成，而不是硬切。
   const at=ease((T-start)/(end-start));
   const dist=Math.min(extent*1.03,Math.max(extent*.59,remaining+extent*.41),extent*.38/Math.max(.01,1-at));
   const sign=hashStr(S.title+'|turn|'+S.idx)%2?1:-1;
   return {start,T,end,v,x,y,sign,tx:v.x+x*dist,ty:v.y+y*dist};
 }
 function onMove(m,p,r){
   const t=ease((p-m.start)/(m.end-m.start)),arc=4*t*(1-t),bend=m.sign*arc*.064;
   const landing=p>m.T?ease((p-m.T)/(m.end-m.T)):0;
   const goal=landing?focusAt(r,p):null;
   return {x:mix(m.v.x,m.tx,t)+bend*m.y*W+(goal?landing*(goal.x-m.tx):0),
           y:mix(m.v.y,m.ty,t)-bend*m.x*H+(goal?landing*(goal.y-m.ty):0),
           z:mix(m.v.z,goal?.z??m.v.z,landing)*(1-opts.pullback*.01*arc),
           angle:opts.roll*m.sign*arc,view:mix(m.v.view,r.height/2,landing)};
 }
 // 一镜到底按播放时间回收前句。
 function drawTrails(p){
   for(let layer=memory.lastElementChild,prev;layer;layer=prev){
     prev=layer.previousElementSibling;
     const age=p-layer.started;
     if(age>=layer.duration-1e-6){layer.remove();continue}
     const u=opts.trailExit==='cut'||!opts.trail?0:ease(age/layer.duration);
     const blend=ease(age/(layer.overlap?.11:.32));
     const alpha=Math.min(layer.alpha,opts.trail*.01,layer.overlap?.075:1);
     layer.style.opacity=String(mix(layer.alpha,alpha,blend)*(1-u));
     if(!opts.trail)continue;
     if(opts.trailExit==='blur')layer.style.filter='blur('+(u*10).toFixed(2)+'px)';
     if(opts.trailExit==='shrink')layer.style.scale=String(1-u*.32);
   }
 }
 function parkTrack(started){
   const c=S.cur;if(!c)return;
   // 关闭留影时仍保留长镜头原有的接镜过渡。
   if(S.long){
     const duration=opts.trail?opts.trailMs/1000:.32;
     const layer=c.g;
     layer.started=started;layer.duration=duration;layer.alpha=+(c.g.style.opacity||1);
     if(opts.trailExit==='shrink'&&track){
       layer.style.transformOrigin=(track.cx+track.ox)+'px '+(track.cy+track.oy)+'px';
     }
     if(memory.moveBefore)memory.moveBefore(c.g,null);
     else{
       for(const a of c.g.getAnimations({subtree:true})){
         try{a.commitStyles()}catch{if(Number.isFinite(a.effect?.getComputedTiming().endTime))a.finish()}
         a.cancel();
       }
       memory.appendChild(c.g);
     }
     for(const el of c.g.querySelectorAll('.hot,.singing'))el.classList.remove('hot','singing');
     for(const part of c.mg?c.shot.items:c.spans)(c.mg?part.m:part.el).style.translate='';
   }else{
     // 共词已由 liftWord 独立接管。跟词换句时直接移除上一组，忽略长镜头的留影参数。
     c.g.remove();
   }
   // 避免原稿再做一次退场、补字、清屏或转场。
   S.cur=null;deferred.clear();epoch++;MG.hold=MG.outgoing=null;MG.kinOut=false;
 }
 function startTrack(line){
   // 跟词仅平滑句内移动。旧句的取景已交给留影层，新句从自己的首词开始。
   if(!S.long)smooth=null;
   const c=S.cur,next=S.lines[line.next],incoming=track?.outgoing;
   const r={...anchors(c),line,next,until:next?.t??line.end,height:S.usable,ox:0,oy:0,incoming,lastP:null};
   if(incoming){
     const first=focusAt(r,line.t);
     r.ox=incoming.tx-first.x;r.oy=incoming.ty-first.y;
     // 反向接句或快速连唱时，旧字可能和下句重叠。只在这些接缝加快淡出，不推开新句。
     const dx=r.ox-track.ox,dy=r.oy-track.oy;
     r.overlap=r.a.some(b=>track.a.some(a=>Math.abs(b.x+dx-a.x)<(a.w+b.w)*.55&&Math.abs(b.y+dy-a.y)<(a.h+b.h)*.55));
     if(memory.lastElementChild)memory.lastElementChild.overlap=r.overlap;
     c.g.style.transform=`translate3d(${r.ox.toFixed(3)}px,${r.oy.toFixed(3)}px,0)`;
   }
   r.outgoing=nextMove(r);track=r;
   root.dataset.targets=String(r.a.length);
   rig.style.setProperty('--reserve',Math.max(0,H-r.height).toFixed(1)+'px');
 }
   function drawTrack(p){
   const r=track;
   const move=r.incoming&&p<r.incoming.end?r.incoming:r.outgoing&&p>=r.outgoing.start?r.outgoing:null;
   const target=move?onMove(move,p,r):focusAt(r,p);
   // 平滑只吃真实播放推进的时间；暂停、单帧预览、往回拖都不累积，位移不会自己漂走。
   const dt=r.lastP!=null&&p>r.lastP&&p-r.lastP<.5?p-r.lastP:0;
   r.lastP=p;
   const v=glide(target,dt);
   const tr=`translate3d(${W/2}px,${v.view.toFixed(3)}px,0) rotate(${v.angle.toFixed(3)}deg) scale(${v.z.toFixed(6)}) translate3d(${(-v.x).toFixed(3)}px,${(-v.y).toFixed(3)}px,0)`;
   if(tr!==r.last){plane.style.transform=tr;r.last=tr}
   const phase=move?'moving':'sing';if(root.dataset.phase!==phase)root.dataset.phase=phase;
   // 间奏只降低亮度，不扔掉世界坐标。翻译与歌名始终钉在屏幕上。
   const idle=S.long&&r.next?ease((p-Math.max(r.line.voiceEnd,r.a.at(-1).t)-1.6)/1.1):0;
   const fade=1-idle*.84;
   if(r.fade!==fade){S.cur.g.style.opacity=String(fade);sub.style.opacity=String(1-idle);r.fade=fade}

 }

  // 每次挂载使用独立随机种子；同一对歌词的抽签结果不受帧率、暂停和重排影响。
 const inheritSeed=Math.random().toString(36);
 let sharedWord=null,checkedTrack=null;
 const wordKey=w=>w.normalize('NFKC').toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'');
 function matchWord(a,b,mode,bounds){
   const keys=l=>l.groups.map((w,i)=>({key:wordKey(w),i})).filter(x=>x.key);
   const left=keys(a),right=keys(b),last=left.at(-1);
   if(!last||!right.length)return;
   const any=mode==='any',limit=Math.min(H,track.height);
   let best;
   for(const x of any?left.reverse():[last]){
     const tail=x===last&&mode!=='start'&&x.key===right.at(-1).key;
     const head=x===last&&mode!=='end'&&x.key===right[0].key;
     const word=tail?right.at(-1):head?right[0]:any?right.find(y=>y.key===x.key):null;
     if(!word)continue;
     const from=wordPoint(track,x);
     if(!from||from.t>position+.05)continue;
     const rect=from.el.getBoundingClientRect();
     const visible=rect.width>0&&rect.height>0&&rect.right>bounds.left&&rect.left<bounds.right&&
       rect.bottom>bounds.top&&rect.top<bounds.top+limit;
     // 先看能否直接接住，再按句尾、句首、长词排序。只在换句时读布局。
     const rank=(visible?1000:0)+(tail?300:head?200:Math.min(100,x.key.length));
     if(!best||rank>best.rank)best={rank,word,from,rect,visible};
     if(visible&&tail)break;
   }
   return best;
 }
 function wordPoint(r,word){
   // 海报可能把词拆成字母或合并成一整行，只接管能独立定位的完整词。
   return r.a.find(p=>p.el&&(p.index===word.i||p.index==null&&
     Math.abs(p.t-r.line.wt[word.i])<.001&&wordKey(p.el.textContent)===word.key));
 }
 function stopInheritance(){
   const c=sharedWord;if(!c)return;
   if(c.target)c.target.el.style.visibility=c.visibility;
   else c.source.style.visibility=c.original;
   c.node.remove();sharedWord=null;
 }
 function liftWord(index){
   if(!opts.inheritWord||!opts.inheritChance||!S.tracking||S.long||!track||ctx.staticMode||
      checkedTrack===track||index!==track.line.next||!track.next||track.next!==S.lines[index])return;
   checkedTrack=track;
   const {line,next}=track;
   if(next.t-line.voiceEnd>1.8)return;
   const bounds=root.getBoundingClientRect();
   const pair=matchWord(line,next,opts.inheritMatch,bounds);
   if(!pair||hashStr(inheritSeed+'|'+index+'|'+line.text)/4294967296>=opts.inheritChance/100)return;
   const {from,word,rect:b,visible}=pair;
   stopInheritance();
   const source=from.el;
   let x=(b.left+b.right)/2-bounds.left,y=(b.top+b.bottom)/2-bounds.top;
   if(!visible){
     // 从屏幕中心沿词位方向求与可见区域的交点，保留从哪一侧离开的信息。
     const cx=W/2,cy=Math.min(H,track.height)/2;
     if((!b.width||!b.height)&&smooth){
       x=cx+(from.x+W*(opts.stageX||0)/100-smooth.x)*smooth.z;
       y=smooth.view+(from.y+H*(opts.stageY||0)/100-smooth.y)*smooth.z;
     }
     const dx=x-cx,dy=y-cy;
     const k=Math.max(1,Math.abs(dx)/(cx*.84),Math.abs(dy)/(cy*.80));
     x=cx+dx/k;y=cy+dy/k;
   }
   const node=add('sharedWord',rig,'span'),style=getComputedStyle(source);
   node.setAttribute('aria-hidden','true');
   node.textContent=source.textContent;
   node.style.cssText='position:absolute;left:0;top:0;white-space:pre;pointer-events:none;transform-origin:center;z-index:2';
   for(const k of ['fontFamily','fontSize','fontStyle','fontWeight','letterSpacing','textTransform','lineHeight','color','webkitTextStroke','webkitTextFillColor'])node.style[k]=style[k];
   sharedWord={node,index,word,source,original:source.style.visibility,
     x,y,
     angle:from.rad,z:smooth?.z||1,size:parseFloat(style.fontSize)||1};
   source.style.visibility='hidden';
 }
 function bindWord(index){
   const c=sharedWord;
   if(c.target||c.index!==index||!track||!S.cur){stopInheritance();return}
   const target=wordPoint(track,c.word);
   if(!target){stopInheritance();return}
   c.target=target;c.visibility=target.el.style.visibility;
   c.ratio=(parseFloat(getComputedStyle(target.el).fontSize)||c.size)/c.size;
   c.start=track.line.t;
   // 句首也给足可见的迁移时间，快句则让出下一次转场。
   c.duration=Math.min(.68,(track.until-c.start)*.55);
   c.halfW=Math.min(W*.22,c.node.offsetWidth*c.ratio*.5);
   c.halfH=Math.min(track.height*.22,c.node.offsetHeight*c.ratio*.5);
   c.end=Math.max(target.t,c.start+c.duration);
   target.el.style.visibility='hidden';
   // 在遮盖期间完成单词自身的进场，亮词和鼓点仍用真实时间戳。
   if(S.cur.mg){
     const item=S.cur.shot.items.find(it=>it.inner===target.el);
     if(item)item.t=-1e9;
   }else if(target.el.parentNode.childElementCount===1){
     const u=S.cur.U.find(u=>u.el===target.el.parentNode);
     if(u){u.t=c.start;u.kf=null;u.el.style.transition='none';u.el.style.animation='none'}
   }
 }
 function drawWord(p){
   const c=sharedWord;if(!c)return;
   let {x,y,z,angle}=c;
   if(c.target){
     if(p>=c.end||!smooth){stopInheritance();return}
     const point=c.target,v=smooth,u=ease((p-c.start)/Math.max(.001,c.duration));
     // 使用当前帧已经平滑过的镜头坐标，不额外测量 DOM。
     const tx=W/2+(point.x+W*(opts.stageX||0)/100-v.x)*v.z;
     const ty=v.view+(point.y+H*(opts.stageY||0)/100-v.y)*v.z;
     // 目标尚在取景范围之外时先停在边缘，交还高亮前平滑对齐真实词位。
     const settle=ease(1-(c.end-p)/Math.min(.24,c.duration*.5));
     const edge=(n,size,pad)=>mix(Math.max(pad,Math.min(size-pad,n)),n,settle);
     x=mix(x,edge(tx,W,c.halfW),u);
     y=mix(y,edge(ty,track.height,c.halfH),u);
     z=mix(z,c.ratio*v.z,u);
     angle+=Math.atan2(Math.sin(point.rad-angle),Math.cos(point.rad-angle))*u;
     c.node.style.opacity=String(p>=point.t?1:1-.55*u);
   }
   c.node.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) rotate('+angle+'rad) scale('+z+')';
 }

  let fast,slow,prev,armed=true,energy=0,hit=0;
 function audio(now,dt){
   const a=ctx.audio?.getBands?.();let low=a?.bass;
   if(!Number.isFinite(low)){
     const f=ctx.audio?.getSpectrum?.();low=0;const n=Math.min(8,(f?.length||0)-1);for(let j=1;j<=n;j++)low+=f[j]/(255*n);
   }
   AU.low=low;AU.mid=a?.mid||0;AU.vocal=a?.vocal||0;
   const power=unit(ctx.audio?.getPower?.()??(.7*low+.3*AU.mid));
   energy+=(power-energy)*(1-Math.exp(-dt/(power>energy?90:300)));
   if(fast==null){prev=fast=slow=low;return}
   fast+=(low-fast)*(1-Math.exp(-dt/28));slow+=(low-slow)*(1-Math.exp(-dt/390));
   if(fast-slow<.028)armed=true;
   const bs=Number.isFinite(+opts.beatSens)&&opts.beatSens>0?opts.beatSens/100:1;
   if(opts.beatMode!=='off'&&opts.power&&armed&&low>.13/bs&&low-prev>.001*dt/bs&&fast-slow>(.045+slow*.09)/bs&&now-AU.lastKick>180){
     hit=opts.power*.01*Math.min(1,(low-slow)*1.7);AU.ev.kick=hit;AU.lastKick=now;armed=false;
   }
   prev=low;
 }
 function beatFrame(now){
   const c=S.cur;if(!c)return;
   const age=unit((now-AU.lastKick)/265),a=hit*(1-age)**2;
   const bounce=opts.beatMode==='bounce'||opts.beatMode==='both';
   const shake=opts.beatMode==='shake'||opts.beatMode==='both';
   const lift=bounce?a*Math.sin(age*6.6):0,press=bounce?a*Math.cos(age*8):0;
   const base=1+S.react*energy*.023;
   const tr=lift||press||base>1.0001?`translateY(${(-H*.049*lift).toFixed(2)}px) scale(${(base+.042*press+.027*lift).toFixed(4)},${(base-.065*press+.04*lift).toFixed(4)})`:'';
   // 无限画布上的鼓点以取景框为中心，不能绕几千像素外的世界原点缩放。
   if(tr!==S.beatTransform){(S.tracking?rig:beat).style.transform=tr;S.beatTransform=tr}
   // 不改写原有入场动画的 transform。最后一帧归零，避免留影卡在受力状态。
   if(shake&&(a||c.shaking)){
     c.shaking=!!a;const units=c.mg?c.shot.items:c.spans;
     for(let i=0;i<units.length;i++){
       const u=units[i],el=c.mg?u.m:u.el;
       if(c.mg?u.t>position:!el.classList.contains('on'))continue;
       const k=(i*2.4+S.idx)*1.7,x=Math.sin(age*21+k),y=Math.cos(age*18+k*1.7);
       el.style.translate=a?`${(x*a*H*.011).toFixed(2)}px ${(y*a*H*.013).toFixed(2)}px`:'';
     }
   }
 }
 function posterGlow(p){
   const sh=S.cur.shot;if(!opts.glow)return;
   // 快切海报会整句入场，发光也要像镜头一样按原始词时间走，不能跟着章节编号走。
   let hot=null;for(const it of sh.items)if(!it.decor&&it.trackTime<=p&&(!hot||it.trackTime>hot.trackTime))hot=it;
   if(sh.hot!==hot){sh.hot?.inner.classList.remove('singing');hot?.inner.classList.add('singing');sh.hot=hot}
 }

 // 保留真实音节结束时刻，区分「唱完」与宿主设置的「这一行离开画面」。
 function prepare(line,i){
   const raw=line.words||[],text=String(line.fullText||raw.map(w=>w.text).join('')).trim();
   const t=Number(line.startTime)||0,end=Math.max(t+.08,Number(line.renderHints?.renderEndTime)||Number(line.endTime)||ctx.lines[i+1]?.startTime||t+3);
   let groups=tokenize(text);
   if(line.wordSegments?.length>1&&line.wordSegments.join('')===text)groups=line.wordSegments.map(s=>s.trim()).filter(Boolean);
   const flat=s=>String(s||'').replace(/\s/g,'');
   const timed=raw.flatMap(w=>w.syllables?.length?w.syllables:[w]).filter(w=>flat(w.text)&&!w.emptyBeat&&Number.isFinite(w.startTime));
   const aligned=timed.length>1&&flat(timed.map(w=>w.text).join(''))===flat(groups.join(''))&&timed.at(-1).startTime>timed[0].startTime;
   // 分词器可能把「你好」合成一个词，仍然要能跟到第二个有时间戳的字。
   if(aligned&&groups.length===1&&CJK.test(text)&&!line.wordSegments?.length)groups=timed.map(w=>w.text.trim());
   let wt=wordTimes(groups,t,end);
   if(aligned){
     const offsets=[];
     for(const [k,w] of timed.entries()){
       const len=flat(w.text).length,until=Math.min(timed[k+1]?.startTime??end,w.endTime>w.startTime?w.endTime:end);
       for(let j=0;j<len;j++)offsets.push(w.startTime+Math.max(0,until-w.startTime)*j/len);
     }
     let cursor=0;wt=groups.map(word=>{const at=offsets[cursor]??t;cursor+=flat(word).length;return at});
   }
   const tail=timed.at(-1),lastStart=tail?.startTime??wt.at(-1)??t;
   const voiceEnd=tail?.endTime>lastStart?tail.endTime:line.endTime>lastStart?line.endTime:lastStart+.24;
   return {text,t,end,groups,wt,lastStart,voiceEnd,chorus:!!line.isChorus||/chorus|副歌/i.test(line.songPart||''),translation:line.translation||''};
 }
 S.lines=(ctx.lines||[]).map(prepare);
 const counts=new Map();for(const l of S.lines){l.rep=counts.get(l.text)||0;counts.set(l.text,l.rep+1)}
 for(const l of S.lines)if(l.text.length>=4&&counts.get(l.text)>1)l.chorus=true;
 markSections(S.lines);
 for(let i=S.lines.length-1,next=-1;i>=0;i--){S.lines[i].next=next;if(S.lines[i].groups.length)next=i}
 function clear(){
   stopInheritance();checkedTrack=null;
   epoch++;deferred.clear();for(const a of root.getAnimations({subtree:true}))a.cancel();
   stage.replaceChildren();MGL.replaceChildren();MGTOP.replaceChildren();MGPAN.replaceChildren();sub.textContent='';
   memory.replaceChildren();resetPlane();resetTrack();delete root.dataset.line;delete root.dataset.layout;
   root.classList.remove('mgAcc','mgPaper','mgShot','mgLight');
   Object.assign(S,{cur:null,idx:-99,canvasMove:null,pathLine:null,dive:null,sec:null,region:null,prevLay:null,lastComp:null,lastTheme:null,lastCamLine:-99,fxAnim:false,fxLine:null,fxBase:null,beatTransform:'',kindAt:{}});
   Object.assign(ST,{live:[],path:null,cam:null,lastIdx:-9,pending:null});Object.assign(CV,{live:[],cam:{x:0,y:0},dir:null,n:0,lastIdx:-9});
   Object.assign(MG,{outgoing:null,hold:null,afterBreak:true,inChorus:false,panel:'none',nLines:null,kinOut:false,cutUntil:null,chorusN:0,verseN:0,prevRapid:false,n:0,last:[],dir:1});
   fast=null;armed=true;hit=energy=0;AU.lastKick=-1000;AU.ev.kick=AU.low=AU.mid=AU.vocal=0;light.style.opacity='0';
 }
 function apply(raw,theme,display){
   opts=options(raw);
   const transition=opts.transition||'none';
   S.layout=opts.layout;S.theme=opts.enter;S.transition=transition;
   if(!opts.trailMs)opts.trail=0;
   S.camMode=opts.camera;root.dataset.theme=S.theme;root.dataset.raw=String(raw.enter);
   S.long=opts.camera==='stream';S.tracking=S.long||opts.camera==='follow';
   root.classList.toggle('tracking',S.tracking);
   S.chaos=opts.chaos/100;S.camAmt=opts.camAmount;S.react=opts.reactivity/100;S.chorusBg=opts.panel;S.flashes=opts.flash;
   S.pick=opts.pick||null;S.face=opts.face&&opts.face!=='auto'?opts.face:null;
   root.classList.toggle('fixed',S.camMode==='off');
   root.classList.toggle('noGlow',!opts.glow);root.classList.toggle('noFlash',!opts.flash);
   root.classList.toggle('upper',!!opts.upper);
   info.hidden=!opts.showSong||!info.textContent;root.classList.toggle('hasInfo',!info.hidden);

   // 完全自定义版：歌词区域整体偏移（世界坐标内平移，跟词/留影仍用同一套坐标）。
   const sx=W*(opts.stageX||0)/100,sy=H*(opts.stageY||0)/100;
   const shift=sx||sy?`${sx.toFixed(1)}px ${sy.toFixed(1)}px`:'';
   for(const el of [stage,MGL,MGTOP,memory])el.style.translate=shift;
   const subColor=colorOf(opts.subColor);
   sub.style.color=subColor||'';info.style.color=subColor||'';
   if(!S.face){
     const stack=themeApi?.resolveFontStack?.(theme)||theme.fontFamilyStack||(theme.fontFamily?JSON.stringify(theme.fontFamily)+',sans-serif':({mono:'monospace',serif:'serif'}[theme.fontStyle]||'sans-serif'));
     root.style.setProperty('--mainFont',stack);root.style.setProperty('--mainWeight',String(themeApi?.resolveFontWeight?.(theme,700)||theme.fontWeight||700));
   }
   // 统一字体必须在测量、构图和碰撞避让之前生效。
   root.classList.remove('uniformFont');
   meas.className=S.face||'';
   const family=S.face?getComputedStyle(meas).fontFamily:root.style.getPropertyValue('--mainFont');
   root.style.setProperty('--lyricFamily',family);
   root.classList.add('uniformFont');
   metrics.clear();
   root.style.setProperty('--text',colorOf(opts.textColor)||(opts.palette&&theme.primaryColor)||(theme.isDaylight?'#141418':'#f4f1ea'));
   root.style.setProperty('--accent',colorOf(opts.accentColor)||(opts.palette&&theme.accentColor)||'#ff4d6d');drawLight();
   S.screens=[{x:0,y:0,w:W,h:H}];
   // 字幕字号/位置与底部安全区联动，避免歌词和翻译互相压字。
   const px=Math.max(10,Math.min(W*.036,H*.034)*(display.subtitleFontScale||1)*(opts.subScale??100)/100);
   root.style.setProperty('--sub',px.toFixed(1)+'px');
   sub.style.bottom=(3+Math.min(20,(opts.bottomInset||0)*.8)).toFixed(1)+'%';
 }
 function clockIndex(index,jump,changed,isPaused){
   if(ctx.staticMode)return index;
   if(S.tracking)return trackClock(index);
   if(S.earlyHandoff){
     const next=S.lines[index+1];
     if(!jump&&!changed&&(!isPaused||S.idx===index+1)&&index>=0&&next&&next.t-position<=.36&&next.t-position>0&&next.t-S.lines[index].t>1.4&&position>=(S.lines[index].wt.at(-1)??0)+.13)return index+1;
   }
   return index;
 }
 // 句子转场里的画面转场（淡出淡入/上推/推近）：给新出现的一句或海报加一个短暂入场。
 // 只动盒子自身的 opacity/transform，不碰跟词的世界坐标和引擎已有的逐词动画。
 function lineEnter(c,settle){
  const tr=S.transition;if(!c||!tr||tr==='none'||settle)return;
  if(tr!=='fade'&&tr!=='push'&&tr!=='zoom')return;
  const targets=c.mg?[c.g]:c.P.map(q=>q.exit.parentElement);
  const d=Math.min(560,Math.max(220,(opts.travelMs||420)*(tr==='fade'?.65:1)));
  const frames=tr==='fade'?[{opacity:0},{opacity:1}]
   :tr==='push'?[{opacity:0,transform:`translateY(${(H*.2).toFixed(1)}px)`},{opacity:1,transform:'translateY(0)'}]
   :[{opacity:0,transform:'scale(.88)'},{opacity:1,transform:'scale(1)'}];
  for(const el of targets){if(!el)continue;try{el.animate(frames,{duration:d,easing:'cubic-bezier(.2,.72,.25,1)'})}catch{}}
 }
 function schedule(){if(!dead&&raf===null)raf=requestAnimationFrame(render)}
 function render(now){
   raf=null;if(dead)return;
   const isPaused=!!(ctx.staticMode||ctx.isPaused());if(!isPaused)schedule();
   const dt=stamp==null||paused?0:Math.min(120,Math.max(0,now-stamp));stamp=now;
   const raw=ctx.getSettings()||{},display=ctx.getDisplay?.()||{},theme=ctx.getTheme()||{};
   const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
   const key=[w,h,...settings.map(s=>raw[s.key]),theme.accentColor,theme.primaryColor,theme.isDaylight,theme.fontFamilyStack,theme.fontFamily,theme.fontWeight,theme.fontStyle,display.showText,display.showSubtitleTranslation,display.hideTranslationSubtitle,display.lyricsFontScale,display.subtitleFontScale].join('|');
   const changed=dirty||key!==config;dirty=false;config=key;
   let index=ctx.staticMode&&ctx.staticLineIndex>=0?ctx.staticLineIndex:ctx.getLineIndex();
   position=Number(ctx.currentTime.get())||0;
   if(ctx.staticMode&&S.lines[index])position=S.lines[index].end-.01;
   const jump=lastTime!=null&&(position<lastTime-.08||position-lastTime>.45||isPaused&&Math.abs(position-lastTime)>.025);
   lastTime=position;S.playing=!isPaused;
   if(changed||jump)clear();
   if(changed){W=w;H=h;apply(raw,theme,display)}
   if(display.showText===false){root.hidden=true;return}root.hidden=false;
   index=clockIndex(index,jump,changed,isPaused);
   const line=S.lines[index];
   if(!line?.groups.length){if(S.idx!==-1){clear();S.idx=-1}paused=isPaused;return}
   if(opts.preview&&(!layoutFilter(line.groups)(opts.layout)||
       (THEMES[opts.enter]?.letters&&RTL.test(line.groups.join(' '))))){
     if(S.idx!==-1){clear();S.idx=-1}
     paused=isPaused;return;
   }
   const skip=S.idx>=0&&index!==S.idx&&index!==(S.tracking?S.lines[S.idx].next:S.idx+1);
   if(skip)clear();
   const settle=!!(changed||jump||skip||ctx.staticMode||isPaused&&index!==S.idx);
   if(!isPaused){playMs+=dt;for(const e of deferred)if(playMs>=e.due){deferred.delete(e);e.fn()}audio(playMs,dt)}
   if(index!==S.idx){
     if(!settle)liftWord(index);
     if(S.tracking)parkTrack(line.t);
     const translated=opts.translation&&display.showSubtitleTranslation!==false&&!display.hideTranslationSubtitle&&line.translation;
     sub.textContent=translated||'';placeScene(translated,display);
     S.idx=index;RNG=seeded(hashStr(S.title+'|'+index));
     try{showLine(index)}finally{RNG=null}
     if(S.tracking&&S.cur)startTrack(line);
     if(sharedWord)bindWord(index);
     if(S.cur)lineEnter(S.cur,settle);
     root.dataset.layout=S.lastComp;root.dataset.line=String(index);root.dataset.theme=S.theme;
   }
   if(settle)root.classList.add('still');
   if(!isPaused)runFx(playMs);
   if(S.cur){
     if(settle&&S.cur.mg)S.cur.shot.floor=null;
     tick(settle?Math.max(position,line.t+.02):position,playMs,settle);
     if(S.cur.mg)posterGlow(position);
     if(settle){
       const c=S.cur;if(c.follow)camReveal(c);
       if(c.path&&c.spans.length)pathWord(c,c.spans.filter(s=>s.t<=position).at(-1)||c.spans[0]);
       for(const a of root.getAnimations({subtree:true}))if(Number.isFinite(a.effect.getComputedTiming().endTime))a.finish();
       void root.offsetWidth;
     }
     if(S.tracking)drawTrack(position);
     drawWord(position);
     if(S.long)drawTrails(position);
     beatFrame(playMs);
   }
   if(settle)root.classList.remove('still');
   if(isPaused!==paused||isPaused&&settle){for(const a of root.getAnimations({subtree:true})){
     if(isPaused&&a.playState==='running')a.pause();else if(!isPaused&&a.playState==='paused')a.play();
   }}paused=isPaused;
 }
 const ro=new ResizeObserver(schedule);ro.observe(host);
 const un=ctx.subscribe(schedule),ut=ctx.currentTime.on?.('change',schedule);
 function reload(){dirty=true;metrics.clear();schedule()}
 document.fonts?.addEventListener('loadingdone',reload);schedule();
 return ()=>{dead=true;if(raf!==null)cancelAnimationFrame(raf);ro.disconnect();un?.();ut?.();document.fonts?.removeEventListener('loadingdone',reload);clear();host.remove()};
}
