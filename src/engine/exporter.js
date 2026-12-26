/**
 * Film Exporters:
 * 1. WebM Video (Canvas 24fps MediaRecorder at 720p preview or 2K 2560x1440 master)
 * 2. Standalone Self-Contained HTML Film ("片子是一个网页，每一格的画面只由时间决定")
 * 3. Film JSON Blueprint
 * 4. Single Frame PNG Snapshot
 */
import { getFilmMetrics, renderFrame } from './renderer.js';

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 500);
}

export function exportFramePng(canvas, filmTitle, frameIndex) {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const safe = sanitizeName(filmTitle);
    downloadBlob(blob, `${safe}_frame_${String(frameIndex).padStart(4, '0')}.png`);
  }, 'image/png');
}

export function exportFilmJson(film) {
  const safe = sanitizeName(film.title || 'komaflow-film');
  const blob = new Blob([JSON.stringify(film, null, 2)], { type: 'application/json;charset=utf-8' });
  downloadBlob(blob, `${safe}.koma.json`);
}

/**
 * Render and record the film deterministically into a WebM video file.
 */
export async function exportVideoWebM(film, { resolution = '720p', mode = 'final', onProgress } = {}) {
  const { totalFrames, fps } = getFilmMetrics(film);
  const width = resolution === '2k' ? 2560 : 1280;
  const height = resolution === '2k' ? 1440 : 720;

  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');

  const mimeCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const mimeType = mimeCandidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || 'video/webm';

  let stream;
  try {
    stream = offscreen.captureStream(fps);
  } catch {
    stream = offscreen.captureStream(60);
  }
  const fpsFactor = Math.max(1, fps / 24);
  const baseBitrate = resolution === '2k' ? 12_000_000 : 5_000_000;
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: Math.round(baseBitrate * Math.min(2.6, Math.sqrt(fpsFactor))),
  });

  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  recorder.start();
  const frameIntervalMs = 1000 / fps;
  const startClock = performance.now();

  for (let f = 0; f < totalFrames; f++) {
    renderFrame(ctx, film, f, { mode });
    if (onProgress) onProgress((f + 1) / totalFrames, f + 1, totalFrames);
    const nextDeadline = startClock + (f + 1) * frameIntervalMs;
    const waitMs = nextDeadline - performance.now();
    await new Promise((r) => setTimeout(r, waitMs > 1 ? waitMs : 0));
  }

  recorder.stop();
  const blob = await stopped;
  const safe = sanitizeName(film.title || 'komaflow-film');
  downloadBlob(blob, `${safe}_${resolution}_${fps}fps.webm`);
  return blob;
}

/**
 * Export a standalone single-file HTML film player that runs deterministically in any browser.
 */
export function exportStandaloneHtml(film) {
  const safe = sanitizeName(film.title || 'komaflow-film');
  const filmJson = JSON.stringify(film).replace(/</g, '\\u003c');
  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(film.title || 'KomaFlow Film')} · KomaFlow Deterministic Film</title>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700&family=Noto+Sans+SC:wght@400;600;700;900&family=Noto+Serif+SC:wght@600;700&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#0D0D0F;color:#F4F2ED;font-family:"Noto Sans SC",sans-serif;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px}
  .stage{width:min(96vw,1120px);aspect-ratio:16/9;background:#111112;border:1px solid rgba(255,255,255,.12);box-shadow:0 24px 64px rgba(0,0,0,.6);position:relative}
  canvas{width:100%;height:100%;display:block}
  .bar{width:min(96vw,1120px);display:flex;align-items:center;gap:12px;font-family:"JetBrains Mono",monospace;font-size:12px;color:#A1A09A}
  button{background:#E5392E;color:#fff;border:none;padding:7px 14px;border-radius:4px;font-weight:700;cursor:pointer}
  input[type=range]{flex:1;accent-color:#E5392E}
</style>
</head>
<body>
  <div class="stage"><canvas id="c" width="1280" height="720"></canvas></div>
  <div class="bar">
    <button id="play">播放 / 暂停</button>
    <input id="scrub" type="range" min="0" value="0" />
    <span id="tc">F000</span>
  </div>
<script>
const FILM = ${filmJson};
const VW = 1280, VH = 720, FPS = FILM.fps || 24, RATE = FPS / 24;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const invLerp=(a,b,v)=>b===a?0:clamp((v-a)/(b-a));
const CURVES={
  linear:t=>t, snap:t=>t===1?1:1-Math.pow(2,-12*t), expoOut:t=>t===1?1:1-Math.pow(2,-10*t),
  expoIn:t=>t===0?0:Math.pow(2,10*t-10), p4out:t=>1-Math.pow(1-t,4), quintOut:t=>1-Math.pow(1-t,5),
  p3in:t=>t*t*t, sine:t=>(1-Math.cos(Math.PI*t))/2,
  back:t=>(t===0||t===1)?t:1+2.70158*Math.pow(t-1,3)+1.70158*Math.pow(t-1,2),
  elastic:t=>(t===0||t===1)?t:Math.pow(2,-10*t)*Math.sin((t*10-0.75)*(2*Math.PI/3))+1
};
const ease=(n,t)=>(CURVES[n]||CURVES.expoOut)(clamp(t));
let total=0; const ranges=FILM.scenes.map(s=>{const d=Math.max(Math.round(FPS*0.5),s.durationFrames||FPS*2);const r={s,start:total,end:total+d,d};total+=d;return r;});
const canvas=document.getElementById('c'), ctx=canvas.getContext('2d'), scrub=document.getElementById('scrub'), tc=document.getElementById('tc');
scrub.max = Math.max(0, total-1);
function col(tok){const p=FILM.palette||{bg:'#111112',fg:'#F4F2ED',accent:'#E5392E',muted:'#8A8882'};return p[tok]||tok||p.fg;}
function render(f){
  const r=ranges.find(x=>f>=x.start&&f<x.end)||ranges[ranges.length-1];
  const lf=f-r.start, s=r.s;
  ctx.fillStyle=s.bg||col('bg'); ctx.fillRect(0,0,VW,VH);
  for(const el of (s.elements||[])){
    const en=el.enterFrame||0, ex=el.exitFrame??r.d, inf=Math.max(1,el.inFrames||Math.round(12*RATE)), outf=Math.max(1,el.outFrames||Math.round(6*RATE));
    if(lf<en||lf>ex) continue;
    const fIn=invLerp(en,en+inf,lf), fOut=ex<r.d?invLerp(ex-outf,ex,lf):0;
    const p=ease(el.curve||'expoOut',fIn), pOut=ease('p3in',fOut);
    let dx=0,dy=0,sc=1,op=clamp(fIn*3)*(1-pOut);
    if(el.motion==='move.rise') dy=lerp(34,0,p)+lerp(0,18,pOut);
    else if(el.motion==='move.arrive') dx=lerp(el.fromX??-180,0,p);
    else if(el.motion==='move.pop') sc=lerp(0.35,1,ease('back',fIn));
    else if(el.motion==='type.slam') sc=lerp(2.1,1,ease('snap',invLerp(en,en+Math.max(4,Math.round(6*RATE)),lf)));
    ctx.save(); ctx.globalAlpha=op*(el.opacity??1);
    const c=col(el.color);
    let x=(el.x??VW/2)+dx, y=(el.y??VH/2)+dy;
    if(el.arcPath){const a=el.arcPath, t=ease(el.curve||'expoOut',invLerp(a.startFrame??en,a.endFrame??en+FPS,lf)), u=1-t; x=u*u*a.x1+2*u*t*a.cx+t*t*a.x2; y=u*u*a.y1+2*u*t*a.cy+t*t*a.y2;}
    if(el.type==='arc'){
      const pr=ease(el.curve||'expoOut',fIn); ctx.strokeStyle=c; ctx.lineWidth=el.strokeWidth||3; ctx.beginPath();
      for(let i=0;i<=Math.floor(48*pr);i++){const t=i/48,u=1-t;const px=u*u*el.x1+2*u*t*el.cx+t*t*el.x2,py=u*u*el.y1+2*u*t*el.cy+t*t*el.y2;i?ctx.lineTo(px,py):ctx.moveTo(px,py);}
      ctx.stroke(); ctx.restore(); continue;
    }
    ctx.translate(x,y); ctx.scale(sc,sc);
    if(el.type==='text'){
      const fam=el.font==='serif'?'"Noto Serif SC",serif':el.font==='mono'?'"JetBrains Mono",monospace':'"Noto Sans SC",sans-serif';
      ctx.font=(el.weight||700)+' '+(el.fontSize||64)+'px '+fam; ctx.fillStyle=c; ctx.textAlign=el.align||'center'; ctx.textBaseline='middle';
      const lines=String(el.text||'').split('\\n'); const lh=(el.fontSize||64)*(el.lineHeight||1.22);
      lines.forEach((ln,i)=>ctx.fillText(ln,0,(i-(lines.length-1)/2)*lh));
    }else if(el.type==='dot'||el.type==='period'){ctx.fillStyle=c;ctx.beginPath();ctx.arc(0,0,el.radius||22,0,Math.PI*2);ctx.fill();}
    else if(el.type==='rect'||el.type==='bar'){ctx.fillStyle=c;const w=(el.w||240)*(el.growX?p:1);ctx.fillRect(el.align==='left'?0:-w/2,-(el.h||6)/2,w,el.h||6);}
    else if(el.type==='ring'||el.type==='circle'){ctx.strokeStyle=c;ctx.lineWidth=el.strokeWidth||2;ctx.beginPath();ctx.arc(0,0,el.radius||90,0,Math.PI*2);ctx.stroke();}
    ctx.restore();
  }
  scrub.value=f; tc.textContent=FPS+'FPS · F'+String(f).padStart(FPS>=100?4:3,'0')+'/'+total+' ('+(f/FPS).toFixed(2)+'s)';
}
let frame=0, playing=true, originTime=performance.now(), originFrame=0;
function loop(now){
  if(playing){
    const target=Math.floor(originFrame+((now-originTime)/1000)*FPS)%total;
    if(target!==frame){frame=target;render(frame);}
  }
  requestAnimationFrame(loop);
}
document.getElementById('play').onclick=()=>{playing=!playing;if(playing){originTime=performance.now();originFrame=frame;}};
scrub.oninput=e=>{playing=false;frame=Number(e.target.value);originFrame=frame;render(frame);};
render(0); requestAnimationFrame(loop);
</script>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  downloadBlob(blob, `${safe}_${film.fps || 24}fps.film.html`);
}

function sanitizeName(str) {
  return String(str || 'chiaki-film')
    .trim()
    .replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
    .slice(0, 48) || 'chiaki-film';
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
