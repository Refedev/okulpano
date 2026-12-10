import {quarterPage} from './rotation.js';
import {findWidgetType,dateKey,dayName,timeText,dateText,now,themeStyle} from './defaults.js';
import {isSharedRoom} from './import.js';
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={moon:'M21 12.8A9 9 0 0 1 11.2 3a9 9 0 1 0 9.8 9.8z',minus:'M5 12h14',up:'M6 15l6-6 6 6',left:'M15 6l-6 6 6 6',move:'M12 3v18 M3 12h18 M9 6l3-3 3 3 M9 18l3 3 3-3 M6 9l-3 3 3 3 M18 9l3 3-3 3',grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',monitor:'M3 4h18v13H3z M8 21h8 M12 17v4',table:'M3 4h18v16H3z M3 10h18 M9 4v16',users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M16 3a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-3.87 M13 7a4 4 0 1 1-8 0a4 4 0 0 1 8 0',megaphone:'M3 10v4h4l12 5V5L7 10H3 M7 14l2 7h4l-2-5 M22 9v6',clock:'M12 8v5l3 2 M22 12a10 10 0 1 1-20 0a10 10 0 0 1 20 0',calendar:'M3 5h18v16H3z M16 3v4 M8 3v4 M3 11h18 M8 15h1 M15 15h1',timer:'M9 2h6 M12 8v5l3 2 M18 5l2-2 M21 13a9 9 0 1 1-18 0a9 9 0 0 1 18 0',quote:'M4 6h6v8H6c0 3-2 4-3 4 M14 6h6v8h-4c0 3-2 4-3 4',text:'M4 5h16 M12 5v15 M8 20h8',image:'M3 3h18v18H3z M3 16l5-5 6 6 4-4 3 3 M16 7h.01',images:'M7 3h14v14H7z M3 7v14h14 M7 14l4-4 6 7',play:'M9 5l11 7-11 7z',book:'M12 5c-3-3-7-2-10-1v15c3-1 7-2 10 1 3-3 7-2 10-1V4c-3-1-7-2-10 1z M12 5v15',utensils:'M4 3v7a3 3 0 0 0 6 0V3 M7 3v19 M20 22V3c-5 2-5 10 0 10',gift:'M3 9h18v4H3z M5 13v8h14v-8 M12 9v12 M12 9C4 10 4 1 8 3l4 6c8 1 8-8 4-6z',award:'M9 15l-2 7 5-3 5 3-2-7 M19 8A7 7 0 1 1 5 8a7 7 0 0 1 14 0',sparkles:'M12 3l3 6 6 3-6 3-3 6-3-6-6-3 6-3z',pin:'M16 3l5 5-5 2-2 6-3-3-7 7 M11 13l-3-3 6-2z',hash:'M5 9h14 M4 15h14 M11 3l-4 18 M17 3l-4 18',sun:'M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M5 19l1.5-1.5 M17.5 6.5L19 5 M17 12a5 5 0 1 1-10 0a5 5 0 0 1 10 0',cloud:'M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z',rain:'M16 13v4 M8 13v4 M12 15v4 M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25',snow:'M20 17.58A5 5 0 0 0 18 8h-1.26A8 8 0 1 0 4 16.25 M8 16h.01 M8 20h.01 M12 18h.01 M12 22h.01 M16 16h.01 M16 20h.01',wind:'M9.59 4.59A2 2 0 1 1 11 8H2 M12.59 19.41A2 2 0 1 0 14 16H2 M17.73 7.73A2.5 2.5 0 1 1 19.5 12H2',storm:'M19 16.9A5 5 0 0 0 18 7h-1.26a8 8 0 1 0-11.62 9 M13 11l-4 6h6l-4 6',hand:'M8 13V5a2 2 0 0 1 4 0v7-8a2 2 0 0 1 4 0v8-5a2 2 0 0 1 4 0v8c0 5-3 7-7 7-2 0-4-1-5-3l-5-6c-2-3 2-4 5 0',heart:'M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8',check:'M5 12l4 4L19 6',phone:'M5 3h4l2 5-3 2c2 3 3 4 6 6l2-3 5 2v4c-1 5-20-12-16-16',alert:'M12 3L2 21h20z M12 9v5 M12 18h.01',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',plus:'M12 5v14 M5 12h14',chevron:'M9 5l7 7-7 7',down:'M6 9l6 6 6-6',arrow:'M5 12h14 M13 6l6 6-6 6',external:'M14 3h7v7 M21 3L10 14 M10 3H3v18h18v-7',undo:'M9 4L4 9l5 5 M4 9h10a6 6 0 0 1 0 12',redo:'M15 4l5 5-5 5 M20 9H10a6 6 0 0 0 0 12',settings:'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8 M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z',upload:'M12 16V3 M7 8l5-5 5 5 M3 15v6h18v-6',download:'M12 3v13 M7 11l5 5 5-5 M3 16v5h18v-5',search:'M21 21l-6-6 M17 10a7 7 0 1 1-14 0a7 7 0 0 1 14 0',close:'M6 6l12 12 M6 18L18 6',trash:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',copy:'M8 8h13v13H8z M16 8V3H3v13h5',expand:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',save:'M3 3h15l3 3v15H3z M7 3v6h10V3 M7 21v-8h10v8',logout:'M10 3H3v18h7 M8 12h13 M16 7l5 5-5 5',help:'M9 8a3 3 0 1 1 4 3c-1 0-1 2-1 3 M12 18h.01 M22 12a10 10 0 1 1-20 0a10 10 0 0 1 20 0',grip:'M8 5h.01 M16 5h.01 M8 12h.01 M16 12h.01 M8 19h.01 M16 19h.01',layers:'M12 3L2 8l10 5 10-5z M2 12l10 5 10-5 M2 16l10 5 10-5',edit:'M16 3l5 5-13 13H3v-5z M14 5l5 5',wifi:'M3 8a15 15 0 0 1 18 0 M6 12a10 10 0 0 1 12 0 M9 16a5 5 0 0 1 6 0 M12 20h.01',eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',eyeOff:'M3 3l18 18 M10.6 10.6a3 3 0 0 0 4.2 4.2 M9.9 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.7 17.7 0 0 1-4.1 5.1 M6.6 6.6A17.7 17.7 0 0 0 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1',lock:'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4',circle:'M20 12a8 8 0 1 1-16 0a8 8 0 0 1 16 0'};
export function icon(name,size=20){return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.grid}"/></svg>`;}
export function todayRows(rows,date=dateKey()){
 const day=dayName(new Date(date+'T12:00:00+03:00'));
 const exact=rows.filter(r=>r.tarih===date);
 // A dated row replaces the weekly row for the same class/lesson or duty place/person.
 const key=r=>r.sinif?`${r.sinif}|${r.ders}`:`${r.ad}|${r.yer}`;
 const overrides=new Set(exact.map(key));
 return [...rows.filter(r=>!r.tarih&&r.gun===day&&!overrides.has(key(r))),...exact];
}
const toMin=hhmm=>{const [h,m]=String(hhmm).split(':').map(Number);return h*60+m;};
const toDayNum=k=>{const [y,m,d]=k.split('-').map(Number);return Date.UTC(y,m-1,d)/86400000;};
const MONTHS_SHORT=['OCA','ŞUB','MAR','NİS','MAY','HAZ','TEM','AĞU','EYL','EKİ','KAS','ARA'];
function parseISODate(raw){
 const s=String(raw||'').trim();
 let y,m,d;
 let match=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 if(match){[,y,m,d]=match.map(Number);}
 else{
  match=s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if(!match)return null;
  [,d,m,y]=match.map(Number);
 }
 const dt=new Date(Date.UTC(y,m-1,d));
 if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return null;
 return {y,m,d,key:`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`};
}
function parseMonthDay(raw){
 const s=String(raw||'').trim();
 const full=parseISODate(s);
 if(full)return {d:full.d,m:full.m};
 const match=s.match(/^(\d{1,2})[./](\d{1,2})$/);
 if(!match)return null;
 const d=Number(match[1]),m=Number(match[2]);
 const dt=new Date(Date.UTC(2024,m-1,d));
 if(dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return null;
 return {d,m};
}
export function lessonStatus(state,date=now()){
 const time=timeText(date),ps=state.settings.periods||[];
 if(['Cumartesi','Pazar'].includes(dayName(date))&&todayRows(state.classrooms||[],dateKey(date)).length===0)return {label:'İyi hafta sonları',period:0,end:null,remaining:0,duration:0,progress:0};
 const curM=toMin(time);
 for(let i=0;i<ps.length;i++){
  const sM=toMin(ps[i][0]),eM=toMin(ps[i][1]);
  if(time>=ps[i][0]&&time<ps[i][1]){
   const duration=Math.max(1,eM-sM),remaining=Math.max(1,eM-curM);
   return {label:`${i+1}. ders işleniyor`,period:i+1,start:ps[i][0],end:ps[i][1],remaining,duration,progress:Math.max(0,Math.min(100,Math.round(((curM-sM)/duration)*100)))};
  }
  if(time<ps[i][0]){
   const prevEnd=i?ps[i-1][1]:null;
   const duration=prevEnd?Math.max(1,sM-toMin(prevEnd)):0;
   const remaining=Math.max(1,sM-curM);
   const progress=duration?Math.max(0,Math.min(100,Math.round(((curM-toMin(prevEnd))/duration)*100))):0;
   return {label:i?'Teneffüs zamanı':'Güne hazırız',period:0,next:i+1,start:prevEnd,end:ps[i][0],remaining,duration,progress};
  }
 }
 return {label:'Dersler tamamlandı',period:0,end:null,remaining:0,duration:0,progress:100};
}
const isDark=color=>{const n=parseInt(String(color).replace('#',''),16);return .299*((n>>16)&255)+.587*((n>>8)&255)+.114*(n&255)<125;};
const empty=text=>`<div class="widget-empty">${icon('calendar',38)}<span>${esc(text)}</span></div>`;
export function scheduleLayout(w,state,metrics={}){
 // Work in the board's own pixels, so editor zoom and TV scaling agree.
 // Before mounting, estimate from the grid; mounted cards use measured space.
 const portrait=state.settings.ratio==='9:16',bw=portrait?1080:1920;
 const [rw,rh]=state.settings.ratio.split(':').map(Number),bh=bw*rh/rw;
 const padding=portrait?14:18,compact=w.h<=3;
 const gridWidth=bw-2*(portrait?25:48),gridHeight=bh-(portrait?128:108)-64-44;
 const width=metrics.width??((gridWidth+14)*w.w/12-14-2*padding);
 const height=metrics.height??((gridHeight+14)*w.h/8-14-2*padding-(compact?36:portrait?39:43));
 const rowHeight=compact?48:78,overhead=compact?0:92;
 const columns=width>=626&&height>=overhead+30+2*rowHeight?2:1;
 const rowsPerColumn=Math.max(1,Math.floor((height-overhead-30)/rowHeight));
 const limit=Math.max(1,Math.min(Number(w.limit)||6,rowsPerColumn*columns));
 return {columns,rowsPerColumn,limit};
}
function renderScheduleGrid(w,state,period,metrics,rotation,emptyMsg){
 const rows=todayRows(state.classrooms||[]).filter(r=>Number(r.ders)===period).sort((a,b)=>a.sinif.localeCompare(b.sinif,'tr',{numeric:true}));
 const layout=scheduleLayout(w,state,metrics);
 const smooth=w.scroll==='smooth';
 const capacity=layout.rowsPerColumn*layout.columns;
 const rowMarkup=r=>{const rm=String(r.derslik||'');const long=rm.length>8;return `<div class="schedule-row" data-classroom="${esc(r.sinif)}"><div><b>${esc(r.sinif)}</b><small title="${esc(r.ogretmen||'')}">${esc(r.ogretmen||'')}</small></div><span class="${long?'room-number room-long':'room-number'}"${long?` title="${esc(rm)}"`:''}>${esc(r.derslik)}</span></div>`;};
 if(smooth&&rows.length>capacity){
  const columns=Math.min(layout.columns,Math.max(1,rows.length));
  const visualRows=Math.ceil(rows.length/columns);
  const labels=Array.from({length:columns},()=>'<div class="schedule-labels"><span>SINIF</span><span>DERSLİK</span></div>').join('');
  return `<div class="schedule-layout" data-columns="${columns}" style="--schedule-columns:${columns}"><div class="schedule-meta"><b>${period}. Ders</b><span>${esc(state.settings.periods[period-1]?.join(' – ')||'')}</span></div><div class="schedule-labels-grid">${labels}</div>${vscrollWrap(rows.map(rowMarkup).join(''),visualRows,w.interval,'schedule-rows-grid')}</div>`;
 }
 const limit=smooth?Math.max(1,rows.length):layout.limit;
 const page=smooth?0:listPage(rows.length,limit,rotation,w);
 const slice=smooth?rows:rows.slice(page*limit,page*limit+limit);
 const columns=Math.min(layout.columns,Math.max(1,slice.length));
 const columnSize=Math.ceil(slice.length/columns);
 return `<div class="schedule-layout" data-columns="${columns}" style="--schedule-columns:${columns}"><div class="schedule-meta"><b>${period}. Ders</b><span>${esc(state.settings.periods[period-1]?.join(' – ')||'')}</span></div>${slice.length?`<div class="schedule-columns">${Array.from({length:columns},(_,col)=>`<section class="schedule-column"><div class="schedule-labels"><span>SINIF</span><span>DERSLİK</span></div><div class="schedule-rows">${slice.slice(col*columnSize,(col+1)*columnSize).map(rowMarkup).join('')}</div></section>`).join('')}</div>`:empty(emptyMsg)}${!smooth&&rows.length>limit?`<div class="widget-page">${page+1} / ${Math.ceil(rows.length/limit)} · Otomatik sayfalama</div>`:''}</div>`;
}
function weatherIcon(text){
 const s=String(text||'').toLocaleLowerCase('tr');
 if(/fırtına|şimşek|gök\s*gürültü/.test(s))return 'storm';
 if(/kar|tipi|buz/.test(s))return 'snow';
 if(/yağmur|sağanak|çise/.test(s))return 'rain';
 if(/rüzgar|lodos|poyraz/.test(s))return 'wind';
 if(/bulut|kapalı|sis|pus/.test(s))return 'cloud';
 return 'sun';
}
export function listPage(length,limit,rotation,w){
 const sec=Math.max(3,Math.min(120,Number(w?.interval)||10));
 const customInterval=Boolean(w?.scroll==='page'&&sec!==10);
 if(customInterval){
  const groups=Math.max(1,Math.ceil(length/limit));
  const clockMs=rotation?.elapsed??Date.now();
  return Math.floor(clockMs/(sec*1000))%groups;
 }
 return quarterPage(length,limit,rotation);
}
function vscrollWrap(innerHTML,visualRows,intervalSec,groupClass=''){
 const sec=Math.max(3,Math.min(120,Number(intervalSec)||10));
 const dur=Math.max(8,Math.round(Math.max(1,visualRows)*(sec/3)));
 return `<div class="vscroll-viewport" data-scroll="smooth"><div class="vscroll-track" style="--vscroll-dur:${dur}s"><div class="vscroll-group ${groupClass}">${innerHTML}</div><div class="vscroll-group ${groupClass}" aria-hidden="true">${innerHTML}</div></div></div>`;
}
export function widgetContent(w,state,metrics,rotation){
 const t=findWidgetType(w.type),renderer=t?.renderer||'text';
 const badge=w.type==='classrooms'?'<span class="mini-badge">BUGÜN</span>':w.type==='next_classrooms'?'<span class="mini-badge">SIRADAKİ</span>':'';
 const head=`<div class="widget-heading"><span>${icon(t?.icon,25)} ${esc(w.title)}</span>${badge}</div>`;
 let body='';
 if(renderer==='schedule'){
  const st=lessonStatus(state);
  const period=Number(w.period)||st.period||st.next||1;
  body=renderScheduleGrid(w,state,period,metrics,rotation,'Bugün için derslik kaydı yok.');
 } else if(renderer==='next_schedule'){
  const st=lessonStatus(state);
  const targetPeriod=st.period?st.period+1:st.next?st.next:0;
  body=!targetPeriod||targetPeriod>(state.settings.periods||[]).length
   ?empty('Bugün için sonraki ders kalmadı.')
   :renderScheduleGrid(w,state,targetPeriod,metrics,rotation,'Sonraki ders için kayıt yok.');
 } else if(renderer==='free_rooms'){
  const allRooms=Array.from(new Set((state.classrooms||[]).map(r=>String(r.derslik||'').trim()).filter(room=>room&&!isSharedRoom(room)&&!room.includes('/')))).sort((a,b)=>a.localeCompare(b,'tr',{numeric:true}));
  if(!allRooms.length){
   body=empty('Önce derslik planına kayıt ekleyin.');
  }else{
   const st=lessonStatus(state);
   const period=Number(w.period)||st.period||st.next||1;
   const busy=new Set();
   for(const r of todayRows(state.classrooms||[]).filter(r=>Number(r.ders)===period)){
    const rm=String(r.derslik||'').trim();
    if(!rm||isSharedRoom(rm))continue;
    busy.add(rm);
    if(rm.includes('/'))for(const part of rm.split('/'))if(part.trim())busy.add(part.trim());
   }
   const free=allRooms.filter(room=>!busy.has(room));
   const cols=metrics?.width>=520?4:metrics?.width>=340?3:2;
   const rowCap=metrics?.height?Math.max(2,Math.floor((metrics.height-86)/68)):3;
   const capacity=cols*rowCap;
   const smooth=w.scroll==='smooth';
   if(smooth&&free.length>capacity){
    const pills=free.map(room=>`<span class="free-room-pill">${esc(room)}</span>`).join('');
    body=`<div class="free-rooms-wrap"><div class="schedule-meta"><b>${period}. Ders</b><span>${free.length} / ${allRooms.length} derslik boş</span></div>${vscrollWrap(pills,Math.ceil(free.length/cols),w.interval,'room-pills')}</div>`;
   }else{
    const limit=smooth?Math.max(1,free.length):Math.max(4,Math.min(Number(w.limit)||12,capacity));
    const page=smooth?0:listPage(free.length,limit,rotation,w);
    const slice=smooth?free:free.slice(page*limit,page*limit+limit);
    body=`<div class="free-rooms-wrap"><div class="schedule-meta"><b>${period}. Ders</b><span>${free.length} / ${allRooms.length} derslik boş</span></div>${slice.length?`<div class="room-pills">${slice.map(room=>`<span class="free-room-pill">${esc(room)}</span>`).join('')}</div>`:empty('Bu derste tüm derslikler dolu.')}${!smooth&&free.length>limit?`<div class="widget-page">${page+1} / ${Math.ceil(free.length/limit)}</div>`:''}</div>`;
   }
  }
 } else if(renderer==='bells'){
  const ps=state.settings.periods||[];
  if(!ps.length){
   body=empty('Ders saatleri tanımlanmamış.');
  }else{
   const curM=toMin(timeText());
   const weekend=['Cumartesi','Pazar'].includes(dayName())&&todayRows(state.classrooms||[]).length===0;
   const activeIdx=weekend?-1:ps.findIndex(([s,e])=>curM>=toMin(s)&&curM<toMin(e));
   const nextIdx=weekend?-1:ps.findIndex(([s])=>curM<toMin(s));
   const capacity=Math.max(2,metrics?.height===undefined?Math.max(3,w.h+2):Math.floor(metrics.height/(w.h<=3?46:62)));
   const smooth=w.scroll==='smooth';
   const rowMarkup=([start,end],i)=>{
    const sM=toMin(start),eM=toMin(end);
    const isActive=!weekend&&i===activeIdx;
    const isNext=!weekend&&activeIdx<0&&i===nextIdx;
    const isDone=!weekend&&curM>=eM;
    const cls=isActive?'is-active':isNext?'is-next':isDone?'is-done':'';
    const badgeTxt=isActive?`${Math.max(1,eM-curM)} dk`:isNext?`${Math.max(1,sM-curM)} dk sonra`:isDone?'✓':'';
    const lunch=i<ps.length-1&&(toMin(ps[i+1][0])-eM)>=30?'<span class="bell-break-tag">Öğle arası</span>':'';
    return `<div class="bell-row ${cls}"><b>${i+1}. ders</b><span class="bell-time">${esc(start)} – ${esc(end)}</span>${lunch}${badgeTxt?`<span class="bell-badge">${esc(badgeTxt)}</span>`:''}</div>`;
   };
   if(smooth&&ps.length>capacity){
    body=vscrollWrap(ps.map((p,i)=>rowMarkup(p,i)).join(''),ps.length,w.interval,'bells-group');
   }else{
    const limit=smooth?ps.length:Math.max(2,Math.min(capacity,ps.length));
    const useClock=rotation||(w.scroll==='page'&&(Number(w.interval)||10)!==10);
    const page=(!smooth&&ps.length>limit)?(useClock?listPage(ps.length,limit,rotation,w):Math.floor(Math.max(0,activeIdx>=0?activeIdx:Math.max(0,nextIdx))/limit)):0;
    const slice=smooth?ps:ps.slice(page*limit,page*limit+limit);
    body=`<div class="bells-list">${slice.map((p,idx)=>rowMarkup(p,page*limit+idx)).join('')}${!smooth&&ps.length>limit?`<div class="widget-page">${page+1} / ${Math.ceil(ps.length/limit)}</div>`:''}</div>`;
   }
  }
 } else if(renderer==='summary'){
  const st=lessonStatus(state),ps=state.settings.periods||[];
  const period=st.period||st.next||1;
  const todayClass=todayRows(state.classrooms||[]).filter(r=>Number(r.ders)===period);
  const allRooms=new Set((state.classrooms||[]).map(r=>String(r.derslik||'').trim()).filter(room=>room&&!isSharedRoom(room)&&!room.includes('/')));
  const busyRooms=new Set();
  for(const r of todayClass){
   const rm=String(r.derslik||'').trim();
   if(!rm||isSharedRoom(rm))continue;
   busyRooms.add(rm);
   if(rm.includes('/'))for(const part of rm.split('/'))if(part.trim())busyRooms.add(part.trim());
  }
  const freeCount=Math.max(0,allRooms.size-busyRooms.size);
  const dutyCount=todayRows(state.duty||[]).length;
  const annCount=(state.announcements||[]).filter(a=>(!a.date||a.date<=dateKey())&&(!a.end||a.end>=dateKey())).length;
  const curM=toMin(timeText());
  const doneCount=ps.filter(([,e])=>curM>=toMin(e)).length;
  const dayPct=ps.length?Math.round((doneCount/ps.length)*100):0;
  body=`<div class="summary-wrap"><div class="summary-grid"><div class="summary-tile"><span>Aktif sınıf</span><b>${todayClass.length}</b></div><div class="summary-tile"><span>Boş derslik</span><b>${freeCount}${allRooms.size?`<small>/${allRooms.size}</small>`:''}</b></div><div class="summary-tile"><span>Nöbetçi</span><b>${dutyCount}</b></div><div class="summary-tile"><span>Duyuru</span><b>${annCount}</b></div></div><div class="summary-bar"><div><b>${esc(st.label)}</b><span>${st.period?`${st.period}/${ps.length}. ders`:st.end?`Sonraki zil ${st.end}`:`Gün %${dayPct}`}</span></div><div class="summary-track"><div class="summary-fill" style="width:${dayPct}%"></div></div></div></div>`;
 } else if(renderer==='duty'){
  const rows=todayRows(state.duty);
  const height=metrics?.height;
  const portrait=state.settings.ratio==='9:16';
  const rowSpace=portrait?124:80;
  const capacity=Math.max(1,height===undefined?w.h:Math.floor(height/rowSpace));
  const smooth=w.scroll==='smooth';
  const initials=name=>{const parts=String(name||'').trim().split(/[\s.]+/).filter(Boolean);return (parts.length>1?parts[0][0]+parts[parts.length-1][0]:(parts[0]?.[0]||'?')).toLocaleUpperCase('tr');};
  const isManagerPlace=yer=>/idareci|mudur/.test(String(yer||'').toLocaleLowerCase('tr').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,''));
  const rowMarkup=(r,i)=>`<div class="duty-row ${isManagerPlace(r.yer)?'duty-manager':''}"><span class="avatar av-${i%3}">${esc(initials(r.ad))}</span><div><b>${esc(r.ad)}</b><span>${esc(r.yer)}</span></div></div>`;
  if(smooth&&rows.length>capacity){
   body=vscrollWrap(rows.map(rowMarkup).join(''),rows.length,w.interval,'duty-list');
  }else{
   const limit=smooth?Math.max(1,rows.length):Math.max(1,Math.min(Number(w.limit)||4,capacity));
   const page=smooth?0:listPage(rows.length,limit,rotation,w);
   const slice=smooth?rows:rows.slice(page*limit,page*limit+limit);
   body=`<div class="duty-list">${slice.map(rowMarkup).join('')||empty('Bugün için nöbet kaydı yok.')}</div>`;
  }
 } else if(renderer==='announcements'){
  const rows=state.announcements.filter(a=>(!a.date||a.date<=dateKey())&&(!a.end||a.end>=dateKey()));
  const slide=quarterPage(rows.length,1,rotation,12000);
  const a=rows[slide];
  const pager=rows.length>10?`<span class="story-count">${slide+1} / ${rows.length}</span>`:`<span class="story-dots">${rows.map((_,i)=>`<i class="${i===slide?'active':''}"></i>`).join('')}</span>`;
  body=a?`<div class="announcement-story"><div class="story-tag">${esc(a.tag||'DUYURU')}</div><h2>${esc(a.title)}</h2><p>${esc(a.text)}</p><div class="story-bottom"><span>OKUL YAŞAMI</span>${pager}</div><div class="story-art" aria-hidden="true"><span></span><span></span><span></span></div></div>`:empty('Yayında duyuru bulunmuyor.');
 } else if(renderer==='countdown'){
  const raw=String(w.target||'').trim();
  let days='—',note='Tarih seçilmedi',dateTag='';
  if(raw){
   const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)?raw+':00+03:00':/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(raw)?raw+'+03:00':raw;
   const target=new Date(iso);
   if(Number.isFinite(target.getTime())){
    const diff=Math.round(toDayNum(dateKey(target))-toDayNum(dateKey(now())));
    dateTag=new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'long',year:'numeric'}).format(target);
    if(diff>0){days=diff;note='Heyecanla bekliyoruz';}
    else if(diff===0){days=0;note='Bugün kutluyoruz!';}
    else{days=0;note='Etkinlik tarihi geçti';}
   }else{note='Geçersiz tarih';}
  }
  body=`<div class="countdown-content"><div><p>${esc(w.label)}</p><small>${esc(note)}</small>${dateTag?`<span class="countdown-date-tag">${esc(dateTag)}</span>`:''}</div><div class="countdown-number">${days}<span>GÜN</span></div></div>`;
 } else if(renderer==='timeline'){
  const todayNum=toDayNum(dateKey(now()));
  const entries=String(w.items||'').split('\n').map(l=>l.trim()).filter(Boolean).map((line,idx)=>{
   const parts=line.split('|').map(s=>s.trim());
   const parsed=parseISODate(parts[0]);
   if(parsed){
    const diff=Math.round(toDayNum(parsed.key)-todayNum);
    return {idx,parsed,diff,title:parts[1]||parts[0],detail:parts.slice(2).join(' · ')};
   }
   return {idx,parsed:null,diff:null,title:parts[0],detail:parts.slice(1).join(' · ')};
  });
  entries.sort((a,b)=>{
   const rank=e=>e.diff===null?1:e.diff>=0?0:2;
   const ra=rank(a),rb=rank(b);
   if(ra!==rb)return ra-rb;
   if(ra===0)return a.diff-b.diff;
   if(ra===2)return b.diff-a.diff;
   return a.idx-b.idx;
  });
  const capacity=Math.max(1,metrics?.height===undefined?Math.max(2,w.h):Math.floor(metrics.height/(w.h<=3?58:78)));
  const smooth=w.scroll==='smooth';
  const rowMarkup=e=>{
   const chip=e.parsed?`<div class="timeline-chip"><b>${String(e.parsed.d).padStart(2,'0')}</b><span>${MONTHS_SHORT[e.parsed.m-1]}</span></div>`:`<div class="timeline-chip is-plain"><b>•</b></div>`;
   let badge='';
   if(e.diff===0)badge='<span class="timeline-badge is-today">BUGÜN</span>';
   else if(e.diff===1)badge='<span class="timeline-badge is-soon">YARIN</span>';
   else if(e.diff!==null&&e.diff>1)badge=`<span class="timeline-badge">${e.diff} gün</span>`;
   else if(e.diff!==null&&e.diff<0)badge='<span class="timeline-badge is-past">Geçti</span>';
   return `<div class="timeline-row">${chip}<div><b>${esc(e.title)}</b>${e.detail?`<small>${esc(e.detail)}</small>`:''}</div>${badge}</div>`;
  };
  if(!entries.length){
   body=empty('Tarihli etkinlik veya sınav ekleyin.');
  }else if(smooth&&entries.length>capacity){
   body=vscrollWrap(entries.map(rowMarkup).join(''),entries.length,w.interval,'timeline-group');
  }else{
   const limit=smooth?entries.length:Math.max(1,capacity);
   const page=smooth?0:listPage(entries.length,limit,rotation,w);
   const slice=smooth?entries:entries.slice(page*limit,page*limit+limit);
   body=`<div class="timeline-list">${slice.map(rowMarkup).join('')}${!smooth&&entries.length>limit?`<div class="widget-page">${page+1} / ${Math.ceil(entries.length/limit)}</div>`:''}</div>`;
  }
 } else if(renderer==='menu'){
  const items=String(w.items||'').split('\n').map(l=>l.trim()).filter(Boolean).map(line=>{
   const parts=line.split('|').map(s=>s.trim());
   const name=parts[0];
   const calRaw=parts[1]||'';
   const numMatch=calRaw.match(/\d+/);
   const calNum=numMatch?Number(numMatch[0]):0;
   const calText=calRaw?(/kcal/i.test(calRaw)?calRaw:`${calRaw} kcal`):'';
   return {name,calText,calNum};
  });
  const totalKcal=items.reduce((sum,it)=>sum+it.calNum,0);
  const capacity=Math.max(1,metrics?.height===undefined?Math.max(2,w.h):Math.floor((metrics.height-(w.subtitle?36:0)-(totalKcal?38:0))/(w.h<=3?50:66)));
  const smooth=w.scroll==='smooth';
  const rowMarkup=it=>`<div class="menu-row"><b>${esc(it.name)}</b>${it.calText?`<span class="menu-kcal">${esc(it.calText)}</span>`:''}</div>`;
  if(!items.length){
   body=empty('Yemek listesi ekleyin.');
  }else{
   const limit=smooth?items.length:Math.max(1,capacity);
   const page=smooth?0:listPage(items.length,limit,rotation,w);
   const listHTML=smooth&&items.length>capacity
    ?vscrollWrap(items.map(rowMarkup).join(''),items.length,w.interval,'menu-group')
    :`<div class="menu-list">${(smooth?items:items.slice(page*limit,page*limit+limit)).map(rowMarkup).join('')}</div>`;
   body=`<div class="menu-wrap">${w.subtitle?`<div class="menu-sub">${esc(w.subtitle)}</div>`:''}${listHTML}${totalKcal?`<div class="menu-total"><span>Toplam enerji</span><b>${totalKcal} kcal</b></div>`:''}</div>`;
  }
 } else if(renderer==='birthday'){
  const [,tm,td]=dateKey(now()).split('-').map(Number);
  const ty=Number(dateKey(now()).slice(0,4));
  const todayUtc=Date.UTC(ty,tm-1,td);
  const isLeap=y=>y%4===0&&(y%100!==0||y%400===0);
  const parsedRows=String(w.items||'').split('\n').map(l=>l.trim()).filter(Boolean).map(line=>{
   const parts=line.split('|').map(s=>s.trim());
   const md=parseMonthDay(parts[0]);
   if(!md)return {dated:false,name:parts[0],note:parts.slice(1).join(' · ')};
   let daysUntil=0;
   if(md.m!==tm||md.d!==td){
    const y=(md.m>tm||(md.m===tm&&md.d>td))?ty:ty+1;
    const d=(md.m===2&&md.d===29&&!isLeap(y))?28:md.d;
    daysUntil=Math.round((Date.UTC(y,md.m-1,d)-todayUtc)/86400000);
   }
   return {dated:true,md,daysUntil,name:parts[1]||parts[0],note:parts.slice(2).join(' · ')};
  });
  const hasDated=parsedRows.some(r=>r.dated);
  let showRows=[],banner='İyi ki doğdun!',mode='today';
  if(hasDated){
   const todayList=parsedRows.filter(r=>r.dated&&r.daysUntil===0);
   if(todayList.length){showRows=todayList;}
   else{
    showRows=parsedRows.filter(r=>r.dated&&r.daysUntil>0&&r.daysUntil<=14).sort((a,b)=>a.daysUntil-b.daysUntil);
    banner='Bugün doğum günü yok · Yaklaşanlar';
    mode='upcoming';
   }
  }else{
   showRows=parsedRows;
  }
  if(!showRows.length){
   body=empty('Yaklaşan doğum günü bulunmuyor.');
  }else{
   const capacity=Math.max(1,metrics?.height===undefined?Math.max(2,w.h):Math.floor((metrics.height-48)/64));
   const smooth=w.scroll==='smooth';
   const rowMarkup=r=>`<div class="bday-row"><span class="bday-icon">${icon('gift',19)}</span><div><b>${esc(r.name)}</b>${r.note?`<small>${esc(r.note)}</small>`:''}</div>${r.dated&&r.daysUntil>0?`<span class="bday-tag">${String(r.md.d).padStart(2,'0')}.${String(r.md.m).padStart(2,'0')} · ${r.daysUntil} gün</span>`:''}</div>`;
   if(smooth&&showRows.length>capacity){
    body=`<div class="bday-wrap"><div class="bday-banner ${mode==='upcoming'?'is-upcoming':''}">${icon('gift',20)}<span>${esc(banner)}</span></div>${vscrollWrap(showRows.map(rowMarkup).join(''),showRows.length,w.interval,'bday-list')}</div>`;
   }else{
    const limit=smooth?showRows.length:Math.max(1,capacity);
    const page=smooth?0:listPage(showRows.length,limit,rotation,w);
    const slice=smooth?showRows:showRows.slice(page*limit,page*limit+limit);
    body=`<div class="bday-wrap"><div class="bday-banner ${mode==='upcoming'?'is-upcoming':''}">${icon('gift',20)}<span>${esc(banner)}</span></div><div class="bday-list">${slice.map(rowMarkup).join('')}</div></div>`;
   }
  }
 } else if(renderer==='kv'){
  const rows=String(w.items||'').split('\n').map(l=>l.trim()).filter(Boolean).map(line=>{
   const idx=line.indexOf('|');
   return idx>=0?{k:line.slice(0,idx).trim(),v:line.slice(idx+1).trim()}:{k:'',v:line};
  });
  const capacity=Math.max(1,metrics?.height===undefined?Math.max(2,w.h+1):Math.floor((metrics.height-(w.subtitle?34:0))/(w.h<=3?48:64)));
  const smooth=w.scroll==='smooth';
  const rowMarkup=r=>`<div class="kv-row">${r.k?`<span class="kv-key">${esc(r.k)}</span><b class="kv-val">${esc(r.v)}</b>`:`<b class="kv-val kv-full">${esc(r.v)}</b>`}</div>`;
  if(!rows.length){
   body=empty('Bilgi satırları ekleyin.');
  }else if(smooth&&rows.length>capacity){
   body=`<div class="kv-wrap">${vscrollWrap(rows.map(rowMarkup).join(''),rows.length,w.interval,'kv-group')}${w.subtitle?`<div class="kv-note">${esc(w.subtitle)}</div>`:''}</div>`;
  }else{
   const limit=smooth?rows.length:Math.max(1,capacity);
   const page=smooth?0:listPage(rows.length,limit,rotation,w);
   const slice=smooth?rows:rows.slice(page*limit,page*limit+limit);
   body=`<div class="kv-wrap"><div class="kv-list">${slice.map(rowMarkup).join('')}</div>${w.subtitle?`<div class="kv-note">${esc(w.subtitle)}</div>`:''}</div>`;
  }
 } else if(renderer==='alert'){
  body=`<div class="alert-card"><div class="alert-badge">${icon('alert',18)}<span>${esc(w.subtitle||'ÖNEMLİ BİLGİLENDİRME')}</span></div><p>${esc(w.text)}</p></div>`;
 } else if(renderer==='bars'){
  const rows=String(w.items||'').split('\n').map(l=>l.trim()).filter(Boolean).map(line=>{
   const parts=line.split('|').map(s=>s.trim());
   const label=parts[0];
   const num=Number(String(parts[1]||'0').replace(',','.'));
   const val=Number.isFinite(num)?num:0;
   const maxN=parts[2]?Number(String(parts[2]).replace(',','.')):0;
   const max=Number.isFinite(maxN)&&maxN>0?maxN:0;
   return {label,val,max};
  });
  const autoMax=Math.max(1,...rows.map(r=>r.val));
  const capacity=Math.max(1,metrics?.height===undefined?Math.max(2,w.h):Math.floor(metrics.height/(w.h<=3?58:74)));
  const smooth=w.scroll==='smooth';
  const unit=w.unit?` ${w.unit}`:'';
  const rowMarkup=(r,idx)=>{
   const denom=r.max||autoMax;
   const pct=Math.max(0,Math.min(100,Math.round((r.val/denom)*100)));
   const valText=r.max?`${r.val} / ${r.max}${unit}`:`${r.val}${unit}`;
   return `<div class="bar-row"><div class="bar-head"><span class="bar-rank">${idx+1}</span><b>${esc(r.label)}</b><small>${esc(valText)}</small></div><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div></div>`;
  };
  if(!rows.length){
   body=empty('Puan veya hedef satırı ekleyin.');
  }else if(smooth&&rows.length>capacity){
   body=vscrollWrap(rows.map((r,i)=>rowMarkup(r,i)).join(''),rows.length,w.interval,'bar-list');
  }else{
   const limit=smooth?rows.length:Math.max(1,capacity);
   const page=smooth?0:listPage(rows.length,limit,rotation,w);
   const slice=smooth?rows:rows.slice(page*limit,page*limit+limit);
   body=`<div class="bar-list">${slice.map((r,i)=>rowMarkup(r,page*limit+i)).join('')}</div>`;
  }
 } else if(renderer==='word'){
  body=`<div class="word-card">${w.unit?`<span class="word-tag">${esc(w.unit)}</span>`:''}<h2>${esc(w.value)}</h2><p>${esc(w.text)}</p>${w.subtitle?`<blockquote>${esc(w.subtitle)}</blockquote>`:''}</div>`;
 } else if(renderer==='quote'){
  const raw=String(w.text||'');
  const blocks=raw.includes('\n---\n')?raw.split(/\n---\n/).map(s=>s.trim()).filter(Boolean):[raw];
  const slide=quarterPage(blocks.length,1,rotation,15000);
  const block=blocks[slide]||'';
  const pipeIdx=blocks.length>1?block.lastIndexOf('|'):-1;
  const quoteText=pipeIdx>=0?block.slice(0,pipeIdx).trim():block;
  const quoteSub=pipeIdx>=0?block.slice(pipeIdx+1).trim():w.subtitle;
  body=`<div class="quote-content"><div class="quote-mark">“</div><blockquote>${esc(quoteText)}</blockquote><span>${esc(quoteSub)}</span>${blocks.length>1?`<small class="quote-count">${slide+1} / ${blocks.length}</small>`:''}</div>`;
 } else if(renderer==='clock'){
  body=`<div class="clock-content"><b data-live-clock>${timeText()}</b><span>${esc(dateText())}</span></div>`;
 } else if(renderer==='calendar'){
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Istanbul',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(now());const get=t=>Number(parts.find(p=>p.type===t).value),year=get('year'),month=get('month')-1,day=get('day');
  const start=(new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7,total=new Date(Date.UTC(year,month+1,0)).getUTCDate();
  body=`<div class="calendar-month">${esc(new Intl.DateTimeFormat('tr-TR',{month:'long',year:'numeric',timeZone:'Europe/Istanbul'}).format(now()))}</div><div class="calendar-grid">${['Pt','Sa','Ça','Pe','Cu','Ct','Pz'].map(d=>`<small>${d}</small>`).join('')}${Array(start).fill('<span></span>').join('')}${Array.from({length:total},(_,i)=>{const col=(start+i)%7;const cls=[i+1===day?'today':'',col>=5?'weekend':''].filter(Boolean).join(' ');return `<span class="${cls}">${i+1}</span>`;}).join('')}</div>`;
 } else if(renderer==='lesson'){
  const s=lessonStatus(state);
  body=`<div class="lesson-content">${icon('bell',52)}<h2>${esc(s.label)}</h2>${s.remaining?`<div class="lesson-rem">${s.remaining} dk kaldı</div>`:''}${s.duration?`<div class="lesson-progress"><div style="width:${s.progress}%"></div></div>`:''}<p>${s.end?`Sonraki zil: ${esc(s.end)}`:'Yarın yeniden görüşmek üzere.'}</p></div>`;
 } else if(renderer==='list'){
  const items=String(w.items||'').split('\n').map(s=>s.trim()).filter(Boolean);
  const capacity=Math.max(1,metrics?.height===undefined?Math.floor(w.h*1.1):Math.floor(metrics.height/(w.h<=3?54:80)));
  const smooth=w.scroll==='smooth';
  const rowMarkup=(raw,idx)=>{
   let line=raw,check=null;
   if(/^\[[xX✓]\]\s*/.test(line)){check=true;line=line.replace(/^\[[xX✓]\]\s*/,'');}
   else if(/^\[\s*\]\s*/.test(line)){check=false;line=line.replace(/^\[\s*\]\s*/,'');}
   const pipe=line.indexOf('|');
   const content=pipe>=0?`<p><b>${esc(line.slice(0,pipe).trim())}</b><small class="list-detail">${esc(line.slice(pipe+1).trim())}</small></p>`:`<p>${esc(line)}</p>`;
   const marker=check!==null?`<span class="list-check ${check?'done':''}">${check?icon('check',16):''}</span>`:`<span>${String(idx+1).padStart(2,'0')}</span>`;
   return `<div>${marker}${content}</div>`;
  };
  if(!items.length){
   body=empty('Listeye öğeler ekleyin.');
  }else if(smooth&&items.length>capacity){
   body=vscrollWrap(items.map((raw,i)=>rowMarkup(raw,i)).join(''),items.length,w.interval,'generic-list');
  }else{
   const limit=smooth?items.length:Math.max(1,capacity);
   const page=smooth?0:listPage(items.length,limit,rotation,w);
   const slice=smooth?items:items.slice(page*limit,page*limit+limit);
   body=`<div class="generic-list">${slice.map((raw,i)=>rowMarkup(raw,page*limit+i)).join('')}</div>`;
  }
 } else if(renderer==='image'||renderer==='slideshow'||renderer==='video'){
  const media=w.media.map(id=>state.media.find(m=>m.id===id)).filter(Boolean);
  const slide=renderer==='slideshow'?quarterPage(media.length,1,rotation,Math.max(3,Number(w.interval)||8)*1000):0;
  const m=media[slide];
  body=m?(renderer==='video'?`<video class="widget-media" src="${esc(m.url)}" autoplay muted loop playsinline style="object-fit:${esc(w.fit)}"></video>`:renderer==='slideshow'&&media.length>1?`<div class="media-stage"><img class="widget-media" src="${esc(m.url)}" alt="${esc(m.name)}" style="object-fit:${esc(w.fit)}"><span class="media-counter">${slide+1} / ${media.length}</span></div>`:`<img class="widget-media" src="${esc(m.url)}" alt="${esc(m.name)}" style="object-fit:${esc(w.fit)}">`):empty('Özelliklerden medya seçin.');
 } else if(renderer==='counter'){
  const valStr=String(w.value||'').trim();
  let pct=null;
  const frac=valStr.match(/^(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)$/);
  if(frac){
   const a=Number(frac[1].replace(',','.')),b=Number(frac[2].replace(',','.'));
   if(b>0)pct=Math.max(0,Math.min(100,Math.round((a/b)*100)));
  }else if(String(w.unit||'').trim()==='%'){
   const n=Number(valStr.replace(',','.'));
   if(Number.isFinite(n))pct=Math.max(0,Math.min(100,Math.round(n)));
  }
  body=`<div class="counter-content"><b>${esc(w.value)}<small>${esc(w.unit)}</small></b><p>${esc(w.text)}</p>${pct!==null?`<div class="goal-bar"><div class="goal-track"><div class="goal-fill" style="width:${pct}%"></div></div><span class="goal-pct">%${pct}</span></div>`:''}${w.subtitle?`<span class="counter-sub">${esc(w.subtitle)}</span>`:''}</div>`;
 } else if(renderer==='weather'){
  const ico=weatherIcon(w.text);
  body=`<div class="weather-card"><div class="weather-main"><span class="weather-icon">${icon(ico,58)}</span><b>${esc(w.value)}<small>${esc(w.unit)}</small></b></div><p class="weather-cond">${esc(w.text)}</p>${w.subtitle?`<span class="counter-sub">${esc(w.subtitle)}</span>`:''}</div>`;
 } else {
  body=`<div class="text-content"><p>${esc(w.text)}</p>${w.subtitle?`<small>${esc(w.subtitle)}</small>`:''}</div>`;
 }
 return head+`<div class="widget-body">${body}</div>`;
}
export function boardHTML(state,selected=null,editable=false,rotation){
 const s=state.settings,status=lessonStatus(state);
 const mode=status.period?'lesson':status.next&&status.next>1?'break':'school';
 const statusTitle=mode==='lesson'?'Ders saati':mode==='break'?'Teneffüs saati':'Okul saati';
 const statusDetail=mode==='lesson'?`${status.period}. ders · Bitiş ${status.end}`:status.next?`${status.next}. ders · Başlangıç ${status.end}`:status.label;
 return `<div class="board" data-theme="${esc(s.theme)}" style="${themeStyle(s.accent)}"><header class="board-header"><div class="school-lockup">${s.logo?`<img src="${esc(s.logo)}" alt="Okul logosu">`:'<div class="school-mark">'+icon('book',32)+'</div>'}<div><h1>${esc(s.school)}</h1>${s.subtitle?`<p>${esc(s.subtitle)}</p>`:''}</div></div><div class="board-status" data-mode="${mode}">${icon('bell',30)}<div><b>${esc(statusTitle)}</b><span>${esc(statusDetail)}</span></div></div><div class="board-date"><span>${esc(dateText())}</span><b data-live-clock>${timeText()}</b></div></header><main class="board-grid">${state.widgets.map(w=>`<article class="board-widget ${w.h<=3?'short-widget':''} ${w.id===selected?'selected':''} ${isDark(w.color)?'inverse':''}" data-widget="${esc(w.id)}" tabindex="${editable?'0':'-1'}" aria-label="${esc(w.title)}" style="grid-column:${w.x+1}/span ${w.w};grid-row:${w.y+1}/span ${w.h};background:${esc(w.color)}">${editable?`<div class="widget-drag-label">${icon('grip',18)} ${esc(w.title)}</div>`:''}${widgetContent(w,state,undefined,rotation)}${editable?'<div class="resize-handle" title="Boyutlandır"></div>':''}</article>`).join('')}</main><footer class="board-footer"><span class="ticker-label">${icon('megaphone',23)} OKUL PANOSU</span><div class="ticker-window"><div class="ticker-text">${esc(s.ticker)}</div></div><span class="footer-brand">okul<b>pano</b><i></i></span></footer></div>`;
}
