/* 위치도 편집기 — 엔지니어의 작업대
   좌표: 모든 위치는 정규화 웹 메르카토르(x,y ∈ 0..1). 그림 크기는 '판 단위'(가로 1000)로 그린다.
   화면·내보내기 모두 같은 render()를 배율만 바꿔 쓴다. 외부 라이브러리 없음. */
'use strict';
const $=id=>document.getElementById(id);
const W0=1000;
const VW_KEY_BUILTIN='26A45A4E-7106-4AD1-9DDE-2F3B3726B156';            // 사이트용 브이월드 인증키(도메인 제한)를 받으면 여기에 넣는다
/* 공개 Overpass 서버(OSM 위키 공개 목록 2026-12). overpass-api.de는 웹사이트 상시 사용을 권하지 않으므로 마지막 예비로 */
const OVERPASS=[['private.coffee','https://overpass.private.coffee/api/interpreter'],['VK Maps','https://maps.vk.com/osm/tools/overpass/api/interpreter'],['dresel','https://ovp.dresel.systems/api/interpreter'],['overpass-api.de','https://overpass-api.de/api/interpreter']];
const OVP_GAP=4000,OVP_EACH=25000,OVP_ALL=40000;
const FONT='"Noto Sans KR","Malgun Gothic","Apple SD Gothic Neo",sans-serif';
const merc=(lon,lat)=>{const s=Math.sin(lat*Math.PI/180);return [(lon+180)/360,0.5-Math.log((1+s)/(1-s))/(4*Math.PI)]};
const unmerc=(x,y)=>[x*360-180,Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,9);

/* ---------- 스타일(회사 양식) ---------- */
const STYLE0={
  sigun:{fill:'#7b2a6e',text:'#ffffff',line:'#ffffff',box:44,fs:30,gap:18,rad:0.16},
  emd:{fill:'#0f22e6',text:'#ffffff',line:'#ffffff',box:30,fs:21,gap:12,rad:0.04},
  fac:{text:'#ffffff',halo:'#1428e0',fs:21},
  mtn:{fill:'#20b04f',text:'#ffffff',halo:'#16843a',fs:21,tri:24},
  river:{fill:'#ffffff',line:'#79adff',text:'#1240d0',d:30,fs:19,sp:1.3},
  expn:{fill:'#f5cd2a',fill2:'#fffdf0',line:'#355b16',text:'#111111',d:28,fs:18,sp:1.25},
  shield:{expTop:'#ba0001',expFill:'#004ebd',natFill:'#004ebd',cityFill:'#ffffff',cityLine:'#061d61',locFill:'#ffcc00',locText:'#061d61',h:30},
  site:{line:'#e60012',fill:'#ffffff',text:'#e60012',fs:26,lw:5},
  compass:{fill:'#ffffff',shade:'#c9d1d8',line:'#2b2b2b',size:120,alpha:0.8},
  text:{text:'#ffffff',halo:'#1428e0',fs:21},
  scale:{text:'#ffffff',halo:'#000000',size:1}
};
const COLOR_LABEL={fill:'채움',fill2:'채움 안쪽(그라데이션)',text:'글자',line:'테두리',halo:'글자 외곽',expTop:'고속 윗띠',expFill:'고속 바탕',natFill:'국도 바탕',locFill:'지방도 바탕',locText:'지방도 글자',cityFill:'시도·군도 바탕',cityLine:'시도·군도 테두리·글자',shade:'그늘'};
let STYLE=loadStyle();
function loadStyle(){const s=JSON.parse(JSON.stringify(STYLE0));try{const u=JSON.parse(localStorage.getItem('lm_style')||'null');if(u&&!(u._v>=2))delete u.shield;if(u)for(const k in s)if(u[k])Object.assign(s[k],u[k])}catch(e){}return s}
function saveStyle(){try{localStorage.setItem('lm_style',JSON.stringify(Object.assign({_v:2},STYLE)))}catch(e){}}

const TYPES={
  sigun:{name:'시·군',def:'○○시'},
  emd:{name:'읍·면·동',def:'○○면'},
  fac:{name:'시설·지명',def:'○○초등학교'},
  mtn:{name:'산',def:'○○산'},
  river:{name:'하천 (선 따라)',def:'○○천',path:1},
  expn:{name:'고속도로명 (선 따라)',def:'○○고속도로',path:1},
  shield:{name:'도로 번호 표지',def:'4'},
  site:{name:'과업위치',def:'과업위치'},
  compass:{name:'방위표',def:''},
  scale:{name:'축척 막대',def:''},
  text:{name:'자유 글자',def:'글자'}
};

/* ---------- 상태 ---------- */
const st={sheet:[150,100],H0:W0*100/150,view:{x:0.85,y:0.395,z:7.2},base:'sat',objs:[],sel:null,mode:'select',draft:null,
  img:null,imgData:'',imgSrc:'',credit:true,vwKey:'',vwErr:0,vwOk:0};
st.vwKey=localStorage.getItem('lm_vwkey')||VW_KEY_BUILTIN;
const isGeo=()=>st.base!=='img';
const cv=$('cv'),ctx=cv.getContext('2d');

/* ---------- 좌표 변환 ---------- */
const wsz=v=>256*Math.pow(2,v.z);                       // 세계 한 바퀴 = 판 단위
const toU=(v,x,y)=>[(x-v.x)*wsz(v)+W0/2,(y-v.y)*wsz(v)+st.H0/2];
const fromU=(v,ux,uy)=>[v.x+(ux-W0/2)/wsz(v),v.y+(uy-st.H0/2)/wsz(v)];
function mPerUnit(v){if(!isGeo())return null;const lat=unmerc(v.x,v.y)[1];return 40075016.686*Math.cos(lat*Math.PI/180)/wsz(v)}

/* ---------- 바탕 타일 ---------- */
const TC=new Map();let rafId=0;
function sched(){if(!rafId)rafId=requestAnimationFrame(()=>{rafId=0;draw()})}
function tileUrl(kind,z,x,y){
  if(kind==='osm')return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  if(kind==='sat')return `https://api.vworld.kr/req/wmts/1.0.0/${st.vwKey}/Satellite/${z}/${y}/${x}.jpeg`;
  if(kind==='hyb')return `https://api.vworld.kr/req/wmts/1.0.0/${st.vwKey}/Hybrid/${z}/${y}/${x}.png`}
const ZR={osm:[0,19],sat:[6,19],hyb:[6,19]};
function getTile(url,vw){let t=TC.get(url);if(t)return t;
  t={img:new Image(),ok:false,err:false,taint:false};
  t.p=new Promise(res=>{
    t.img.onload=()=>{t.ok=true;if(vw)st.vwOk++;res(t);sched()};
    t.img.onerror=()=>{if(!t.retry){t.retry=true;t.taint=true;t.img=new Image();t.img.onload=()=>{t.ok=true;if(vw)st.vwOk++;res(t);sched()};t.img.onerror=()=>{t.err=true;if(vw){st.vwErr++;vwStatus()}res(t);sched()};t.img.src=url}else{t.err=true;res(t)}};
  });
  t.img.crossOrigin='anonymous';t.img.src=url;TC.set(url,t);
  if(TC.size>900){for(const k of TC.keys()){TC.delete(k);if(TC.size<700)break}}
  return t}
function baseLayers(){if(st.base==='osm')return ['osm'];if(st.base==='sat')return st.vwKey?['sat']:['osm'];if(st.base==='hyb')return st.vwKey?['sat','hyb']:['osm'];return []}
/* 바탕을 그린다. k = 판 단위당 실제 픽셀. 반환: 쓴 타일 목록 */
function drawBase(g,v,k,exp){
  const used=[];
  if(st.base==='img'){g.fillStyle='#444';g.fillRect(0,0,W0,st.H0);
    if(st.img){const m=Math.max(st.img.width,st.img.height),[ux,uy]=toU(v,0,0);g.drawImage(st.img,ux,uy,st.img.width/m*wsz(v),st.img.height/m*wsz(v))}
    return used}
  g.fillStyle='#2c3528';g.fillRect(0,0,W0,st.H0);
  for(const kind of baseLayers()){
    const [z0,z1]=ZR[kind];const want=v.z+Math.log2(k);
    const tz=clamp(exp?Math.ceil(want-0.2):Math.round(want),z0,z1);
    const n=Math.pow(2,tz),T=wsz(v)/n;
    const [x0,y0]=fromU(v,0,0),[x1,y1]=fromU(v,W0,st.H0);
    const tx0=Math.floor(x0*n),tx1=Math.floor(x1*n),ty0=Math.max(0,Math.floor(y0*n)),ty1=Math.min(n-1,Math.floor(y1*n));
    const ov=0.75/k;
    for(let ty=ty0;ty<=ty1;ty++)for(let tx=tx0;tx<=tx1;tx++){
      const wx=((tx%n)+n)%n;const t=getTile(tileUrl(kind,tz,wx,ty),kind!=='osm');used.push(t);
      const [ux,uy]=toU(v,tx/n,ty/n);
      if(t.ok){g.drawImage(t.img,ux,uy,T+ov,T+ov);continue}
      if(exp)continue;
      for(let d=1;d<=4&&tz-d>=z0;d++){const pz=tz-d,pn=Math.pow(2,pz),px=Math.floor(wx/Math.pow(2,d)),py=Math.floor(ty/Math.pow(2,d));
        const pt=TC.get(tileUrl(kind,pz,px,py));if(pt&&pt.ok){const f=Math.pow(2,d),sx=(wx-px*f)*256/f,sy=(ty-py*f)*256/f;g.drawImage(pt.img,sx,sy,256/f,256/f,ux,uy,T+ov,T+ov);break}}
    }
  }
  return used}
function vwStatus(){if(st.vwErr>6&&st.vwOk===0&&(st.base==='sat'||st.base==='hyb'))setStat('브이월드 위성영상을 불러오지 못했습니다. 인증키나 등록한 서비스 URL(도메인)을 확인하세요.',true)}

/* ---------- 그리기 도구 ---------- */
const font=(sz,w=700)=>`${w} ${sz}px ${FONT}`;
function rrect(g,x,y,w,h,r){r=Math.min(r,w/2,h/2);g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
function bbRot(cx,cy,hw,hh,rot){if(!rot)return [cx-hw,cy-hh,cx+hw,cy+hh];const c=Math.abs(Math.cos(rot)),s=Math.abs(Math.sin(rot));const ex=hw*c+hh*s,ey=hw*s+hh*c;return [cx-ex,cy-ey,cx+ex,cy+ey]}
/* 글자 한 자씩 상자에 넣어 띄어 놓기 (시·군, 읍·면) */
function charBoxes(g,o,S,cx,cy){
  const ch=[...o.text.replace(/\s+/g,'')];const sz=o.size||1,b=S.box*sz,gap=S.gap*sz*(o.gap??1),fs=S.fs*sz;
  const tot=ch.length*b+Math.max(0,ch.length-1)*gap,rot=(o.rot||0)*Math.PI/180;
  g.save();g.translate(cx,cy);g.rotate(rot);
  ch.forEach((c,i)=>{const x=-tot/2+i*(b+gap);
    g.shadowColor='rgba(0,0,0,.35)';g.shadowBlur=b*0.12;g.shadowOffsetX=b*0.04;g.shadowOffsetY=b*0.05;
    rrect(g,x,-b/2,b,b,b*S.rad);g.fillStyle=S.fill;g.fill();g.shadowColor='transparent';
    g.lineWidth=Math.max(1,b*0.05);g.strokeStyle=S.line;g.stroke();
    g.fillStyle=S.text;g.font=font(fs,700);g.textAlign='center';g.textBaseline='middle';g.fillText(c,x+b/2,b*0.03)});
  g.restore();return bbRot(cx,cy,tot/2,b/2,rot)}
/* 외곽선(헤일로) 글자, 여러 줄 */
function haloText(g,lines,cx,cy,fs,col,halo,hw,rot,align){
  g.save();g.translate(cx,cy);g.rotate(rot||0);g.font=font(fs,700);g.textAlign=align||'center';g.textBaseline='middle';g.lineJoin='round';
  const lh=fs*1.18,h=lines.length*lh;let w=0;
  lines.forEach((t,i)=>{const y=-h/2+lh/2+i*lh;w=Math.max(w,g.measureText(t).width);if(halo){g.lineWidth=hw;g.strokeStyle=halo;g.strokeText(t,0,y)}g.fillStyle=col;g.fillText(t,0,y)});
  g.restore();const hwid=w/2+hw/2;
  if(align==='left')return bbRot(cx+hwid,cy,hwid,h/2+hw/2,rot);
  return bbRot(cx,cy,hwid,h/2+hw/2,rot)}
/* 선을 따라 글자 한 자씩 (원 안 글자) */
function polyLen(P){let L=0;for(let i=1;i<P.length;i++)L+=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);return L}
function pointAt(P,s){for(let i=1;i<P.length;i++){const d=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);if(s<=d||i===P.length-1){const t=d?clamp(s/d,0,1):0;return [P[i-1][0]+(P[i][0]-P[i-1][0])*t,P[i-1][1]+(P[i][1]-P[i-1][1])*t,Math.atan2(P[i][1]-P[i-1][1],P[i][0]-P[i-1][0])]}s-=d}return [P[0][0],P[0][1],0]}
function pathChars(g,o,S,P){
  let ch=[...o.text.replace(/\s+/g,'')];if(o.rev)P=P.slice().reverse();
  const sz=o.size||1,d=S.d*sz,fs=S.fs*sz,L=polyLen(P);let sp=d*S.sp*(o.gap??1);
  if(ch.length>1&&(ch.length-1)*sp>L)sp=Math.max(d*0.9,L/(ch.length-1));
  const st0=(L-(ch.length-1)*sp)/2+(o.off||0);const cs=[];
  ch.forEach((c,i)=>{const [x,y,a]=pointAt(P,st0+i*sp);cs.push([x,y,d/2]);
    g.save();g.translate(x,y);if(o.follow)g.rotate(Math.abs(a)>Math.PI/2?a+Math.PI:a);
    g.shadowColor='rgba(0,0,0,.35)';g.shadowBlur=d*0.12;g.shadowOffsetY=d*0.05;
    let fl=S.fill;if(S.fill2){fl=g.createRadialGradient(-d*0.12,-d*0.14,d*0.04,0,0,d/2);fl.addColorStop(0,S.fill2);fl.addColorStop(0.45,S.fill2);fl.addColorStop(1,S.fill)}
    g.beginPath();g.arc(0,0,d/2,0,Math.PI*2);g.fillStyle=fl;g.fill();g.shadowColor='transparent';
    g.lineWidth=Math.max(1.2,d*0.08);g.strokeStyle=S.line;g.stroke();
    g.fillStyle=S.text;g.font=font(fs,700);g.textAlign='center';g.textBaseline='middle';g.fillText(c,0,d*0.03);g.restore()});
  return cs}
/* 도로 노선 표지 (모양을 본떠 새로 그림) */
/* 도로 노선 표지: 사용자 기준 그림(고속국도·일반국도·시도/군도·지방도)의 비율·색을 따라 새로 그림. h = 표지 높이 */
function shield(g,o,S,cx,cy){
  const h=S.h*(o.size||1),txt=String(o.text||'').trim(),n=Math.max(1,txt.length);const kind=o.kind||'nat';
  g.save();g.translate(cx,cy);g.rotate((o.rot||0)*Math.PI/180);g.lineJoin='round';let hw,hh;
  const num=(sz,col,y,w)=>{g.fillStyle=col;g.font=font(sz,w||700);g.textAlign='center';g.textBaseline='middle';g.fillText(txt,0,y)};
  const edge=lw=>{g.save();g.shadowColor='rgba(0,0,0,.4)';g.shadowBlur=h*0.1;g.shadowOffsetY=h*0.03;g.lineWidth=lw;g.strokeStyle='#fff';g.stroke();g.restore()};
  if(kind==='exp'){
    const W=h*(n>=3?1.3:1.12),X=x=>x*W,Y=y=>y*h;hw=W/2;hh=h/2;
    const crown=[[-0.335,-0.449],[-0.244,-0.503],[-0.122,-0.468],[0,-0.506],[0.122,-0.468],[0.244,-0.503],[0.335,-0.449]];
    const capPath=()=>{g.moveTo(X(-0.405),Y(-0.215));g.lineTo(X(-0.46),Y(-0.36));g.lineTo(X(crown[0][0]),Y(crown[0][1]));
      for(let i=1;i<crown.length-1;i++){const p=crown[i],q=crown[i+1];const mx=i===crown.length-2?q[0]:(p[0]+q[0])/2,my=i===crown.length-2?q[1]:(p[1]+q[1])/2;g.quadraticCurveTo(X(p[0]),Y(p[1]),X(mx),Y(my))}
      g.lineTo(X(0.46),Y(-0.36));g.lineTo(X(0.405),Y(-0.215))};
    const bodyPath=()=>{g.moveTo(X(-0.415),Y(-0.184));g.lineTo(X(0.415),Y(-0.184));g.bezierCurveTo(X(0.44),Y(-0.02),X(0.52),Y(0.12),X(0.497),Y(0.21));g.bezierCurveTo(X(0.47),Y(0.36),X(0.2),Y(0.4),0,Y(0.5));
      g.bezierCurveTo(X(-0.2),Y(0.4),X(-0.47),Y(0.36),X(-0.497),Y(0.21));g.bezierCurveTo(X(-0.52),Y(0.12),X(-0.44),Y(-0.02),X(-0.415),Y(-0.184));g.closePath()};
    // 바깥 흰 테두리(위성 바탕에서 보이게) + 띠 사이 흰 틈
    g.beginPath();capPath();g.lineTo(X(0.415),Y(-0.184));g.bezierCurveTo(X(0.44),Y(-0.02),X(0.52),Y(0.12),X(0.497),Y(0.21));g.bezierCurveTo(X(0.47),Y(0.36),X(0.2),Y(0.4),0,Y(0.5));
    g.bezierCurveTo(X(-0.2),Y(0.4),X(-0.47),Y(0.36),X(-0.497),Y(0.21));g.bezierCurveTo(X(-0.52),Y(0.12),X(-0.44),Y(-0.02),X(-0.415),Y(-0.184));g.closePath();
    edge(h*0.09);g.fillStyle='#fff';g.fill();
    g.beginPath();capPath();g.closePath();g.fillStyle=S.expTop;g.fill();
    g.beginPath();bodyPath();g.fillStyle=S.expFill;g.fill();
    num(h*(n>=3?0.4:n===2?0.5:0.56),'#fff',Y(0.17))}
  else if(kind==='nat'){
    const rx=h*(n>=3?1.02:n===2?0.81:0.62),ry=h*0.5;hw=rx;hh=ry;
    g.beginPath();g.ellipse(0,0,rx,ry,0,0,Math.PI*2);edge(h*0.08);g.fillStyle=S.natFill;g.fill();
    num(h*(n>=3?0.56:0.62),'#fff',h*0.03)}
  else if(kind==='city'){
    const w=h*(n>=3?1.85:n===2?1.42:1.15),c=h*0.27;hw=w/2;hh=h/2;
    g.beginPath();g.moveTo(-w/2+c,-h/2);g.lineTo(w/2-c,-h/2);g.lineTo(w/2,-h/2+c);g.lineTo(w/2,h/2-c);g.lineTo(w/2-c,h/2);g.lineTo(-w/2+c,h/2);g.lineTo(-w/2,h/2-c);g.lineTo(-w/2,-h/2+c);g.closePath();
    edge(h*0.08);g.fillStyle=S.cityFill;g.fill();
    g.beginPath();const k=h*0.11,ck=c*0.78;g.moveTo(-w/2+k+ck,-h/2+k);g.lineTo(w/2-k-ck,-h/2+k);g.lineTo(w/2-k,-h/2+k+ck);g.lineTo(w/2-k,h/2-k-ck);g.lineTo(w/2-k-ck,h/2-k);g.lineTo(-w/2+k+ck,h/2-k);g.lineTo(-w/2+k,h/2-k-ck);g.lineTo(-w/2+k,-h/2+k+ck);g.closePath();
    g.lineWidth=h*0.045;g.strokeStyle=S.cityLine;g.stroke();
    num(h*(n>=3?0.5:0.62),S.cityLine,h*0.03,500)}
  else{
    const w=h*(n>=3?2.2:n===2?1.73:1.25);hw=w/2;hh=h/2;
    g.beginPath();g.rect(-w/2,-h/2,w,h);edge(h*0.08);g.fillStyle=S.locFill;g.fill();
    num(h*(n>=3?0.6:0.68),S.locText,h*0.03,500)}
  g.restore();return bbRot(cx,cy,hw+h*0.1,hh+h*0.1,(o.rot||0)*Math.PI/180)}
/* 8방위 나침반 */
function compass(g,o,S){
  const R=S.size*(o.size||1)/2,cx=o.ux,cy=o.uy;g.save();g.globalAlpha*=Math.min(1,Math.max(0.15,S.alpha??1));g.translate(cx,cy);g.rotate((o.rot||0)*Math.PI/180);g.lineJoin='round';
  g.shadowColor='rgba(0,0,0,.45)';g.shadowBlur=R*0.08;g.shadowOffsetX=R*0.02;g.shadowOffsetY=R*0.03;
  g.beginPath();g.arc(0,0,R*0.36,0,Math.PI*2);g.lineWidth=R*0.07;g.strokeStyle=S.fill;g.stroke();g.shadowColor='transparent';
  g.beginPath();g.arc(0,0,R*0.36,0,Math.PI*2);g.lineWidth=R*0.015;g.strokeStyle=S.line;g.stroke();
  const pt=(ang,len,wid)=>{const c=Math.cos(ang),s=Math.sin(ang),px=-s,py=c;const tip=[c*len,s*len],l=[px*wid,py*wid],r=[-px*wid,-py*wid];
    g.beginPath();g.moveTo(0,0);g.lineTo(...tip);g.lineTo(...l);g.closePath();g.fillStyle=S.fill;g.fill();g.lineWidth=R*0.012;g.strokeStyle=S.line;g.stroke();
    g.beginPath();g.moveTo(0,0);g.lineTo(...tip);g.lineTo(...r);g.closePath();g.fillStyle=S.shade;g.fill();g.stroke()};
  for(let i=0;i<4;i++)pt(Math.PI/4+i*Math.PI/2,R*0.5,R*0.07);
  pt(0,R*0.72,R*0.1);pt(Math.PI,R*0.72,R*0.1);pt(-Math.PI/2,R,R*0.1);pt(Math.PI/2,R,R*0.1);
  if(o.showN!==false){g.font=font(R*0.19,700);g.textAlign='center';g.textBaseline='bottom';g.lineWidth=R*0.045;g.strokeStyle=S.line;g.strokeText('N',0,-R*1.03);g.fillStyle=S.fill;g.fillText('N',0,-R*1.03)}
  g.restore();return [cx-R,cy-R*(o.showN!==false?1.25:1),cx+R,cy+R]}
/* 축척 막대 */
function niceLen(m){const p=Math.pow(10,Math.floor(Math.log10(m)));for(const f of [5,2,1])if(f*p<=m)return f*p;return p}
function scaleBar(g,o,S,v){const mpu=mPerUnit(v);if(!mpu)return [o.ux,o.uy,o.ux+1,o.uy+1];
  const want=170*(o.size||1)*mpu,len=niceLen(want),L=len/mpu,h=7*(o.size||1),x=o.ux,y=o.uy,fs=15*(o.size||1);
  g.save();g.lineWidth=h*0.35;g.strokeStyle='#000';
  for(let i=0;i<4;i++){g.fillStyle=i%2?'#fff':'#000';g.fillRect(x+i*L/4,y,L/4,h)}g.strokeRect(x,y,L,h);
  const lab=m=>m>=1000?(m/1000)+'km':m+'m';g.restore();
  haloText(g,['0'],x,y-fs*0.75,fs,S.text,S.halo,fs*0.25);haloText(g,[lab(len/2)],x+L/2,y-fs*0.75,fs,S.text,S.halo,fs*0.25);haloText(g,[lab(len)],x+L,y-fs*0.75,fs,S.text,S.halo,fs*0.25);
  return [x-6,y-fs*1.4,x+L+fs,y+h+3]}
/* 과업위치: 점선 원(또는 사각형) + 제목 상자 + 지시선 */
function siteDraw(g,o,S,v){
  const [cx,cy]=toU(v,o.x,o.y);const r=Math.max(6,o.r*wsz(v)),sz=o.size||1,lw=S.lw*sz;
  const sq=o.shape==='rect';
  const outline=()=>{g.beginPath();if(sq)g.rect(cx-r,cy-r*(o.ry||1),2*r,2*r*(o.ry||1));else g.arc(cx,cy,r,0,Math.PI*2)};
  // 제목 상자
  const fs=S.fs*sz,txt=o.text||'과업위치',ch=[...txt];g.font=font(fs,900);const spc=fs*0.32;
  const tw=ch.reduce((a,c)=>a+g.measureText(c).width,0)+spc*(ch.length-1);
  const bw=tw+fs*1.0,bh=fs*1.55,bx=cx+(o.bx??r*1.1),by=cy+(o.by??-r*1.3);
  // 지시선
  if(!o.noLead){const dx=bx-cx,dy=by-cy,dl=Math.hypot(dx,dy)||1;const ex=cx+dx/dl*r*(sq?1:1),ey=cy+dy/dl*r*(sq?(o.ry||1):1);
    const t=Math.min(Math.abs(dx)>1e-6?(bw/2)/Math.abs(dx):1e9,Math.abs(dy)>1e-6?(bh/2)/Math.abs(dy):1e9);const qx=bx-dx*t,qy=by-dy*t;
    if(Math.hypot(qx-cx,qy-cy)>r+2){g.lineCap='round';g.beginPath();g.moveTo(ex,ey);g.lineTo(qx,qy);g.lineWidth=lw*0.9+lw*0.6;g.strokeStyle='#fff';g.stroke();g.lineWidth=lw*0.55;g.strokeStyle=S.line;g.stroke()}}
  g.save();g.shadowColor='rgba(0,0,0,.4)';g.shadowBlur=lw;g.shadowOffsetY=lw*0.3;outline();g.lineWidth=lw;g.strokeStyle='#fff';g.stroke();g.restore();
  outline();g.lineWidth=lw;g.strokeStyle=S.line;g.setLineDash([lw*1.7,lw*1.05]);g.stroke();g.setLineDash([]);
  g.save();g.shadowColor='rgba(0,0,0,.4)';g.shadowBlur=lw*1.2;g.shadowOffsetX=lw*0.3;g.shadowOffsetY=lw*0.4;
  g.fillStyle=S.fill;g.fillRect(bx-bw/2,by-bh/2,bw,bh);g.restore();
  g.lineWidth=lw*0.8;g.strokeStyle=S.line;g.strokeRect(bx-bw/2+lw*0.4,by-bh/2+lw*0.4,bw-lw*0.8,bh-lw*0.8);
  g.fillStyle=S.text;g.textBaseline='middle';g.textAlign='left';let x=bx-tw/2;ch.forEach(c=>{g.fillText(c,x,by+fs*0.04);x+=g.measureText(c).width+spc});
  o._box=[bx-bw/2,by-bh/2,bx+bw/2,by+bh/2];o._circ=[cx,cy,r];
  return [Math.min(cx-r,bx-bw/2),Math.min(cy-r*(sq?(o.ry||1):1),by-bh/2),Math.max(cx+r,bx+bw/2),Math.max(cy+r*(sq?(o.ry||1):1),by+bh/2)]}

function renderObj(g,o,v){
  const S=STYLE[o.type],rot=(o.rot||0)*Math.PI/180;o._cs=null;
  if(o.type==='compass'){o._bb=compass(g,o,S);return}
  if(o.type==='scale'){o._bb=scaleBar(g,o,S,v);return}
  if(o.type==='site'){o._bb=siteDraw(g,o,S,v);return}
  if(o.type==='river'||o.type==='expn'){const P=o.pts.map(p=>toU(v,p[0],p[1]));const cs=pathChars(g,o,S,P);o._cs=cs;
    o._bb=cs.length?[Math.min(...cs.map(c=>c[0]-c[2])),Math.min(...cs.map(c=>c[1]-c[2])),Math.max(...cs.map(c=>c[0]+c[2])),Math.max(...cs.map(c=>c[1]+c[2]))]:[0,0,0,0];return}
  const [cx,cy]=toU(v,o.x,o.y);
  if(o.type==='sigun'||o.type==='emd'){o._bb=charBoxes(g,o,S,cx,cy);return}
  if(o.type==='shield'){o._bb=shield(g,o,S,cx,cy);return}
  const lines=String(o.text||'').split('\n');const fs=S.fs*(o.size||1);
  if(o.type==='mtn'){const t=S.tri*(o.size||1);g.save();g.translate(cx,cy);g.rotate(rot);g.beginPath();g.moveTo(0,-t*0.55);g.lineTo(t*0.55,t*0.42);g.lineTo(-t*0.55,t*0.42);g.closePath();
      g.lineJoin='round';g.lineWidth=t*0.16;g.strokeStyle='#fff';g.stroke();g.fillStyle=S.fill;g.fill();g.restore();
    const b=haloText(g,lines,cx+t*0.75,cy,fs,S.text,S.halo,fs*0.3,rot,'left');o._bb=[cx-t*0.6,Math.min(b[1],cy-t*0.6),b[2],Math.max(b[3],cy+t*0.5)];return}
  const S2=o.type==='text'?S:STYLE.fac;
  o._bb=haloText(g,lines,cx,cy,fs,o.col||S2.text,o.halo||S2.halo,fs*0.3,rot)}

/* ---------- 출처 ---------- */
function sources(){const p=[];const used=new Set(st.objs.filter(o=>!o.hidden).map(o=>o.src).filter(Boolean));
  const osmTile=st.base==='osm'||((st.base==='sat'||st.base==='hyb')&&!st.vwKey);
  if((st.base==='sat'||st.base==='hyb')&&st.vwKey)p.push('국토교통부 브이월드(위성영상)');
  if(st.base==='img')p.push((st.imgSrc.trim()||'(이미지 출처를 적어 주세요)')+'(배경)');
  if(osmTile||used.has('osm'))p.push('© OpenStreetMap 기여자('+(osmTile&&used.has('osm')?'지도·지명':osmTile?'지도':'지명·도로')+', ODbL)');
  if(used.has('adm'))p.push('통계청 SGIS·vuski/admdongkor(행정구역)');
  return '자료: '+p.join(' · ')}
const CREDIT='작성: 엔지니어의 작업대 위치도 편집기';
function updStrip(){$('stripSrc').textContent=sources();$('stripCredit').textContent=st.credit?CREDIT:''}

/* ---------- 화면 그리기 ---------- */
/* 넓게 보기에서는 지도 판이 화면 높이를 넘지 않게 폭을 줄인다 */
function fitSheet(){const sh=$('sheet'),sp=$('strip');let mw='';
  if(document.body.classList.contains('wide')){const card=sh.closest('.card');const off=sh.getBoundingClientRect().top-card.getBoundingClientRect().top;const avail=window.innerHeight-off-70;mw=Math.max(320,avail*W0/st.H0)+'px'}
  if(sh.style.maxWidth!==mw){sh.style.maxWidth=mw;sp.style.maxWidth=mw}}
function layout(){fitSheet();const w=cv.parentElement.clientWidth,d=window.devicePixelRatio||1,h=Math.round(w*st.H0/W0);
  if(cv.width!==Math.round(w*d)||cv.height!==Math.round(h*d)){cv.width=Math.round(w*d);cv.height=Math.round(h*d);cv.style.height=h+'px'}}
function draw(){layout();const k=cv.width/W0,v=st.view;ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cv.width,cv.height);ctx.setTransform(k,0,0,k,0,0);
  drawBase(ctx,v,k,false);
  for(const o of st.objs){if(o.hidden){o._bb=null;continue}renderObj(ctx,o,v)}
  // 선택 표시
  const s=st.objs.find(o=>o.id===st.sel);
  if(s&&s._bb){const b=s._bb;ctx.save();ctx.setLineDash([5,4]);ctx.lineWidth=1.6;ctx.strokeStyle='#1f6feb';ctx.strokeRect(b[0]-4,b[1]-4,b[2]-b[0]+8,b[3]-b[1]+8);ctx.restore();
    for(const h of handles(s)){ctx.beginPath();ctx.arc(h.x,h.y,6,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#1f6feb';ctx.stroke()}}
  // 주소 핀 (화면에만, PNG에는 안 들어감)
  if(st.pin){const [px,py]=toU(v,st.pin.x,st.pin.y);ctx.save();ctx.translate(px,py);ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(-4,-10,-11,-15,-11,-23);ctx.arc(0,-23,11,Math.PI,0);ctx.bezierCurveTo(11,-15,4,-10,0,0);ctx.closePath();
    ctx.fillStyle='#e5342b';ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.fill();ctx.stroke();ctx.beginPath();ctx.arc(0,-23,4,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();ctx.restore()}
  // 범위 그리기
  if(st.rangeDraft){const {a,b}=st.rangeDraft;const x=Math.min(a[0],b[0]),y=Math.min(a[1],b[1]),w=Math.abs(b[0]-a[0]),h=Math.abs(b[1]-a[1]);
    ctx.save();ctx.fillStyle='rgba(0,0,0,.45)';ctx.beginPath();ctx.rect(0,0,W0,st.H0);ctx.rect(x,y,w,h);ctx.fill('evenodd');ctx.lineWidth=2.5;ctx.strokeStyle='#ffde00';ctx.setLineDash([10,6]);ctx.strokeRect(x,y,w,h);ctx.restore()}
  // 그리는 중인 선
  if(st.draft&&st.draft.pts.length){ctx.save();ctx.lineWidth=2.5;ctx.strokeStyle='#ffde00';ctx.setLineDash([8,5]);ctx.beginPath();
    st.draft.pts.forEach((p,i)=>{const [x,y]=toU(v,p[0],p[1]);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});if(st.draft.hover){const [x,y]=toU(v,...st.draft.hover);ctx.lineTo(x,y)}ctx.stroke();ctx.restore();
    st.draft.pts.forEach(p=>{const [x,y]=toU(v,p[0],p[1]);ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fillStyle='#ffde00';ctx.fill()})}
  const mpu=mPerUnit(v);$('scaleTxt').textContent=mpu?`약 1:${Math.round(mpu*W0/(st.sheet[0]/1000)/100)*100} (가로 ${st.sheet[0]/10}cm 기준) · 화면 폭 ${(mpu*W0/1000).toFixed(2)} km`:'';
  updStrip();expInfo()}
function handles(o){const v=st.view;
  if(o.type==='river'||o.type==='expn')return o.pts.map((p,i)=>{const [x,y]=toU(v,p[0],p[1]);return {x,y,k:'pt',i}});
  if(o.type==='site'&&o._circ){const [cx,cy,r]=o._circ;return [{x:cx+r*Math.SQRT1_2,y:cy+r*Math.SQRT1_2*(o.shape==='rect'?(o.ry||1):1),k:'r'}]}
  return []}

/* ---------- 내보내기 ---------- */
function expDims(){const wcm=clamp(parseFloat($('wcm').value)||15,3,60),dpi=+$('dpi').value;const W=Math.round(wcm/2.54*dpi),H=Math.round(W*st.H0/W0);return {wcm,dpi,W,H,hcm:wcm*st.H0/W0}}
function expInfo(){const d=expDims();$('expinfo').textContent=`저장 크기: 지도 ${d.W}×${d.H}px (${d.wcm}×${d.hcm.toFixed(1)}cm, ${d.dpi}dpi) + 아래 출처 띠. 한글에 넣으면 가로 ${d.wcm}cm로 들어갑니다.`}
function wrapLines(g,text,maxW){const words=text.split(' · ');const out=[];let cur='';for(const w of words){const t=cur?cur+' · '+w:w;if(g.measureText(t).width>maxW&&cur){out.push(cur);cur=w}else cur=t}if(cur)out.push(cur);return out}
async function renderExport(){
  const d=expDims();const k=d.W/W0;
  await document.fonts.load(font(20,700)+'','가나다');await document.fonts.load(font(20,900),'가나다');
  // 타일 미리 받기
  const tmp=document.createElement('canvas');tmp.width=8;tmp.height=8;const tg=tmp.getContext('2d');tg.setTransform(k,0,0,k,0,0);
  const used=drawBase(tg,st.view,k,true);
  await Promise.race([Promise.all(used.map(t=>t.p)),new Promise(r=>setTimeout(r,25000))]);
  const fsz=Math.max(11,Math.round(d.W*0.0105)),pad=Math.round(fsz*0.6);
  const c=document.createElement('canvas');const g=c.getContext('2d');g.font=`400 ${fsz}px ${FONT}`;
  const src=sources(),cred=st.credit?CREDIT:'';const avail=d.W-pad*2;
  let lines=wrapLines(g,src,avail-(cred?g.measureText(cred).width+fsz*2:0));let credLine=0;
  if(cred&&lines.length>1){lines=wrapLines(g,src,avail);}
  const lastW=g.measureText(lines[lines.length-1]).width;
  if(cred&&lastW+g.measureText(cred).width+fsz*2>avail){lines.push('');credLine=lines.length-1}else credLine=lines.length-1;
  const lh=Math.round(fsz*1.45),sh=pad*2+lh*lines.length-Math.round(fsz*0.45);
  c.width=d.W;c.height=d.H+sh;
  g.setTransform(k,0,0,k,0,0);drawBase(g,st.view,k,true);
  for(const o of st.objs)if(!o.hidden)renderObj(g,o,st.view);
  g.setTransform(1,0,0,1,0,0);g.fillStyle='#fff';g.fillRect(0,d.H,d.W,sh);g.fillStyle='#000';g.fillRect(0,d.H,d.W,Math.max(1,Math.round(d.W/1500)));
  g.fillStyle='#222';g.font=`400 ${fsz}px ${FONT}`;g.textBaseline='top';
  lines.forEach((t,i)=>{g.textAlign='left';g.fillText(t,pad,d.H+pad+i*lh)});
  if(cred){g.textAlign='right';g.fillStyle='#666';g.fillText(cred,d.W-pad,d.H+pad+credLine*lh)}
  const missing=used.filter(t=>!t.ok).length;
  return {c,d,missing,taint:used.some(t=>t.taint&&t.ok)}}
/* PNG에 dpi(pHYs) 기록 → 한글·워드에 넣으면 지정한 cm로 들어감 */
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return b=>{let c=0xffffffff;for(const x of b)c=t[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0}})();
function withDpi(buf,dpi){const ppm=Math.round(dpi/0.0254);const ch=new Uint8Array(21);const dv=new DataView(ch.buffer);dv.setUint32(0,9);ch.set([112,72,89,115],4);dv.setUint32(8,ppm);dv.setUint32(12,ppm);ch[16]=1;dv.setUint32(17,CRC(ch.subarray(4,17)));
  const a=new Uint8Array(buf);const out=new Uint8Array(a.length+21);out.set(a.subarray(0,33));out.set(ch,33);out.set(a.subarray(33),54);return out}
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
async function savePng(){
  if(st.base==='img'&&!st.imgSrc.trim()){alert('내 이미지 바탕은 이미지 출처를 적어야 저장할 수 있습니다.');$('imgSrc').focus();return}
  if(st.base==='img'&&!st.img){alert('바탕 이미지를 먼저 고르세요.');return}
  const b=$('savePng');b.disabled=true;b.textContent='만드는 중…';
  try{const {c,d,missing}=await renderExport();
    let blob;try{blob=await new Promise((res,rej)=>c.toBlob(x=>x?res(x):rej(new Error('PNG 변환 실패')),'image/png'))}
    catch(e){alert('바탕지도 서버가 그림 저장을 허용하지 않아 PNG를 만들지 못했습니다. 바탕을 "일반지도"로 바꾸거나 화면 캡처를 "내 이미지"로 쓰세요.\n('+e.message+')');return}
    const buf=await blob.arrayBuffer();download(new Blob([withDpi(buf,d.dpi)],{type:'image/png'}),`위치도_${d.wcm}cm_${d.dpi}dpi.png`);
    if(missing)setStat(`바탕 타일 ${missing}장을 받지 못한 채 저장했습니다. 빈 곳이 있으면 다시 저장하세요.`,true)}
  catch(e){alert('저장 실패: '+e.message)}
  finally{b.disabled=false;b.textContent='PNG 저장'}}

/* ---------- 상태 문구 ---------- */
let statT=0;function setStat(t,keep){$('mstat').textContent=t;clearTimeout(statT);if(!keep&&t)statT=setTimeout(()=>$('mstat').textContent='',4000)}

/* ---------- 되돌리기 ---------- */
const H={past:[],fut:[]};
const snap=()=>JSON.stringify(st.objs,(k,v)=>k.startsWith('_')?undefined:v);
let last=snap();
function commit(){const s=snap();if(s===last)return;H.past.push(last);if(H.past.length>200)H.past.shift();H.fut=[];last=s;persist()}
function undo(){if(!H.past.length)return;H.fut.push(last);last=H.past.pop();st.objs=JSON.parse(last);if(!st.objs.find(o=>o.id===st.sel))st.sel=null;after()}
function redo(){if(!H.fut.length)return;H.past.push(last);last=H.fut.pop();st.objs=JSON.parse(last);after()}
function after(){persist();draw();props();autoList()}
let pT=0;function persist(){clearTimeout(pT);pT=setTimeout(()=>{try{localStorage.setItem('lm_proj',JSON.stringify(projData(false)))}catch(e){}},400)}
function projData(withImg){return {v:1,locked:!!st.locked,sheet:st.sheet,view:st.view,base:st.base,objs:JSON.parse(snap()),imgSrc:st.imgSrc,credit:st.credit,img:withImg?st.imgData:undefined}}

/* ---------- 객체 만들기 ---------- */
function mk(type,props){const o=Object.assign({id:uid(),type,text:TYPES[type].def,size:1},props);
  if(type==='site'){const ru=45*(o.size||1);o.r=o.r??ru/wsz(st.view);o.bx=o.bx??ru+70;o.by=o.by??-(ru+48)}
  if(type==='compass'){o.ux=o.ux??W0-90;o.uy=o.uy??90}
  if(type==='scale'){o.ux=o.ux??40;o.uy=o.uy??st.H0-40}
  if(type==='shield'){o.kind=o.kind||'nat'}
  return o}

/* ---------- 마우스·터치 ---------- */
let drag=null;
function evU(e){const r=cv.getBoundingClientRect();return [(e.clientX-r.left)/r.width*W0,(e.clientY-r.top)/r.height*st.H0]}
function hitObj(ux,uy){
  const s=st.objs.find(o=>o.id===st.sel);
  if(s)for(const h of handles(s))if(Math.hypot(h.x-ux,h.y-uy)<10)return {o:s,h};
  for(let i=st.objs.length-1;i>=0;i--){const o=st.objs[i];if(o.hidden||!o._bb)continue;
    if(o._cs){if(o._cs.some(c=>Math.hypot(c[0]-ux,c[1]-uy)<c[2]+3))return {o};continue}
    if(o.type==='site'){const b=o._box;if(b&&ux>=b[0]&&ux<=b[2]&&uy>=b[1]&&uy<=b[3])return {o,part:'box'};const [cx,cy,r]=o._circ;
      if(o.shape==='rect'?(Math.abs(ux-cx)<=r+6&&Math.abs(uy-cy)<=r*(o.ry||1)+6):Math.hypot(ux-cx,uy-cy)<=r+6)return {o,part:'body'};continue}
    const b=o._bb;if(ux>=b[0]-3&&ux<=b[2]+3&&uy>=b[1]-3&&uy<=b[3]+3)return {o}}
  return null}
cv.addEventListener('pointerdown',e=>{if(e.button&&e.button!==0)return;cv.setPointerCapture(e.pointerId);const [ux,uy]=evU(e);const [mx,my]=fromU(st.view,ux,uy);
  if(st.mode==='range'){st.rangeDraft={a:[ux,uy],b:[ux,uy]};return}
  if(st.mode.startsWith('draw:')){if(!st.draft)st.draft={type:st.mode.slice(5),pts:[]};const P=st.draft.pts;const lp=P[P.length-1];
    if(!lp||Math.hypot(...toU(st.view,...lp).map((a,i)=>a-[ux,uy][i]))>3)P.push([mx,my]);draw();return}
  if(st.mode.startsWith('add:')){const type=st.mode.slice(4);let o;
    if(type==='compass'||type==='scale')o=mk(type,{ux,uy});else o=mk(type,{x:mx,y:my});
    if(type==='site'){const old=st.objs.find(q=>q.type==='site'&&!q.auto);/* 여러 개 허용 */}
    st.objs.push(o);st.sel=o.id;setMode('select');commit();draw();props();const ti=$('p_text');if(ti){ti.focus();ti.select()}return}
  const h=hitObj(ux,uy);
  if(h){st.sel=h.o.id;drag={kind:'obj',o:h.o,h:h.h,part:h.part,u0:[ux,uy],m0:[mx,my],orig:JSON.parse(JSON.stringify(h.o,(k,v)=>k.startsWith('_')?undefined:v)),moved:false};cv.classList.add('move');props();autoList();draw();return}
  if(st.sel){st.sel=null;props();autoList()}
  if(st.locked){draw();return}
  drag={kind:'pan',c:[e.clientX,e.clientY],v0:{...st.view},moved:false};cv.classList.add('grabbing');draw()});
cv.addEventListener('pointermove',e=>{const [ux,uy]=evU(e);
  if(st.rangeDraft){let b=[clamp(ux,0,W0),clamp(uy,0,st.H0)];if($('keepRatio').checked){const a=st.rangeDraft.a,w=b[0]-a[0],r=st.H0/W0;b=[b[0],a[1]+Math.sign(b[1]-a[1]||1)*Math.abs(w)*r]}st.rangeDraft.b=b;sched();return}
  if(st.draft){st.draft.hover=fromU(st.view,ux,uy);sched();return}
  if(!drag){if(st.mode==='select')cv.style.cursor=hitObj(ux,uy)?'move':'';return}
  if(drag.kind==='pan'){const r=cv.getBoundingClientRect();const dx=(e.clientX-drag.c[0])/r.width*W0,dy=(e.clientY-drag.c[1])/r.height*st.H0;if(Math.hypot(dx,dy)>1)drag.moved=true;
    st.view.x=drag.v0.x-dx/wsz(st.view);st.view.y=drag.v0.y-dy/wsz(st.view);sched();return}
  const o=drag.o,O=drag.orig,dux=ux-drag.u0[0],duy=uy-drag.u0[1],dmx=dux/wsz(st.view),dmy=duy/wsz(st.view);drag.moved=true;
  if(drag.h){if(drag.h.k==='pt'){o.pts[drag.h.i]=[O.pts[drag.h.i][0]+dmx,O.pts[drag.h.i][1]+dmy]}
    else if(drag.h.k==='r'){const [cx,cy]=toU(st.view,o.x,o.y);o.r=Math.max(4,Math.hypot(ux-cx,uy-cy))/wsz(st.view)}}
  else if(o.type==='site'&&drag.part==='box'){o.bx=O.bx+dux;o.by=O.by+duy}
  else if(o.pts){o.pts=O.pts.map(p=>[p[0]+dmx,p[1]+dmy])}
  else if(o.ux!=null){o.ux=O.ux+dux;o.uy=O.uy+duy}
  else{o.x=O.x+dmx;o.y=O.y+dmy}
  sched()});
cv.addEventListener('pointerup',()=>{if(st.rangeDraft){applyRange();return}if(drag&&drag.kind==='obj'&&drag.moved){commit();props()}if(drag&&drag.kind==='pan')persist();drag=null;cv.classList.remove('grabbing','move')});
cv.addEventListener('dblclick',e=>{if(st.draft){finishDraft();e.preventDefault()}});
cv.addEventListener('wheel',e=>{if(st.locked)return;e.preventDefault();const [ux,uy]=evU(e);zoomAt(ux,uy,-e.deltaY*0.0022)},{passive:false});
function zoomAt(ux,uy,dz){if(st.locked)return;const v=st.view;const [mx,my]=fromU(v,ux,uy);const lim=isGeo()?[5,19.6]:[v.zmin??-3,(v.zmin??0)+6];v.z=clamp(v.z+dz,lim[0],lim[1]);
  v.x=mx-(ux-W0/2)/wsz(v);v.y=my-(uy-st.H0/2)/wsz(v);sched();persist()}
$('zin').onclick=()=>zoomAt(W0/2,st.H0/2,0.5);$('zout').onclick=()=>zoomAt(W0/2,st.H0/2,-0.5);
function finishDraft(){const d=st.draft;st.draft=null;if(d&&d.pts.length>=2){const o=mk(d.type,{pts:d.pts});st.objs.push(o);st.sel=o.id;commit();props();const ti=$('p_text');if(ti){ti.focus();ti.select()}}setMode('select');draw()}
document.addEventListener('keydown',e=>{const tag=(e.target.tagName||'').toLowerCase();const typing=tag==='input'||tag==='textarea'||tag==='select';
  if(e.key==='Escape'){st.draft=null;setMode('select');draw();return}
  if(e.key==='Enter'&&st.draft&&!typing){finishDraft();return}
  if(typing)return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();return}
  const o=st.objs.find(x=>x.id===st.sel);if(!o)return;
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();delSel();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();dupSel();return}
  const ar={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(ar){e.preventDefault();const s=e.shiftKey?10:1,dx=ar[0]*s,dy=ar[1]*s,w=wsz(st.view);
    if(o.pts)o.pts=o.pts.map(p=>[p[0]+dx/w,p[1]+dy/w]);else if(o.ux!=null){o.ux+=dx;o.uy+=dy}else{o.x+=dx/w;o.y+=dy/w}commit();draw()}});
function delSel(){st.objs=st.objs.filter(o=>o.id!==st.sel);st.sel=null;commit();after()}
function dupSel(){const o=st.objs.find(x=>x.id===st.sel);if(!o)return;const c=JSON.parse(JSON.stringify(o,(k,v)=>k.startsWith('_')?undefined:v));c.id=uid();c.auto=false;const d=20/wsz(st.view);
  if(c.pts)c.pts=c.pts.map(p=>[p[0]+d,p[1]+d]);else if(c.ux!=null){c.ux+=20;c.uy+=20}else{c.x+=d;c.y+=d}st.objs.push(c);st.sel=c.id;commit();after()}

/* ---------- 팔레트 ---------- */
const PAL=['sigun','emd','fac','mtn','river','expn','shield:exp','shield:nat','shield:loc','shield:city','site','compass','scale','text'];
const PAL_NAME={'shield:exp':'고속국도 표지','shield:nat':'일반국도 표지','shield:loc':'지방도 표지','shield:city':'시도·군도 표지'};
function palPreview(c,key){const d=window.devicePixelRatio||1,w=c.clientWidth||120,h=30;c.width=w*d;c.height=h*d;const g=c.getContext('2d');const k=d*0.62;g.setTransform(k,0,0,k,0,0);
  const W=w/0.62,Hh=h/0.62,cx=W/2,cy=Hh/2;const [t,kind]=key.split(':');const o={type:t,text:t==='shield'?({exp:'1',nat:'43',loc:'20',city:'66'}[kind]):({sigun:'계룡시',emd:'두마면',fac:'두마초교',mtn:'왕대산',river:'두계천',expn:'호남고속',site:'과업위치',text:'글자'})[t]||'',size:0.72,kind};
  const S=STYLE[t];
  if(t==='sigun'||t==='emd')charBoxes(g,o,S,cx,cy);
  else if(t==='shield')shield(g,o,S,cx,cy);
  else if(t==='river'||t==='expn')pathChars(g,o,S,[[10,cy+6],[W-10,cy-6]]);
  else if(t==='mtn'){const tt=S.tri*0.72;g.beginPath();g.moveTo(cx-40,cy-tt*0.55);g.lineTo(cx-40+tt*0.55,cy+tt*0.42);g.lineTo(cx-40-tt*0.55,cy+tt*0.42);g.closePath();g.fillStyle=S.fill;g.fill();haloText(g,['왕대산'],cx-40+tt*0.75,cy,S.fs*0.72,S.text,S.halo,S.fs*0.2,0,'left')}
  else if(t==='fac'||t==='text')haloText(g,[o.text],cx,cy,S.fs*0.72,S.text,S.halo,S.fs*0.22);
  else if(t==='site'){g.fillStyle=S.fill;g.fillRect(cx-46,cy-14,92,28);g.lineWidth=3;g.strokeStyle=S.line;g.strokeRect(cx-44,cy-12,88,24);g.fillStyle=S.text;g.font=font(17,900);g.textAlign='center';g.textBaseline='middle';g.fillText('과 업 위 치',cx,cy+1)}
  else if(t==='compass')compass(g,{ux:cx,uy:cy,size:0.36},S);
  else if(t==='scale'){g.fillStyle='#000';g.fillRect(cx-60,cy,30,7);g.fillRect(cx,cy,30,7);g.fillStyle='#fff';g.fillRect(cx-30,cy,30,7);g.fillRect(cx+30,cy,30,7);g.strokeStyle='#000';g.strokeRect(cx-60,cy,120,7)}}
function buildPal(){const p=$('pal');p.innerHTML='';PAL.forEach(key=>{const [t]=key.split(':');const b=document.createElement('button');b.type='button';b.dataset.k=key;
  b.innerHTML=`<canvas></canvas><span>${esc(PAL_NAME[key]||TYPES[t].name)}</span>`;b.onclick=()=>{const m=TYPES[t].path?'draw:'+t:'add:'+key;setMode(b.classList.contains('on')?'select':m)};p.appendChild(b)});
  requestAnimationFrame(()=>p.querySelectorAll('button').forEach(b=>palPreview(b.querySelector('canvas'),b.dataset.k)))}
function setMode(m){
  if(m.startsWith('add:shield')){st.mode='add:shield';st.shieldKind=m.split(':')[2]}else st.mode=m;
  if(!m.startsWith('draw:'))st.draft=null;
  document.querySelectorAll('#pal button').forEach(b=>{const k=b.dataset.k,[t]=k.split(':');b.classList.toggle('on',m===(TYPES[t].path?'draw:'+t:'add:'+k))});
  cv.classList.toggle('add',m!=='select');const rb=$('rangeBtn');if(rb)rb.classList.toggle('fill',m==='range');if(m!=='range')st.rangeDraft=null;
  $('palhint').textContent=m.startsWith('draw:')?'선을 따라 점을 찍으세요. 두 번 누르거나 Enter로 끝냅니다. Esc는 취소.':m.startsWith('add:')?'지도를 눌러 놓을 자리를 정하세요. Esc는 취소.':'단추를 고르고 지도를 누르세요. 하천·고속도로 이름은 선을 따라 점을 여러 번 찍고 두 번 눌러(또는 Enter) 끝냅니다.'}
// 표지 종류는 add 시에 반영
const _mk=mk;mk=function(type,p){if(type==='shield'&&!(p&&p.kind))p=Object.assign({},p,{kind:st.shieldKind||'nat',text:{exp:'251',loc:'20',city:'66'}[st.shieldKind]||'4'});return _mk(type,p)};

/* ---------- 속성 패널 ---------- */
function props(){const o=st.objs.find(x=>x.id===st.sel);const P=$('props');if(!o){P.innerHTML='';stylePanel(null);return}
  const T=TYPES[o.type];let h=`<div class="kv"><span>종류</span><b>${esc(T.name)}${o.auto?' <small style="color:var(--sub);font-weight:400">(자동)</small>':''}</b></div>`;
  if(o.type!=='compass'&&o.type!=='scale')h+=`<label class="f" for="p_text">${o.type==='shield'?'노선 번호':'글자'}${o.type==='fac'||o.type==='text'?' (줄바꿈 가능)':''}</label>${o.type==='fac'||o.type==='text'?`<textarea id="p_text">${esc(o.text)}</textarea>`:`<input type="text" id="p_text" value="${esc(o.text)}">`}`;
  if(o.type==='shield')h+=`<label class="f">표지 종류</label><div class="seg" id="p_kind"><button data-k="exp">고속국도</button><button data-k="nat">일반국도</button><button data-k="loc">지방도</button><button data-k="city">시도·군도</button></div>`;
  h+=`<label class="f">크기 <span id="p_sizev">${Math.round((o.size||1)*100)}%</span></label><input type="range" id="p_size" min="0.4" max="2.5" step="0.05" value="${o.size||1}">`;
  if(['sigun','emd','river','expn'].includes(o.type))h+=`<label class="f">글자 간격 <span id="p_gapv">${Math.round((o.gap??1)*100)}%</span></label><input type="range" id="p_gap" min="0" max="3" step="0.05" value="${o.gap??1}">`;
  if(['sigun','emd','fac','mtn','shield','compass','text'].includes(o.type))h+=`<label class="f">회전 <span id="p_rotv">${o.rot||0}°</span></label><input type="range" id="p_rot" min="-90" max="90" step="1" value="${o.rot||0}">`;
  if(T.path)h+=`<label class="f">선 위 위치 (앞뒤로 밀기)</label><input type="range" id="p_off" min="-400" max="400" step="2" value="${o.off||0}">
    <div class="row" style="margin-top:8px"><button class="btn sm" id="p_rev">글자 방향 뒤집기</button><label style="font-size:13px;display:flex;gap:4px;align-items:center"><input type="checkbox" id="p_follow" ${o.follow?'checked':''}>선 방향으로 기울이기</label></div>
    <p class="note">파란 점을 끌어 선 모양을 고칩니다.</p>`;
  if(o.type==='site'){const m=mPerUnit(st.view);h+=`<label class="f">모양</label><div class="seg" id="p_shape"><button data-s="circle">원</button><button data-s="rect">사각형</button></div>`+
    (o.shape==='rect'?`<label class="f">세로/가로 비</label><input type="range" id="p_ry" min="0.3" max="3" step="0.05" value="${o.ry||1}">`:'')+
    (m?`<p class="note">원 반지름 약 ${Math.round(o.r*wsz(st.view)*m)} m · 테두리의 파란 점을 끌어 크기를 바꿉니다. 제목 상자는 따로 끌어 옮깁니다.</p>`:'')+
    `<label style="font-size:13px;display:flex;gap:4px;align-items:center;margin-top:6px"><input type="checkbox" id="p_nolead" ${o.noLead?'checked':''}>지시선 없애기</label>`}
  if(o.type==='compass')h+=`<label style="font-size:13px;display:flex;gap:4px;align-items:center;margin-top:6px"><input type="checkbox" id="p_n" ${o.showN!==false?'checked':''}>N(북쪽) 글자 넣기</label>`;
  if(o.type==='compass')h+=`<label class="f">진하기 <span id="p_alv">${Math.round((STYLE.compass.alpha??1)*100)}%</span></label><input type="range" id="p_al" min="0.2" max="1" step="0.05" value="${STYLE.compass.alpha??1}"><p class="note">PNG에도 그대로 들어가고, 회사 스타일로 이 브라우저에 저장됩니다.</p>`;
  if(o.type==='text')h+=`<div class="colors" style="margin-top:8px"><label>글자<input type="color" id="p_col" value="${o.col||STYLE.text.text}"></label><label>외곽<input type="color" id="p_halo" value="${o.halo||STYLE.text.halo}"></label></div>`;
  h+=`<div class="row" style="margin-top:12px"><button class="btn sm" id="p_dup">복제</button><button class="btn sm" id="p_up">맨 앞으로</button><button class="btn sm" id="p_del" style="border-color:#e60012;color:#e60012">지우기</button></div>`;
  P.innerHTML=h;
  const bind=(id,ev,fn)=>{const el=$(id);if(el)el.addEventListener(ev,fn)};
  bind('p_text','input',e=>{o.text=e.target.value;draw();autoList()});bind('p_text','change',commit);
  bind('p_size','input',e=>{o.size=+e.target.value;$('p_sizev').textContent=Math.round(o.size*100)+'%';draw()});bind('p_size','change',commit);
  bind('p_gap','input',e=>{o.gap=+e.target.value;$('p_gapv').textContent=Math.round(o.gap*100)+'%';draw()});bind('p_gap','change',commit);
  bind('p_al','input',e=>{STYLE.compass.alpha=+e.target.value;$('p_alv').textContent=Math.round(STYLE.compass.alpha*100)+'%';draw()});bind('p_al','change',()=>{saveStyle();commit()});
  bind('p_rot','input',e=>{o.rot=+e.target.value;$('p_rotv').textContent=o.rot+'°';draw()});bind('p_rot','change',commit);
  bind('p_off','input',e=>{o.off=+e.target.value;draw()});bind('p_off','change',commit);
  bind('p_ry','input',e=>{o.ry=+e.target.value;draw()});bind('p_ry','change',commit);
  bind('p_rev','click',()=>{o.rev=!o.rev;commit();draw()});
  bind('p_follow','change',e=>{o.follow=e.target.checked;commit();draw()});
  bind('p_nolead','change',e=>{o.noLead=e.target.checked;commit();draw()});
  bind('p_n','change',e=>{o.showN=e.target.checked;commit();draw()});
  bind('p_col','input',e=>{o.col=e.target.value;draw()});bind('p_col','change',commit);
  bind('p_halo','input',e=>{o.halo=e.target.value;draw()});bind('p_halo','change',commit);
  bind('p_dup','click',dupSel);bind('p_del','click',delSel);
  bind('p_up','click',()=>{st.objs=st.objs.filter(x=>x!==o).concat([o]);commit();draw()});
  document.querySelectorAll('#p_kind button').forEach(b=>{b.classList.toggle('on',b.dataset.k===(o.kind||'nat'));b.onclick=()=>{o.kind=b.dataset.k;commit();props();draw()}});
  document.querySelectorAll('#p_shape button').forEach(b=>{b.classList.toggle('on',b.dataset.s===(o.shape||'circle'));b.onclick=()=>{o.shape=b.dataset.s;commit();props();draw()}});
  stylePanel(o.type)}
function stylePanel(type){const P=$('stylePanel');if(!type){P.innerHTML='<p class="note">지도에서 항목을 고르면 그 종류의 스타일이 나옵니다.</p>';return}
  const S=STYLE[type];const keys=Object.keys(S).filter(k=>typeof S[k]==='string'&&S[k].startsWith('#'));
  P.innerHTML=`<div style="font-size:13px;font-weight:600;margin-bottom:6px">${esc(TYPES[type].name)} — 이 종류 전체에 적용</div><div class="colors">`+keys.map(k=>`<label>${COLOR_LABEL[k]||k}<input type="color" data-k="${k}" value="${S[k]}"></label>`).join('')+'</div>';
  P.querySelectorAll('input[type=color]').forEach(i=>{i.oninput=()=>{S[i.dataset.k]=i.value;draw()};i.onchange=()=>{saveStyle();buildPal()}})}
$('styExp').onclick=()=>download(new Blob([JSON.stringify({kind:'location-map-style',v:1,style:STYLE},null,1)],{type:'application/json'}),'위치도_회사스타일.json');
$('styImp').onclick=()=>$('styFile').click();
$('styFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const j=JSON.parse(await f.text());const s=j.style||j;for(const k in STYLE)if(s[k])Object.assign(STYLE[k],s[k]);saveStyle();buildPal();props();draw();setStat('스타일을 불러왔습니다.')}catch(err){alert('스타일 파일을 읽지 못했습니다.')}e.target.value=''};
$('styReset').onclick=()=>{if(!confirm('스타일을 기본값으로 되돌릴까요?'))return;STYLE=JSON.parse(JSON.stringify(STYLE0));saveStyle();buildPal();props();draw()};

/* ---------- 바탕 선택 ---------- */
function setBase(b,quiet){
  if((b==='sat'||b==='hyb')&&!st.vwKey&&!quiet){$('keyIn').value='';$('keyDlg').showModal();st.pendingBase=b;return}
  st.base=b;document.querySelectorAll('#baseSeg button').forEach(x=>x.classList.toggle('on',x.dataset.b===b));$('imgBox').hidden=b!=='img';
  ['addrgo','autogo','goXY'].forEach(id=>$(id).disabled=b==='img');
  if(b==='img'&&st.img)fitImg();
  if((b==='sat'||b==='hyb')&&!st.vwKey)setStat('브이월드 인증키가 없어 일반지도(OpenStreetMap)로 보여 줍니다.',true);else setStat('');
  persist();draw()}
document.querySelectorAll('#baseSeg button').forEach(b=>b.onclick=()=>setBase(b.dataset.b));
$('keyOk').onclick=()=>{const k=$('keyIn').value.trim();if(k){st.vwKey=k;localStorage.setItem('lm_vwkey',k);st.vwErr=0;st.vwOk=0}$('keyDlg').close();setBase(st.pendingBase||'sat',true)};
$('keyCancel').onclick=()=>{$('keyDlg').close();setBase('osm',true)};
$('imgFile').onchange=e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{st.img=im;st.imgData=r.result;fitImg();draw()};im.src=r.result};r.readAsDataURL(f)};
$('imgSrc').oninput=e=>{st.imgSrc=e.target.value;updStrip();persist()};
function fitImg(){const im=st.img;const m=Math.max(im.width,im.height);const z=Math.log2(W0*m/(256*im.width));
  // 판 비율을 이미지 비율에 맞춘다
  st.H0=W0*im.height/im.width;st.sheet=[st.sheet[0],Math.round(st.sheet[0]*im.height/im.width)];
  st.view={x:im.width/m/2,y:im.height/m/2,z,zmin:z-1};draw()}

/* ---------- 판 크기 ---------- */
/* 범위 지정: 끈 사각형이 곧 그림 범위(=자동 채우기·내보내기 범위)가 된다 */
function applyRange(){const {a,b}=st.rangeDraft;st.rangeDraft=null;setMode('select');
  const x0=Math.min(a[0],b[0]),y0=Math.min(a[1],b[1]),x1=Math.max(a[0],b[0]),y1=Math.max(a[1],b[1]);
  if(x1-x0<40||y1-y0<30){setStat('범위가 너무 작습니다. 지도 위를 크게 끌어 사각형을 그리세요.');draw();return}
  const [mx0,my0]=fromU(st.view,x0,y0),[mx1,my1]=fromU(st.view,x1,y1);const asp=(y1-y0)/(x1-x0);
  const wmm=st.sheet[0];st.sheet=[wmm,Math.round(wmm*asp)];st.H0=W0*asp;
  st.view={x:(mx0+mx1)/2,y:(my0+my1)/2,z:Math.log2(W0/(256*(mx1-mx0)))};
  setSheetOpt();setLock(true);persist();draw();
  const m=mPerUnit(st.view);setStat(`범위를 정했습니다${m?` (가로 약 ${(m*W0/1000).toFixed(2)} km)`:''}. 이제 이 범위 안에서만 자동 채우기와 PNG 저장을 합니다. 지도는 고정했습니다.`,true);
  const ag=$('autogo');if(ag){ag.classList.add('fill')}}
function setSheetOpt(){const sel=$('sheetSel');const v=st.sheet.join('x');let o=[...sel.options].find(x=>x.value===v);
  if(!o){[...sel.options].filter(x=>x.dataset.custom).forEach(x=>x.remove());o=new Option(`지정 범위 ${st.sheet[0]/10} × ${st.sheet[1]/10} cm`,v);o.dataset.custom=1;sel.add(o)}sel.value=v}
$('rangeBtn').onclick=()=>{if(!isGeo()&&!st.img){setStat('바탕 이미지를 먼저 고르세요.');return}if(st.mode==='range'){setMode('select');return}
  if(st.locked)setLock(false);setMode('range');setStat('지도를 끌어 그림에 넣을 범위를 사각형으로 그리세요. (Esc 취소)',true)};
$('sheetSel').onchange=()=>{const [w,h]=$('sheetSel').value.split('x').map(Number);st.sheet=[w,h];st.H0=W0*h/w;$('wcm').value=w/10;persist();draw()};
$('wcm').oninput=expInfo;$('dpi').onchange=expInfo;
$('credit').onchange=e=>{st.credit=e.target.checked;updStrip();persist()};
$('savePng').onclick=savePng;
$('copySrc').onclick=async()=>{const t=sources();try{await navigator.clipboard.writeText(t);setStat('출처 문구를 복사했습니다: '+t)}catch(e){prompt('아래 문구를 복사하세요',t)}};
function setLock(on){st.locked=!!on;const b=$('lockBtn');b.classList.toggle('fill',st.locked);b.textContent=st.locked?'🔒 지도 고정됨':'🔓 지도 고정';b.title=st.locked?'눌러서 풀기: 지도를 끌어 옮기고 휠로 확대할 수 있게 됩니다':'지도 이동·확대를 막고 글자·기호만 움직입니다';
  $('zin').disabled=$('zout').disabled=st.locked;cv.classList.toggle('locked',st.locked);if(st.locked)setStat('지도를 고정했습니다. 글자·기호만 움직입니다.');persist()}
$('lockBtn').onclick=()=>setLock(!st.locked);
$('undo').onclick=undo;$('redo').onclick=redo;
$('saveProj').onclick=()=>download(new Blob([JSON.stringify(projData(true))],{type:'application/json'}),'위치도_작업.json');
$('openProj').onclick=()=>$('projFile').click();
$('projFile').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{loadProj(JSON.parse(await f.text()));commit()}catch(err){alert('작업 파일을 읽지 못했습니다.')}e.target.value=''};
$('clearAll').onclick=()=>{if(!st.objs.length||!confirm('지도 위의 글자와 기호를 모두 지울까요? (되돌리기로 살릴 수 있습니다)'))return;st.objs=[];st.sel=null;commit();after()};
function loadProj(j){if(!j||!j.objs)return;st.sheet=j.sheet||st.sheet;st.H0=W0*st.sheet[1]/st.sheet[0];st.view=j.view||st.view;st.objs=j.objs;st.imgSrc=j.imgSrc||'';st.credit=j.credit!==false;
  $('credit').checked=st.credit;$('imgSrc').value=st.imgSrc;setSheetOpt();$('wcm').value=st.sheet[0]/10;
  if(j.img){const im=new Image();im.onload=()=>{st.img=im;st.imgData=j.img;draw()};im.src=j.img}
  setBase(j.base||'sat',true);setLock(j.locked);last=snap();props();autoList();draw()}

/* ---------- 주소 찾기 (읍면동 대표점 색인, 서버 전송 없음) ---------- */
const ADDR=(()=>{
  const SIDO_AL={'서울':'서울특별시','서울시':'서울특별시','부산':'부산광역시','부산시':'부산광역시','대구':'대구광역시','대구시':'대구광역시','인천':'인천광역시','인천시':'인천광역시',
    '광주':'전남광주통합특별시','광주광역시':'전남광주통합특별시','전남':'전남광주통합특별시','전라남도':'전남광주통합특별시','대전':'대전광역시','대전시':'대전광역시','울산':'울산광역시','울산시':'울산광역시',
    '세종':'세종특별자치시','세종시':'세종특별자치시','경기':'경기도','강원':'강원특별자치도','강원도':'강원특별자치도','충북':'충청북도','충남':'충청남도','전북':'전북특별자치도','전라북도':'전북특별자치도',
    '경북':'경상북도','경남':'경상남도','제주':'제주특별자치도','제주도':'제주특별자치도'};
  let IDX=null,PRE=null;
  const SUF=[[/(특별자치시|특별자치도|통합특별시|특별시|광역시|도)$/,'D'],[/[\d·.,]*(동|가)$/,'N'],[/(읍|면)$/,'E'],[/리$/,'R'],[/구$/,'G'],[/(시|군)$/,'S']];
  const split=s=>{for(const [re,k] of SUF){const m=s.match(re);if(m&&m.index>=2)return [s.slice(0,m.index),k]}return [s,'']};
  const hit=(t,n)=>{if(t===n)return 3;const [a,ka]=split(t),[b,kb]=split(n);if(a.length>=2&&a===b){if(!ka||ka===kb)return 2;if(ka+kb==='EN'||ka+kb==='NE')return 1}if(!split(t)[1]&&t.length>=2&&n.startsWith(t))return 1;return 0};
  async function load(url){if(IDX)return IDX;const r=await fetch(url);if(!r.ok)throw new Error('주소 색인을 불러오지 못했습니다 ('+r.status+')');IDX=await r.json();
    const cnt={};IDX.sgg.forEach(([si])=>cnt[si]=(cnt[si]||0)+1);
    PRE=IDX.sgg.map(([si,n])=>({si,sido:IDX.sido[si],parts:n.split(' '),full:n.replace(/ /g,''),only:cnt[si]===1}));return IDX}
  function tokens(q){return q.replace(/[(),\[\]]/g,' ').split(/\s+/).filter(Boolean)}
  function search(q){
    if(!IDX)return [];const T=tokens(q);if(!T.length)return [];
    const sdHit=T.map(t=>{const al=SIDO_AL[t];return IDX.sido.map(s=>al?(al===s?3:0):hit(t,s)>=2?3:0)});
    const isSd=sdHit.map(r=>r.some(Boolean));
    const G=PRE.map(g=>{let sc=0,sg=false,sd=false;const used=new Set();
      T.forEach((t,k)=>{const h=Math.max(hit(t,g.full),...g.parts.map(p=>hit(t,p)));const d=sdHit[k][g.si];
        if(h>=d&&h){sc+=h;sg=true;used.add(k)}else if(d){sc+=1;sd=true;used.add(k)}else if(isSd[k]){sc-=2;used.add(k)}});
      return {sc,sg,sd,used,ok:sg||(sd&&g.only)}});
    const out=[];
    IDX.sgg.forEach(([si,n,la,lo],gi)=>{if(G[gi].ok)out.push({label:`${IDX.sido[si]} ${n}`,lat:la,lon:lo,level:'sgg',score:G[gi].sc+(G[gi].sg?0:2)})});
    IDX.emd.forEach(([gi,n,la,lo])=>{const g=G[gi];let best=0;const sg=IDX.sgg[gi][1];
      T.forEach((t,k)=>{if(!g.used.has(k))best=Math.max(best,hit(t,n))});
      if(best)out.push({label:`${PRE[gi].sido} ${sg} ${n}`,lat:la,lon:lo,level:'emd',score:best+g.sc,sg,em:n})});
    return out.sort((a,b)=>b.score-a.score||(a.level==='sgg'?-1:1)-(b.level==='sgg'?-1:1)).slice(0,8)}
  function hasDetail(q){return tokens(q).some(t=>/\d/.test(t)||/(로|길|리)$/.test(t))}
  async function osm(q){const u='https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=kr&limit=5&accept-language=ko&q='+encodeURIComponent(q);
    const r=await fetch(u,{headers:{'Accept':'application/json'}});if(!r.ok)throw new Error('OpenStreetMap 검색 실패 ('+r.status+')');
    return (await r.json()).map(x=>({label:x.display_name.split(', ').reverse().filter(s=>!/^(대한민국|\d{5})$/.test(s)).join(' '),lat:+(+x.lat).toFixed(5),lon:+(+x.lon).toFixed(5),level:'osm'}))}
  /* 브이월드 지오코더(주소→좌표). 브이월드는 CORS 대신 JSONP(callback)로 부른다. 인증키에 '지오코더 API' 활용이 켜져 있어야 한다 */
  function jsonp(url,ms){return new Promise((res,rej)=>{const cb='__vw'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);const sc=document.createElement('script');
    const end=()=>{delete window[cb];sc.remove();clearTimeout(t)};const t=setTimeout(()=>{end();rej(new Error('브이월드 응답 없음'))},ms||8000);
    window[cb]=j=>{end();res(j)};sc.onerror=()=>{end();rej(new Error('브이월드 연결 실패'))};sc.src=url+'&callback='+cb;document.head.appendChild(sc)})}
  const VWERR={INVALID_KEY:'인증키가 맞지 않음',INCORRECT_KEY:'인증키가 맞지 않음',UNAVAILABLE_KEY:'인증키에 지오코더 API 활용이 켜져 있지 않거나 이 사이트 주소가 등록되지 않음',OVER_REQUEST_LIMIT:'하루 요청 한도 초과',SYSTEM_ERROR:'브이월드 서버 오류'};
  async function vwOne(q,type){const u='https://api.vworld.kr/req/address?service=address&request=getcoord&version=2.0&crs=epsg:4326&refine=true&simple=false&format=json&errorformat=json&type='+type+'&address='+encodeURIComponent(q)+'&key='+encodeURIComponent(st.vwKey||VW_KEY_BUILTIN);
    const j=await jsonp(u);const r=j&&j.response;if(!r)throw new Error('브이월드 응답 형식이 다름');
    if(r.status==='NOT_FOUND')return null;if(r.status!=='OK'){const c=r.error&&r.error.code;const e=new Error(VWERR[c]||((r.error&&r.error.text)||'브이월드 오류')+(c?' ('+c+')':''));e.code=c;throw e}
    const pt=r.result&&r.result.point;if(!pt)return null;const lon=+pt.x,lat=+pt.y;if(!(lat>32&&lat<39.5&&lon>124&&lon<132))return null;
    return {label:(r.refined&&r.refined.text)||q,lat:+lat.toFixed(6),lon:+lon.toFixed(6),level:'vw',kind:type==='road'?'도로명':'지번'}}
  /* 도로명·지번 둘 다 묻고, 주소 꼴에 맞는 쪽을 앞에 */
  async function vworld(q){const roadish=/(로|길)(\s|\d|$)/.test(q);const types=roadish?['road','parcel']:['parcel','road'];
    const rs=await Promise.allSettled(types.map(t=>vwOne(q,t)));const ok=rs.filter(r=>r.status==='fulfilled'&&r.value).map(r=>r.value);
    if(ok.length)return ok;const bad=rs.find(r=>r.status==='rejected');if(bad)throw bad.reason;return []}
  /* 점이 속한 읍면동·시군구 (가장 가까운 대표점) */
  function near(lon,lat){if(!IDX)return null;let b=null,bd=1e9;const c=Math.cos(lat*Math.PI/180);for(const e of IDX.emd){const d=((e[3]-lon)*c)**2+(e[2]-lat)**2;if(d<bd){bd=d;b=e}}
    return b?{emd:b[1],sgg:IDX.sgg[b[0]][1],sido:IDX.sido[IDX.sgg[b[0]][0]],lat:b[2],lon:b[3],gi:b[0]}:null}
  return {load,search,hasDetail,osm,vworld,near,get idx(){return IDX}}
})();
function goTo(lon,lat,z,withSite){const [x,y]=merc(lon,lat);st.view.x=x;st.view.y=y;st.view.z=z;
  if(withSite){let s=st.objs.find(o=>o.type==='site');if(!s){s=mk('site',{x,y});st.objs.push(s)}else{s.x=x;s.y=y}st.sel=s.id;commit();props()}draw();persist()}
function addrPlace(r,list){st.addrHit=r.level==='emd'?r:null;const exact=r.level==='vw'||r.level==='osm';
  if(exact){const [x,y]=merc(r.lon,r.lat);st.pin={x,y,label:r.label}}else st.pin=null;
  goTo(r.lon,r.lat,r.level==='sgg'?13:exact?16.5:15,r.level!=='sgg');prefetch();
  if(list)document.querySelectorAll('#addrres button[data-k]').forEach(b=>b.setAttribute('aria-pressed',String(list[+b.dataset.k]===r)))}
function addrShow(list,q,note){const box=$('addrres');box.hidden=false;
  box.innerHTML=(note?`<span>${note}</span>`:'')+(list.length>1?'<span>후보:</span>'+list.map((r,k)=>`<button type="button" data-k="${k}" aria-pressed="${k===0}">${esc(r.label)}</button>`).join(''):'')+
    (st.pin?'<button type="button" id="pinsite" title="과업위치 원의 중심을 핀 자리로 옮깁니다">원을 핀에 맞추기</button><button type="button" id="pinoff">핀 지우기</button>':'')+
    (ADDR.hasDetail(q)&&!list.some(r=>r.level==='osm')?'<button type="button" id="addrosm" title="입력한 주소를 OpenStreetMap(nominatim.openstreetmap.org)에 보내 번지·도로명까지 찾습니다">번지까지 찾기 (OpenStreetMap)</button>':'');
  box.querySelectorAll('button[data-k]').forEach(b=>b.onclick=()=>{addrPlace(list[+b.dataset.k],list);addrShow(list,q,note)});
  const ps=$('pinsite');if(ps)ps.onclick=()=>{const s=st.objs.find(o=>o.type==='site');if(s&&st.pin){s.x=st.pin.x;s.y=st.pin.y;st.sel=s.id;commit();props();draw();persist()}};
  const po=$('pinoff');if(po)po.onclick=()=>{st.pin=null;draw();addrShow(list,q,'')};
  const o=$('addrosm');if(o)o.onclick=async()=>{o.disabled=true;o.textContent='찾는 중…';
    try{const r=await ADDR.osm(q);if(!r.length){o.textContent='OpenStreetMap에서도 못 찾았습니다';return}addrPlace(r[0],r);addrShow(r,q,'OpenStreetMap 결과로 옮겼습니다. 과업위치 원을 끌어 바로잡으세요.')}
    catch(e){o.textContent='OpenStreetMap 연결 실패';o.title=e.message}}}
async function addrGo(){const q=$('addr').value.trim();if(!q)return;
  try{await ADDR.load('data/addr_emd.json')}catch(e){addrShow([],q,esc(e.message));return}
  let vwNote='';
  if(ADDR.hasDetail(q)){const b=$('addrgo');b.disabled=true;b.textContent='찾는 중…';
    try{const r=await ADDR.vworld(q);if(r.length){addrPlace(r[0],r);addrShow(r,q,`${esc(r[0].kind)} 주소 자리에 핀을 꽂고 과업위치 원을 놓았습니다(브이월드 지오코더).`);return}vwNote='브이월드에서 이 주소를 못 찾아 읍면동 대표점으로 갔습니다. 주소를 "시군 읍면 리 번지"나 "도로명 건물번호" 꼴로 넣어 보세요. '}
    catch(e){vwNote='정확한 주소 찾기 실패: '+esc(e.message)+'. 읍면동 대표점으로 갔습니다. '}
    finally{b.disabled=false;b.textContent='찾기'}}
  const list=ADDR.search(q);
  if(!list.length){st.pin=null;addrShow([],q,vwNote+'읍면동이나 시군구 이름을 찾지 못했습니다. 예: "계룡시 두마면", "거창읍".');return}
  addrPlace(list[0],list);
  const tie=list[1]&&list[1].score===list[0].score&&list[1].level===list[0].level;
  addrShow(list,q,vwNote+(tie?'같은 이름이 여러 곳 있어 첫 후보로 갔습니다. 맞는 곳을 고르세요.':list[0].level==='sgg'?'시군구 대표점으로 갔습니다.':'읍면동 대표점에 과업위치 원을 놓았습니다(실제 자리와 수 km 다를 수 있음). 원을 끌어 맞추세요.'))}
$('addrgo').onclick=addrGo;$('addr').addEventListener('keydown',e=>{if(e.key==='Enter')addrGo()});
$('goXY').onclick=()=>{const la=parseFloat($('lat').value),lo=parseFloat($('lon').value);if(!(la>32.5&&la<39&&lo>124&&lo<131.5)){alert('위도 32.5~39, 경도 124~131.5 범위의 십진수 좌표를 넣으세요.');return}goTo(lo,la,15,true);prefetch()};

/* ---------- 자동 채우기 ---------- */
function measureAll(){const c=document.createElement('canvas');c.width=c.height=2;const g=c.getContext('2d');for(const o of st.objs)if(!o.hidden)renderObj(g,o,st.view)}
const ovl=(a,b,m=4)=>a&&b&&a[0]<b[2]+m&&a[2]>b[0]-m&&a[1]<b[3]+m&&a[3]>b[1]-m;
const inSheet=(b,m=6)=>b[0]>=m&&b[1]>=m&&b[2]<=W0-m&&b[3]<=st.H0-m;
function bbOf(o){const c=document.createElement('canvas').getContext('2d');renderObj(c,o,st.view);return o._bb}
/* 후보 자리를 돌며 겹치지 않는 곳에 둔다. 못 찾으면 숨김으로 둔다 */
function placeFree(o,cands,taken){for(const [x,y] of cands){Object.assign(o,{x,y});const b=bbOf(o);if(inSheet(b)&&!taken.some(t=>ovl(b,t))){taken.push(b);return true}}
  Object.assign(o,{x:cands[0][0],y:cands[0][1]});o.hidden=true;return false}
function bboxGeo(){const [x0,y0]=fromU(st.view,0,0),[x1,y1]=fromU(st.view,W0,st.H0);const [w,n]=unmerc(x0,y0),[e,s]=unmerc(x1,y1);return {s,w,n,e}}
/* 서버를 4초 간격으로 하나씩 더 부른다(헤지 요청). 먼저 온 정상 답을 쓰고 나머지는 끊는다.
   서버마다 결과(성공·오류·시간 초과)를 모아 실패 시 그대로 보여 준다 */
const OVP_LOG=[];
function overpass(q,tag){return new Promise((resolve,reject)=>{const t0=Date.now();const acs=[],res=OVERPASS.map(()=>null);let done=false,started=0;const timers=[];
  const finish=(ok,val)=>{if(done)return;done=true;timers.forEach(clearTimeout);acs.forEach(a=>a&&a.abort());
    OVP_LOG.push({tag,t:Date.now()-t0,res:OVERPASS.map((s,i)=>({name:s[0],r:res[i]||(i<started?'끊음':'안 물어봄')}))});ok?resolve(val):reject(val)};
  const fail=(i,why)=>{if(res[i])return;res[i]=why;if(res.every((r,k)=>r||k>=OVERPASS.length)&&!done){const m=new Error(OVERPASS.map((s,k)=>s[0]+' '+res[k]).join(', '));m.perServer=true;finish(false,m)}else if(!done&&started<OVERPASS.length&&res.slice(0,started).every(Boolean))launch()};
  const launch=()=>{if(done||started>=OVERPASS.length)return;const i=started++;const [,url]=OVERPASS[i];const ac=new AbortController();acs[i]=ac;const s0=Date.now();
    const to=setTimeout(()=>{ac.abort();fail(i,'시간 초과('+Math.round(OVP_EACH/1000)+'초)')},OVP_EACH);timers.push(to);
    fetch(url,{method:'POST',body:'data='+encodeURIComponent(q),headers:{'Content-Type':'application/x-www-form-urlencoded'},signal:ac.signal})
      .then(async r=>{if(!r.ok)throw new Error((r.status===429?'거절(요청 많음)':r.status===504?'서버 시간 초과':'오류')+' '+r.status);const j=await r.json();
        if(j.remark&&!(j.elements||[]).length)throw new Error('처리 실패');return j})
      .then(j=>{clearTimeout(to);res[i]='성공 '+((Date.now()-s0)/1000).toFixed(1)+'초';finish(true,j)})
      .catch(e=>{clearTimeout(to);if(e.name==='AbortError')return;fail(i,e.message==='Failed to fetch'||e.name==='TypeError'?'연결 실패':e.message)});
    if(started<OVERPASS.length)timers.push(setTimeout(launch,OVP_GAP))};
  timers.push(setTimeout(()=>{if(done)return;OVERPASS.forEach((s,i)=>{if(!res[i]&&i<started)res[i]='시간 초과'});const m=new Error(OVERPASS.map((s,k)=>s[0]+' '+(res[k]||'안 물어봄')).join(', '));m.perServer=true;finish(false,m)},OVP_ALL));
  launch()})}
/* 받은 범위 저장: 화면이 그 안에 들어 있으면 다시 받지 않는다 */
const OC=[];
const inBox=(a,b)=>a.s>=b.s&&a.n<=b.n&&a.w>=b.w&&a.e<=b.e;
function grow(b,f){const dy=(b.n-b.s)*(f-1)/2,dx=(b.e-b.w)*(f-1)/2;return {s:b.s-dy,n:b.n+dy,w:b.w-dx,e:b.e+dx}}
/* 선(도로·하천)과 점(산·시설) 두 요청으로 나눠 따로 받는다. 한쪽만 와도 쓴다 */
function osmData(b){const hit=OC.find(c=>inBox(b,c.b));if(hit)return hit.p;const big=grow(b,1.2);const Q=oqlQuery(big);
  const p=Promise.allSettled([overpass(Q.lines,'선'),overpass(Q.pts,'점')]).then(([L,P])=>{
    if(L.status==='rejected'&&P.status==='rejected')throw L.reason;
    const els=[].concat(L.status==='fulfilled'?L.value.elements||[]:[],P.status==='fulfilled'?P.value.elements||[]:[]);
    const warn=L.status==='rejected'?'도로·하천은 못 받음('+L.reason.message+')':P.status==='rejected'?'산·시설은 못 받음('+P.reason.message+')':'';
    if(warn){OC.splice(OC.indexOf(ent),1)}return {elements:els,warn}});
  p.catch(()=>{const k=OC.indexOf(ent);if(k>=0)OC.splice(k,1)});const ent={b:big,p};OC.push(ent);if(OC.length>6)OC.shift();return p}
/* 위치를 찾으면 미리 받아 둔다 */
function prefetch(){if(!isGeo()||st.view.z<12.5)return;const b=bboxGeo();osmData(b).catch(()=>{})}
function oqlQuery(b){const bb=`${b.s},${b.w},${b.n},${b.e}`;const H=`[out:json][timeout:25][bbox:${bb}];`;return {
  lines:H+`(way["highway"~"^(motorway|trunk|primary|secondary)$"];way["waterway"~"^(river|stream|canal)$"]["name"];);out geom(${bb}) qt;`,
  pts:H+`(node["natural"="peak"]["name"];nwr["amenity"~"^(school|townhall|fire_station|police|university|college)$"]["name"];nwr["office"="government"]["name"];nwr["railway"="station"]["name"];nwr["landuse"="industrial"]["name"];nwr["natural"="water"]["name"];nwr["water"="reservoir"]["name"];);out center qt;`}}
const nm=t=>(t&&(t['name:ko']||t.name)||'').trim();
/* 같은 이름/번호의 선분을 끝점으로 이어 붙인다 */
function chain(lines){const L=lines.map(l=>l.slice());const out=[];const key=p=>p[0].toFixed(7)+','+p[1].toFixed(7);
  while(L.length){let cur=L.shift();let grown=true;while(grown){grown=false;for(let i=0;i<L.length;i++){const l=L[i];const a=key(cur[0]),b=key(cur[cur.length-1]),c=key(l[0]),d=key(l[l.length-1]);
    if(b===c)cur=cur.concat(l.slice(1));else if(b===d)cur=cur.concat(l.slice().reverse().slice(1));else if(a===d)cur=l.concat(cur.slice(1));else if(a===c)cur=l.slice().reverse().concat(cur.slice(1));else continue;L.splice(i,1);grown=true;break}}out.push(cur)}return out}
/* 판 안쪽(여백 m)으로 잘라 가장 긴 조각 */
function clipLongest(P,m){const box=[m,m,W0-m,st.H0-m];const pieces=[];let cur=[];const inside=p=>p[0]>=box[0]&&p[0]<=box[2]&&p[1]>=box[1]&&p[1]<=box[3];
  const clipSeg=(a,b)=>{let t0=0,t1=1;const dx=b[0]-a[0],dy=b[1]-a[1];const pq=[[-dx,a[0]-box[0]],[dx,box[2]-a[0]],[-dy,a[1]-box[1]],[dy,box[3]-a[1]]];
    for(const [p,q] of pq){if(p===0){if(q<0)return null}else{const r=q/p;if(p<0){if(r>t1)return null;if(r>t0)t0=r}else{if(r<t0)return null;if(r<t1)t1=r}}}return [[a[0]+t0*dx,a[1]+t0*dy],[a[0]+t1*dx,a[1]+t1*dy],t0>0,t1<1]};
  for(let i=1;i<P.length;i++){const c=clipSeg(P[i-1],P[i]);if(!c){if(cur.length>1)pieces.push(cur);cur=[];continue}
    if(c[2]||!cur.length){if(cur.length>1)pieces.push(cur);cur=[c[0]]}cur.push(c[1]);if(c[3]){pieces.push(cur);cur=[]}}
  if(cur.length>1)pieces.push(cur);let best=null,bl=0;for(const p of pieces){const l=polyLen(p);if(l>bl){bl=l;best=p}}return best}
function simplify(P,tol){if(P.length<3)return P;const keep=new Uint8Array(P.length);keep[0]=keep[P.length-1]=1;const st2=[[0,P.length-1]];
  while(st2.length){const [a,b]=st2.pop();let md=0,mi=-1;const [x1,y1]=P[a],[x2,y2]=P[b],dx=x2-x1,dy=y2-y1,L=Math.hypot(dx,dy)||1;
    for(let i=a+1;i<b;i++){const d=Math.abs(dy*P[i][0]-dx*P[i][1]+x2*y1-y2*x1)/L;if(d>md){md=d;mi=i}}if(md>tol){keep[mi]=1;st2.push([a,mi],[mi,b])}}return P.filter((_,i)=>keep[i])}
/* 선 조각에서 가운데 부분만 (글자 수에 맞게) */
function subPath(P,len){const L=polyLen(P);if(L<=len)return P;const s0=(L-len)/2,out=[];let acc=0;out.push(pointAt(P,s0).slice(0,2));
  for(let i=1;i<P.length;i++){acc+=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);if(acc>s0&&acc<s0+len)out.push(P[i])}out.push(pointAt(P,s0+len).slice(0,2));return out}
function splitName(n){if(n.length<7||/\s/.test(n)&&n.length<9)return n.replace(/\s+/,'\n').split('\n').length>1&&n.length>=7?n.replace(/\s+/,'\n'):n;
  const sp=n.indexOf(' ');if(sp>0)return n.slice(0,sp)+'\n'+n.slice(sp+1);
  const m=n.match(/^(.+?)(초등학교|중학교|고등학교|대학교|안전센터|119안전센터|파출소|지구대|행정복지센터|주민센터|면사무소|읍사무소|일반산업단지|산업단지|농공단지|저수지)$/);
  if(m&&m[1].length>=2)return m[1]+'\n'+m[2];const h=Math.ceil(n.length/2);return n.slice(0,h)+'\n'+n.slice(h)}
async function autoFill(){
  if(!isGeo())return;const btn=$('autogo'),stat=$('autostat');btn.disabled=true;btn.textContent='가져오는 중…';
  const want={adm:$('a_adm').checked,road:$('a_road').checked,expn:$('a_expn').checked,river:$('a_river').checked,mtn:$('a_mtn').checked,fac:$('a_fac').checked,comp:$('a_comp').checked,scale:$('a_scale').checked,facN:+$('a_facn').value||0};
  try{
    st.objs=st.objs.filter(o=>!o.auto);const v=st.view;
    let site=st.objs.find(o=>o.type==='site');
    if(!site){site=mk('site',{x:v.x,y:v.y,auto:true});st.objs.push(site)}
    measureAll();const taken=st.objs.filter(o=>!o.hidden&&o._bb).map(o=>o._bb.slice());
    const [scx,scy]=toU(v,site.x,site.y);const add=[];
    if(want.comp&&!st.objs.some(o=>o.type==='compass')){const c=mk('compass',{auto:true,ux:W0-80,uy:85});add.push(c);taken.push(bbOf(c))}
    if(want.scale&&!st.objs.some(o=>o.type==='scale')){const c=mk('scale',{auto:true,ux:30,uy:st.H0-30});add.push(c);taken.push(bbOf(c))}
    let data={elements:[]},osmErr=null;const needOsm=want.road||want.expn||want.river||want.mtn||want.fac;
    if(needOsm){const t0=Date.now();const tick=setInterval(()=>stat.textContent=`OpenStreetMap에서 화면 안 도로·하천·지명을 가져오는 중… ${Math.round((Date.now()-t0)/1000)}초`,500);
      try{data=await osmData(bboxGeo())}catch(e){osmErr=e}finally{clearInterval(tick)}}
    const E=data.elements||[];
    /* out geom(범위)는 범위 밖 점을 null로 준다 → null에서 끊어 여러 조각으로 */
    const geoParts=el=>{const out=[];let cur=[];for(const p of (el.geometry||[])){if(!p||p.lat==null||p.lon==null){if(cur.length>1)out.push(cur);cur=[];continue}const [x,y]=merc(p.lon,p.lat);cur.push(toU(v,x,y))}if(cur.length>1)out.push(cur);return out};
    const fromUm=P=>P.map(p=>fromU(v,p[0],p[1]));
    // 선 따라 이름 (하천·고속도로)
    const pathLabel=(type,els,maxN)=>{const byName={};for(const el of els){const n=nm(el.tags);if(!n)continue;(byName[n]=byName[n]||[]).push(...geoParts(el))}
      const items=[];for(const [n,ls] of Object.entries(byName)){for(const P of chain(ls)){const c=clipLongest(P,30);if(c)items.push({n,P:c,L:polyLen(c)})}}
      items.sort((a,b)=>b.L-a.L);const seen=new Set();let cnt=0;
      for(const it of items){if(cnt>=maxN)break;if(seen.has(it.n))continue;const S=STYLE[type];const ch=[...it.n.replace(/\s+/g,'')];const need=(ch.length-1)*S.d*S.sp+S.d;if(it.L<need*0.95)continue;
        const sp=simplify(subPath(it.P,need+S.d),4);const o=mk(type,{auto:true,src:'osm',text:it.n,pts:fromUm(sp)});const b=bbOf(o);
        const hits=o._cs.some(c=>taken.some(t=>ovl([c[0]-c[2],c[1]-c[2],c[0]+c[2],c[1]+c[2]],t,1)));if(hits){o.hidden=true;add.push(o);seen.add(it.n);continue}
        taken.push(b);add.push(o);seen.add(it.n);cnt++}};
    if(want.river){const ws=E.filter(el=>el.type==='way'&&el.tags&&el.tags.waterway);const rv=ws.filter(el=>el.tags.waterway==='river');pathLabel('river',rv.length?rv:ws,2);if(rv.length)pathLabel('river',ws.filter(el=>el.tags.waterway!=='river'&&!st.objs.concat(add).some(o=>o.type==='river'&&o.text===nm(el.tags))),1)}
    if(want.expn)pathLabel('expn',E.filter(el=>el.type==='way'&&el.tags&&el.tags.highway==='motorway'&&/고속|도로|선$/.test(nm(el.tags))),2);
    // 도로 번호 표지
    if(want.road){const byRef={};for(const el of E){if(el.type!=='way'||!el.tags||!el.tags.highway||!el.tags.ref)continue;const ref=el.tags.ref.split(/[;,]/)[0].trim().replace(/^[^\d]*/,'');if(!/^\d{1,4}$/.test(ref))continue;
        const hw=el.tags.highway;const kind=hw==='motorway'?'exp':(hw==='trunk'||(+ref<100&&hw==='primary'))?'nat':'loc';const k=kind+':'+ref;(byRef[k]=byRef[k]||{kind,ref,lines:[]}).lines.push(...geoParts(el))}
      for(const r of Object.values(byRef)){const ch=chain(r.lines);let best=null,bl=0;for(const P of ch){const c=clipLongest(P,40);if(c){const l=polyLen(c);if(l>bl){bl=l;best=c}}}
        if(!best||bl<60)continue;const o=mk('shield',{auto:true,src:'osm',kind:r.kind,text:r.ref});
        const cands=[0.5,0.38,0.62,0.25,0.75,0.15,0.85].map(f=>fromU(v,...pointAt(best,bl*f).slice(0,2)));if(placeFree(o,cands,taken)||true)add.push(o)}}
    // 시·군, 읍·면
    if(want.adm){try{await ADDR.load('data/addr_emd.json');const [lon,lat]=unmerc(site.x,site.y);let nr=ADDR.near(lon,lat);const ah=st.addrHit;
      if(ah&&Math.hypot((ah.lon-lon)*Math.cos(lat*Math.PI/180),ah.lat-lat)*111<8)nr={sgg:ah.sg,emd:ah.em,lat:ah.lat,lon:ah.lon};
      if(nr){const sg=nr.sgg.split(' ')[0];const em=nr.emd;
        const g1=mk('sigun',{auto:true,src:'adm',text:sg}),g2=mk('emd',{auto:true,src:'adm',text:em});
        const [ex,ey]=merc(nr.lon,nr.lat);const [eu,ev]=toU(v,ex,ey);
        const cand=[];if(eu>120&&eu<W0-120&&ev>80&&ev<st.H0-80&&Math.hypot(eu-scx,ev-scy)>160)cand.push([eu,ev]);
        cand.push([W0*0.17,st.H0*0.42],[W0*0.17,st.H0*0.62],[W0*0.2,st.H0*0.25],[W0*0.8,st.H0*0.7],[W0*0.2,st.H0*0.8],[W0*0.5,st.H0*0.85],[W0*0.8,st.H0*0.45]);
        let ok=false;for(const [cu,cv2] of cand){const dy=STYLE.sigun.box*0.5+STYLE.emd.box*0.5+14;
          const [x1,y1]=fromU(v,cu,cv2-dy/2),[x2,y2]=fromU(v,cu,cv2+dy/2);Object.assign(g1,{x:x1,y:y1});Object.assign(g2,{x:x2,y:y2});
          const b1=bbOf(g1),b2=bbOf(g2);if(inSheet(b1)&&inSheet(b2)&&!taken.some(t=>ovl(b1,t)||ovl(b2,t))){taken.push(b1,b2);ok=true;break}}
        if(!ok){g1.hidden=g2.hidden=true}add.push(g1,g2);
        /* 같은 시군의 다른 읍면은 넣지 않는다(위치도 관행: 과업 소재지만) */}}catch(e){}}
    // 산
    if(want.mtn){const pk=E.filter(el=>el.type==='node'&&el.tags&&el.tags.natural==='peak'&&nm(el.tags)).map(el=>{const [x,y]=merc(el.lon,el.lat);const [u,w]=toU(v,x,y);return {el,u,w,ele:parseFloat(el.tags.ele)||0}}).filter(p=>p.u>40&&p.u<W0-120&&p.w>40&&p.w<st.H0-40).sort((a,b)=>b.ele-a.ele);
      let n=0;for(const p of pk){if(n>=2)break;const o=mk('mtn',{auto:true,src:'osm',text:nm(p.el.tags)});const [x,y]=fromU(v,p.u,p.w);if(placeFree(o,[[x,y]],taken))n++;add.push(o)}}
    // 주요 시설
    if(want.fac&&want.facN>0){const PRI={townhall:1,station:1,school:2,fire_station:2,police:3,industrial:2,water:3,government:2,university:2,college:2};
      const pois=E.filter(el=>el.tags&&nm(el.tags)&&!(el.tags.highway||el.tags.waterway)).map(el=>{const la=el.lat??(el.center&&el.center.lat),lo=el.lon??(el.center&&el.center.lon);if(la==null)return null;
          const t=el.tags;const cat=t.amenity||(t.railway==='station'?'station':null)||(t.landuse==='industrial'?'industrial':null)||((t.natural==='water'||t.water)?'water':null)||(t.office==='government'?'government':null);if(!cat||t.natural==='peak')return null;
          const [x,y]=merc(lo,la);const [u,w]=toU(v,x,y);return {n:nm(t),cat,u,w,d:Math.hypot(u-scx,w-scy)*(1+0.25*((PRI[cat]||3)-1))}}).filter(p=>p&&p.u>20&&p.u<W0-20&&p.w>20&&p.w<st.H0-20).sort((a,b)=>a.d-b.d);
      const seen=new Set();let n=0;for(const p of pois){if(n>=want.facN)break;if(seen.has(p.n))continue;seen.add(p.n);const o=mk('fac',{auto:true,src:'osm',text:splitName(p.n)});
        const off=[[0,-24],[0,26],[60,0],[-60,0],[50,-24],[-50,-24],[50,26],[-50,26],[0,-48],[0,50]].map(([a,b])=>fromU(v,p.u+a,p.w+b));if(placeFree(o,off,taken))n++;add.push(o)}}
    st.objs=st.objs.concat(add);
    const shown=add.filter(o=>!o.hidden).length,hid=add.length-shown;
    const cnt={도로:0,하천:0,시설:0,산:0};E.forEach(el=>{const t=el.tags||{};if(t.highway)cnt.도로++;else if(t.waterway)cnt.하천++;else if(t.natural==='peak')cnt.산++;else cnt.시설++});
    stat.textContent=(needOsm&&!osmErr?`OpenStreetMap에서 받은 자료: 도로 ${cnt.도로} · 하천 ${cnt.하천} · 산 ${cnt.산} · 시설·지명 ${cnt.시설}. `:'')+`${shown}개를 깔았습니다${hid?`, 겹쳐서 ${hid}개는 꺼 두었습니다(아래 목록에서 켜기)`:''}. 끌어서 다듬으세요.`+(osmErr?` 도로·하천·시설 자료는 못 받았습니다(${osmErr.message}). 시·군, 읍·면${want.comp?', 방위표':''}만 깔았습니다. 잠시 뒤 다시 누르세요.`:data.warn?' 일부만 받았습니다: '+data.warn+'.':needOsm&&!E.length?' OpenStreetMap에 이 범위 자료가 없었습니다.':'');
    commit();after()}
  catch(e){stat.textContent='가져오지 못했습니다: '+(e.name==='AbortError'?'시간 초과':e.message)+'. 잠시 뒤 다시 누르세요.'}
  finally{btn.disabled=false;btn.textContent='이 범위 자동 채우기'}}
$('autogo').onclick=autoFill;
function autoList(){const L=$('autolist');const items=st.objs.filter(o=>o.auto);if(!items.length){L.innerHTML='';return}
  L.innerHTML=items.map(o=>`<label data-id="${o.id}" class="${o.id===st.sel?'sel':''}"><input type="checkbox" ${o.hidden?'':'checked'}><span>${esc(String(o.text||TYPES[o.type].name).replace(/\n/g,' '))}</span><small>${esc(TYPES[o.type].name.replace(/ \(.+\)/,''))}</small></label>`).join('');
  L.querySelectorAll('label').forEach(l=>{const o=st.objs.find(x=>x.id===l.dataset.id);l.querySelector('input').onchange=e=>{o.hidden=!e.target.checked;commit();draw()};
    l.querySelector('span').onclick=e=>{e.preventDefault();if(o.hidden)return;st.sel=o.id;props();autoList();draw()}})}

/* ---------- 시작 ---------- */
window.addEventListener('resize',()=>{draw();});
/* 패널 접기·넓게 보기 (이 브라우저에 기억) */
function applyView(){const v=JSON.parse(localStorage.getItem('lm_view')||'{}');const b=document.body;
  b.classList.toggle('hideL',!!v.L);b.classList.toggle('hideR',!!v.R);b.classList.toggle('wide',!!v.W);
  $('tglL').classList.toggle('fill',!!v.L);$('tglR').classList.toggle('fill',!!v.R);$('tglW').classList.toggle('fill',!!v.W);
  $('tglL').textContent=v.L?'◧ 왼쪽 펴기':'◧ 왼쪽 접기';$('tglR').textContent=v.R?'◨ 오른쪽 펴기':'◨ 오른쪽 접기';$('tglW').textContent=v.W?'⛶ 보통 화면':'⛶ 넓게';
  if(v.W)$('sheet').closest('.card').scrollIntoView({block:'start'});requestAnimationFrame(()=>{draw();buildPal()})}
['L','R','W'].forEach(k=>$('tgl'+k).onclick=()=>{const v=JSON.parse(localStorage.getItem('lm_view')||'{}');v[k]=!v[k];localStorage.setItem('lm_view',JSON.stringify(v));applyView()});
applyView();
buildPal();
(function init(){let j=null;try{j=JSON.parse(localStorage.getItem('lm_proj')||'null')}catch(e){}
  if(j&&j.objs){loadProj(j)}else{setBase(st.vwKey?'sat':'osm',true);goTo(127.6,36.4,7.2,false)}
  H.past=[];last=snap();props();autoList();draw();
  document.fonts&&document.fonts.ready.then(()=>{buildPal();draw()})})();
window.__lm={st,get STYLE(){return STYLE},drawShield:shield,render:renderExport,autoFill,ADDR,draw,mk,commit,merc,unmerc,toU,fromU};
