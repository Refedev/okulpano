export const uid=()=>globalThis.crypto?.randomUUID?.()||`w-${Date.now()}-${Math.random().toString(16).slice(2)}`;
export const clone=x=>JSON.parse(JSON.stringify(x));
export const SCHOOL_NAME='Kadri Şaman MTSO MTAL';
export const MAX_PAGES=12;
export const DAYS=['Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi','Pazar'];
export const now=()=>new Date();
export const dateKey=(date=now())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul'}).format(date);
export const dayName=(date=now())=>new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',weekday:'long'}).format(date).replace(/^./,s=>s.toLocaleUpperCase('tr'));
export const timeText=(date=now())=>new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date);
export const dateText=(date=now())=>new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'long',weekday:'long'}).format(date);
export const periodTimes=[['08:30','09:10'],['09:20','10:00'],['10:10','10:50'],['11:00','11:40'],['12:30','13:10'],['13:20','14:00'],['14:10','14:50'],['15:00','15:40']];
export const PERIOD_PRESETS=[
 {count:6,label:'6 ders',note:'08:30 – 14:00 (öğle arası)',periods:[['08:30','09:10'],['09:20','10:00'],['10:10','10:50'],['11:00','11:40'],['12:30','13:10'],['13:20','14:00']]},
 {count:7,label:'7 ders',note:'08:30 – 14:50 (öğle arası)',periods:[['08:30','09:10'],['09:20','10:00'],['10:10','10:50'],['11:00','11:40'],['12:30','13:10'],['13:20','14:00'],['14:10','14:50']]},
 {count:8,label:'8 ders',note:'08:30 – 15:40 (standart)',periods:periodTimes},
 {count:10,label:'10 ders',note:'08:30 – 17:20 (tam gün)',periods:[['08:30','09:10'],['09:20','10:00'],['10:10','10:50'],['11:00','11:40'],['12:30','13:10'],['13:20','14:00'],['14:10','14:50'],['15:00','15:40'],['15:50','16:30'],['16:40','17:20']]}
];
const toWidgetMeta=([id,name,category,description,icon,renderer])=>({id,name,category,description,icon,renderer});
export const widgetTypes=[
 ['classrooms','Derslik planı','Okul','Güncel ders için sınıf–derslik eşleşmeleri.','table','schedule'],
 ['free_rooms','Boş derslikler','Okul','Mevcut derste boş olan sınıfları canlı listeler.','check','free_rooms'],
 ['duty','Nöbetçi öğretmenler','Okul','Günün nöbetçileri ve görev yerleri.','users','duty'],
 ['announcements','Duyurular','Okul','Yayın tarihine göre okul duyuru slaytları.','megaphone','announcements'],
 ['school_summary','Günün özeti','Okul','Aktif sınıf, boş derslik, nöbet ve duyuru özeti.','layers','summary'],
 ['exams','Sınav & etkinlik','Okul','Tarihli, otomatik kalan gün hesaplı takvim.','calendar','timeline'],
 ['menu','Yemek menüsü','Okul','Yemek listesi ve otomatik toplam kalori (kcal).','utensils','menu'],
 ['contact','İletişim bilgileri','Okul','Etiket | Değer biçiminde düzenli okul bilgileri.','phone','kv'],
 ['emergency','Önemli duyuru','Okul','Yüksek dikkat çeken uyarı şeritli bilgilendirme.','alert','alert'],
 ['bells','Zil çizelgesi','Zaman','Tüm günün ders saatleri; aktif dersi vurgular.','bell','bells'],
 ['lesson','Ders durumu','Zaman','Kalan dakika ve canlı ilerleme çubuğu.','timer','lesson'],
 ['clock','Dijital saat','Zaman','İstanbul saat diliminde canlı saat ve tarih.','clock','clock'],
 ['date','Aylık takvim','Zaman','Günün tarihi ve hafta sonu vurgulu ay takvimi.','calendar','calendar'],
 ['countdown','Geri sayım','Zaman','Önemli bir güne kalan süre ve tarih rozeti.','sparkles','countdown'],
 ['list','Madde listesi','İçerik','Kural, kulüp veya görev listesi (onay kutusu destekli).','check','list'],
 ['scoreboard','Puan & hedef listesi','İçerik','Yatay çubuk grafikle sınıf veya kulüp sıralaması.','award','bars'],
 ['word','Günün kavramı','İçerik','Kelime/terim, telaffuz, anlam ve örnek cümle kartı.','book','word'],
 ['quote','Günün sözü','İçerik','Alıntı, kitap veya değer sözü (--- ile çoklu döngü).','quote','quote'],
 ['text','Serbest metin','İçerik','Karşılama, hatırlatma, proje veya özel duyuru notu.','text','text'],
 ['counter','Sayısal gösterge','İçerik','Büyük sayı ve isteğe bağlı hedef çubuğu (74/100).','hash','counter'],
 ['weather','Hava durumu','İçerik','Elle girilen sıcaklık; metne göre otomatik ikon.','sun','weather'],
 ['image','Fotoğraf','Medya','Cihazdan yüklenen tek yerel görsel.','image','image'],
 ['slideshow','Fotoğraf slaytı','Medya','Yüklenen görselleri sırayla ve sayaçla gösterir.','images','slideshow'],
 ['video','Video','Medya','Sessiz, döngüde yerel video oynatıcı.','play','video']
].map(toWidgetMeta);
export const legacyWidgetTypes=[
 ['next_classrooms','Sonraki ders','Okul','Bir sonraki dersin sınıf–derslik planı (otomatik).','arrow','next_schedule'],
 ['birthday','Doğum günleri','Okul','GG.AA tarihine göre bugünkü ve yaklaşan kutlamalar.','gift','birthday'],
 ['events','Etkinlik takvimi','Okul','Tarihli etkinlik listesi.','calendar','timeline'],
 ['achievements','Başarılarımız','Okul','Öğrenci ve okul başarıları.','award','list'],
 ['clubs','Kulüp duyuruları','Okul','Kulüp toplantı ve etkinlikleri.','users','list'],
 ['rules','Okul kuralları','Okul','Okunaklı kural listesi.','check','list'],
 ['book','Haftanın kitabı','İçerik','Kitap önerisi ve yazarı.','book','quote'],
 ['values','Değerlerimiz','İçerik','Okulun ortak değerleri.','heart','quote'],
 ['project','Proje köşesi','Okul','Okuldaki projeler.','sparkles','text'],
 ['reminder','Hatırlatma','İçerik','Hatırlatma kartı.','pin','text'],
 ['welcome','Karşılama','İçerik','Karşılama metni.','hand','text']
].map(toWidgetMeta);
export function findWidgetType(id){
 return widgetTypes.find(v=>v.id===id)||legacyWidgetTypes.find(v=>v.id===id);
}
export const LIST_RENDERERS=['schedule','next_schedule','free_rooms','duty','bells','timeline','menu','birthday','kv','list','bars'];
const offsetDateKey=days=>dateKey(new Date(Date.now()+days*86400000));
const offsetDayMonth=days=>{const [,m,d]=offsetDateKey(days).split('-');return `${d}.${m}`;};
export function makeWidget(type,x=0,y=0){
 const t=findWidgetType(type);
 const dims={
  clock:[4,2],free_rooms:[4,3],school_summary:[4,3],lesson:[4,3],countdown:[4,3],emergency:[4,3],word:[4,3],
  quote:[3,3],weather:[3,3],counter:[3,3],next_classrooms:[4,5],bells:[4,6]
 };
 const [w,h]=dims[type]||[4,4];
 const color=type==='emergency'?'#fff0e9':(type==='quote'||type==='book'||type==='values')?'#eaf0dc':type==='countdown'?'#193e38':'#ffffff';
 const defaults={
  menu:{subtitle:'Öğle Yemeği · 12:00 – 13:00',items:'Mercimek Çorbası | 180\nOrman Kebabı | 420\nPirinç Pilavı | 260\nAyran | 75'},
  exams:{items:`${offsetDateKey(2)} | Matematik Yazılısı | 9. Sınıflar\n${offsetDateKey(6)} | Bilim ve Proje Günü | Konferans Salonu\n${offsetDateKey(12)} | İngilizce Sınavı | Tüm Sınıflar`},
  events:{items:`${offsetDateKey(2)} | Bilim Şenliği | Bahçe\n${offsetDateKey(5)} | Kitap Okuma Saati | Kütüphane`},
  birthday:{items:`${offsetDayMonth(0)} | Örnek Öğrenci | 10/A\n${offsetDayMonth(3)} | Deniz Kaya | 9/B\n${offsetDayMonth(7)} | Mert Demir | 11/A`},
  contact:{items:'Telefon | (0324) 000 00 00\nE-posta | okul@meb.k12.tr\nAdres | Merkez / Türkiye\nOkul Kodu | 123456'},
  emergency:{subtitle:'ÖNEMLİ BİLGİLENDİRME',text:'Önemli bilgilendirme metnini buradan düzenleyin.'},
  list:{items:'Derslere zamanında katılalım\n[x] Kütüphane kitapları zamanında teslim edilir\nKoridorlarda sessiz olalım | Tüm katlar'},
  scoreboard:{unit:'puan',items:'10/A | 92 | 100\n11/B | 84 | 100\n9/A | 76 | 100\n12/A | 68 | 100'},
  word:{value:'Resilience',unit:'İngilizce · isim',text:'Zorluklar karşısında esnek kalabilme ve hızla toparlanma gücü.',subtitle:'Success requires patience and resilience.'},
  weather:{value:'21',unit:'°C',text:'Parçalı bulutlu',subtitle:'Hissedilen 20°C · Elle girilen bilgi'},
  counter:{value:'74/100',unit:'kitap',text:'Aylık okuma hedefi',subtitle:'Bu ay'},
  quote:{text:'Hayatta en hakiki mürşit ilimdir.',subtitle:'Mustafa Kemal Atatürk'},
  book:{text:'Küçük Prens',subtitle:'Antoine de Saint-Exupéry'},
  values:{text:'Birlikte öğrenir, birlikte büyürüz.',subtitle:'Okul Değerlerimiz'},
  welcome:{text:'Okulumuza hoş geldiniz.',subtitle:'İyi dersler dileriz.'}
 };
 const d=defaults[type]||{};
 const isList=LIST_RENDERERS.includes(t?.renderer);
 return {
  id:uid(),type,title:t?.name||'Widget',x,y,w,h,color,
  text:d.text??'İçeriğinizi buradan düzenleyin.',
  subtitle:d.subtitle??'',
  items:d.items??'Birinci öğe\nİkinci öğe\nÜçüncü öğe',
  value:d.value??'24',
  unit:d.unit??'',
  target:'2027-04-23T09:00',
  label:'23 Nisan Ulusal Egemenlik ve Çocuk Bayramı',
  media:[],interval:isList?10:8,fit:'cover',scroll:'page',period:0,
  limit:(type==='classrooms'||type==='next_classrooms'||type==='free_rooms')?12:6
 };
}
const defaultPages=[{id:'main',title:'Günlük pano'},{id:'details',title:'Derslikler ve nöbet'}];

export function withPages(state){
 if(Array.isArray(state.pages)&&state.pages.length)return state;
 const details=[
  {...makeWidget('classrooms'),id:'default-details-classrooms',page:'details',x:0,y:0,w:8,h:8,limit:12},
  {...makeWidget('duty'),id:'default-details-duty',page:'details',x:8,y:0,w:4,h:6,limit:6},
  {...makeWidget('clock'),id:'default-details-clock',page:'details',x:8,y:6,w:4,h:2}
 ];
 return {...state,pages:clone(defaultPages),widgets:[...state.widgets,...details],settings:{
  ...state.settings,school:state.settings.school==='Cumhuriyet Anadolu Lisesi'?SCHOOL_NAME:state.settings.school
 }};
}

export function widgetsOnPage(state,pageId){
 return state.widgets.filter(widget=>(widget.page||'main')===pageId);
}

export function boardPage(state,pageId){
 return {...state,widgets:widgetsOnPage(state,pageId)};
}

export function initialState(){
 const classes=['9/A','9/B','10/A','10/B','11/A','12/A'];
 const teachers=['Ayşe Yılmaz','Mehmet Demir','Zeynep Kaya','Emre Çelik','Elif Aydın','Can Özkan'];
 const classrooms=[];
 DAYS.slice(0,5).forEach((gun,day)=>{for(let ders=1;ders<=8;ders++) classes.forEach((sinif,i)=>classrooms.push({id:uid(),gun,tarih:'',sinif,ders,derslik:String(7+((i+day+ders-1)%8)),ogretmen:teachers[i]}));});
 const duty=[];
 DAYS.slice(0,5).forEach((gun,day)=>['Zemin kat','1. kat','2. kat','Bahçe'].forEach((yer,i)=>duty.push({id:uid(),gun,tarih:'',ad:teachers[(day+i)%teachers.length],yer})));
 const widgets=[
 {...makeWidget('classrooms'),x:0,y:0,w:5,h:8,title:'Derslik planı',period:0,limit:12},
 {...makeWidget('announcements'),x:5,y:0,w:4,h:5,title:'Okuldan haberler'},
 {...makeWidget('duty'),x:9,y:0,w:3,h:5,title:'Nöbetçi öğretmenler',color:'#e7f2ed',limit:5},
 {...makeWidget('countdown'),x:5,y:5,w:4,h:3,title:'Birlikte kutluyoruz',color:'#193e38'},
 {...makeWidget('quote'),x:9,y:5,w:3,h:3,title:'Günün sözü',color:'#eaf0dc'}
 ];
 return withPages({settings:{school:SCHOOL_NAME,subtitle:'',accent:'#247b64',theme:'light',ratio:'16:9',ticker:'İyi bir hafta, güzel bir başlangıç. • Kitap okumaya her gün 20 dakika ayırmayı unutmayın. • Bu pano örnek veriler içerir.',logo:'',periods:periodTimes},widgets,classrooms,duty,announcements:[
 {id:uid(),title:'Gelecek, merak edenlerle başlar.',text:'Bilim ve teknoloji kulübümüzün yeni dönem atölyelerine tüm öğrencilerimiz davetlidir.',tag:'BİLİM & TEKNOLOJİ',date:'',end:'',featured:true},
 {id:uid(),title:'Kütüphanede buluşalım',text:'Kitap paylaşım köşemize sen de bir kitap bırak.',tag:'OKUL YAŞAMI',date:'',end:'',featured:false}
 ],media:[],publishedAt:null});
}

export const THEME_COLORS=[
 ['#247b64','Orman yeşili'],
 ['#1f5f8b','Okyanus mavisi'],
 ['#274073','Klasik lacivert'],
 ['#8f2d3b','Okul bordosu'],
 ['#5b4b8a','Gece moru'],
 ['#14747e','Turkuaz'],
 ['#8c5327','Toprak amber'],
 ['#3b4652','Antrasit gri']
];

const HEX_COLOR=/^#[0-9a-fA-F]{6}$/;

function hexToHsl(hex){
 const clean=hex.slice(1);
 const r=parseInt(clean.slice(0,2),16)/255;
 const g=parseInt(clean.slice(2,4),16)/255;
 const b=parseInt(clean.slice(4,6),16)/255;
 const max=Math.max(r,g,b),min=Math.min(r,g,b);
 const d=max-min;
 let h=0;
 const l=(max+min)/2;
 const s=d===0?0:d/(1-Math.abs(2*l-1));
 if(d!==0){
  if(max===r)h=((g-b)/d)%6;
  else if(max===g)h=(b-r)/d+2;
  else h=(r-g)/d+4;
  h=Math.round(h*60);
  if(h<0)h+=360;
 }
 return {h,s:Math.round(s*100),l:Math.round(l*100)};
}

function hslToHex(h,s,l){
 const sn=Math.max(0,Math.min(100,s))/100;
 const ln=Math.max(0,Math.min(100,l))/100;
 const hn=((h%360)+360)%360;
 const c=(1-Math.abs(2*ln-1))*sn;
 const x=c*(1-Math.abs((hn/60)%2-1));
 const m=ln-c/2;
 let r=0,g=0,b=0;
 if(hn<60){r=c;g=x;}
 else if(hn<120){r=x;g=c;}
 else if(hn<180){g=c;b=x;}
 else if(hn<240){g=x;b=c;}
 else if(hn<300){r=x;b=c;}
 else{r=c;b=x;}
 const byte=v=>Math.max(0,Math.min(255,Math.round((v+m)*255))).toString(16).padStart(2,'0');
 return `#${byte(r)}${byte(g)}${byte(b)}`;
}

export function themePalette(accent='#247b64'){
 const normalized=HEX_COLOR.test(String(accent||''))?String(accent).toLowerCase():'#247b64';
 const {h,s,l}=hexToHsl(normalized);
 const sat=(mult,max)=>s<8?Math.round(s):Math.min(max,Math.max(10,Math.round(s*mult)));
 const isBrightHue=h>=42&&h<=170;
 const btnL=Math.max(26,Math.min(isBrightHue?34:40,Math.round(l)));
 return {
  accent:normalized,
  btn:hslToHex(h,sat(0.95,68),btnL),
  btnHover:hslToHex(h,sat(0.95,68),Math.max(18,btnL-6)),
  deep:hslToHex(h,sat(0.85,52),16),
  deep2:hslToHex(h,sat(0.85,50),11),
  deepSoft:hslToHex(h,sat(0.70,42),25),
  deepBorder:hslToHex(h,sat(0.50,36),40),
  onDarkMuted:hslToHex(h,sat(0.42,34),76),
  ring:hslToHex(h,sat(0.90,64),52),
  ringSoft:hslToHex(h,sat(0.65,50),75),
  soft:hslToHex(h,sat(0.60,44),86),
  soft2:hslToHex(h,sat(0.50,38),91),
  tint:hslToHex(h,sat(0.45,34),95),
  bg:hslToHex(h,sat(0.28,22),95),
  footer:hslToHex(h,sat(0.32,24),90),
  border:hslToHex(h,sat(0.30,24),85),
  ink:hslToHex(h,sat(0.65,45),24),
  ink2:hslToHex(h,sat(0.42,32),36),
  muted:hslToHex(h,sat(0.25,22),50),
  darkBg:hslToHex(h,sat(0.75,46),12),
  darkCard:hslToHex(h,sat(0.62,40),19),
  darkCard2:hslToHex(h,sat(0.52,34),24),
  darkBorder:hslToHex(h,sat(0.45,30),31),
  darkText:hslToHex(h,sat(0.30,24),88),
  darkMuted:hslToHex(h,sat(0.28,22),68)
 };
}

export function themeVars(accent='#247b64'){
 const p=themePalette(accent);
 return {
  '--accent':p.accent,
  '--green':p.btn,
  '--accent-btn':p.btn,
  '--accent-btn-hover':p.btnHover,
  '--accent-deep':p.deep,
  '--accent-deep-2':p.deep2,
  '--accent-deep-soft':p.deepSoft,
  '--accent-deep-border':p.deepBorder,
  '--accent-on-dark-muted':p.onDarkMuted,
  '--accent-ring':p.ring,
  '--accent-ring-soft':p.ringSoft,
  '--accent-soft':p.soft,
  '--accent-soft-2':p.soft2,
  '--accent-tint':p.tint,
  '--accent-bg':p.bg,
  '--accent-footer':p.footer,
  '--accent-border':p.border,
  '--accent-ink':p.ink,
  '--accent-ink-2':p.ink2,
  '--accent-muted':p.muted,
  '--accent-dark-bg':p.darkBg,
  '--accent-dark-card':p.darkCard,
  '--accent-dark-card-2':p.darkCard2,
  '--accent-dark-border':p.darkBorder,
  '--accent-dark-text':p.darkText,
  '--accent-dark-muted':p.darkMuted
 };
}

export function themeStyle(accent='#247b64'){
 return Object.entries(themeVars(accent)).map(([k,v])=>`${k}:${v}`).join(';');
}

export function harmonizeThemeWidgets(widgets,nextAccent,prevAccent='#247b64'){
 if(!Array.isArray(widgets))return widgets;
 const prev=themePalette(prevAccent),next=themePalette(nextAccent);
 const deepSet=new Set(['#193e38',prev.deep]);
 const softSet=new Set(['#e7f2ed',prev.soft2]);
 const tintSet=new Set(['#eaf0dc','#e9f2d7',prev.tint]);
 for(const w of widgets){
  if(!w||typeof w.color!=='string')continue;
  const c=w.color.toLowerCase();
  if(deepSet.has(c))w.color=next.deep;
  else if(softSet.has(c))w.color=next.soft2;
  else if(tintSet.has(c))w.color=next.tint;
 }
 return widgets;
}

export const STRUCTURED_RENDERERS=['menu','timeline','birthday','kv','bars','list'];
const cleanCell=v=>String(v??'').replace(/[\r\n|]+/g,' ').replace(/\s+/g,' ').trim();
function normalizeISODate(raw){
 const s=String(raw||'').trim();
 let y,m,d,match=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 if(match){[,y,m,d]=match.map(Number);}
 else{
  match=s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if(!match)return '';
  [,d,m,y]=match.map(Number);
 }
 const dt=new Date(Date.UTC(y,m-1,d));
 if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return '';
 return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}
function normalizeMonthDay(raw){
 const s=String(raw||'').trim();
 const full=normalizeISODate(s);
 if(full)return `${full.slice(8,10)}.${full.slice(5,7)}`;
 const match=s.match(/^(\d{1,2})[./](\d{1,2})$/);
 if(!match)return '';
 const d=Number(match[1]),m=Number(match[2]);
 const dt=new Date(Date.UTC(2024,m-1,d));
 if(dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return '';
 return `${String(d).padStart(2,'0')}.${String(m).padStart(2,'0')}`;
}
export function emptyStructuredRow(renderer,existingRows=[]){
 if(renderer==='menu')return {name:'',kcal:''};
 if(renderer==='timeline')return {date:'',title:'',detail:''};
 if(renderer==='birthday')return {date:'',name:'',note:''};
 if(renderer==='kv')return {key:'',value:''};
 if(renderer==='bars')return {label:'',value:'',max:''};
 if(renderer==='list')return {check:existingRows.some(r=>r.check&&r.check!=='none')?'todo':'none',text:'',detail:''};
 return {};
}
export function parseStructuredItems(renderer,text){
 const lines=String(text||'').split('\n').map(l=>l.trim()).filter(Boolean);
 if(renderer==='menu')return lines.map(l=>{const p=l.split('|').map(s=>s.trim());return {name:p[0]||'',kcal:(p[1]||'').replace(/\s*kcal$/i,'').trim()};});
 if(renderer==='timeline')return lines.map(l=>{const p=l.split('|').map(s=>s.trim()),iso=normalizeISODate(p[0]);return iso?{date:iso,title:p[1]||'',detail:p.slice(2).join(' · ')}:{date:'',title:p[0]||'',detail:p.slice(1).join(' · ')};});
 if(renderer==='birthday')return lines.map(l=>{const p=l.split('|').map(s=>s.trim()),md=normalizeMonthDay(p[0]);return md?{date:md,name:p[1]||'',note:p.slice(2).join(' · ')}:{date:'',name:p[0]||'',note:p.slice(1).join(' · ')};});
 if(renderer==='kv')return lines.map(l=>{const i=l.indexOf('|');return i>=0?{key:l.slice(0,i).trim(),value:l.slice(i+1).trim()}:{key:'',value:l};});
 if(renderer==='bars')return lines.map(l=>{const p=l.split('|').map(s=>s.trim());return {label:p[0]||'',value:p[1]||'',max:p[2]||''};});
 if(renderer==='list')return lines.map(l=>{
  let line=l,check='none';
  if(/^\[[xX✓]\]\s*/.test(line)){check='done';line=line.replace(/^\[[xX✓]\]\s*/,'');}
  else if(/^\[\s*\]\s*/.test(line)){check='todo';line=line.replace(/^\[\s*\]\s*/,'');}
  const i=line.indexOf('|');
  return i>=0?{check,text:line.slice(0,i).trim(),detail:line.slice(i+1).trim()}:{check,text:line,detail:''};
 });
 return [];
}
export function serializeStructuredItems(renderer,rows){
 const out=[];
 for(const row of (rows||[])){
  if(!row||typeof row!=='object')continue;
  if(renderer==='menu'){
   const name=cleanCell(row.name),kcal=cleanCell(row.kcal).replace(/\s*kcal$/i,'').trim();
   if(!name)continue;
   out.push(kcal?`${name} | ${kcal}`:name);
  }else if(renderer==='timeline'){
   const date=normalizeISODate(row.date)||cleanCell(row.date),title=cleanCell(row.title),detail=cleanCell(row.detail);
   if(!date&&!title&&!detail)continue;
   if(date)out.push(detail?`${date} | ${title} | ${detail}`:title?`${date} | ${title}`:date);
   else out.push(detail?`${title} | ${detail}`:title);
  }else if(renderer==='birthday'){
   const date=normalizeMonthDay(row.date)||cleanCell(row.date),name=cleanCell(row.name),note=cleanCell(row.note);
   if(!date&&!name&&!note)continue;
   if(date)out.push(note?`${date} | ${name} | ${note}`:name?`${date} | ${name}`:date);
   else out.push(note?`${name} | ${note}`:name);
  }else if(renderer==='kv'){
   const key=cleanCell(row.key),value=cleanCell(row.value);
   if(!key&&!value)continue;
   out.push(key?`${key} | ${value}`:value);
  }else if(renderer==='bars'){
   const label=cleanCell(row.label),value=cleanCell(row.value),max=cleanCell(row.max);
   if(!label&&!value&&!max)continue;
   if(max)out.push(`${label} | ${value||'0'} | ${max}`);
   else if(value)out.push(`${label} | ${value}`);
   else out.push(label);
  }else if(renderer==='list'){
   const text=cleanCell(row.text),detail=cleanCell(row.detail);
   if(!text&&!detail)continue;
   const prefix=row.check==='done'?'[x] ':row.check==='todo'?'[ ] ':'';
   out.push(prefix+(detail?`${text} | ${detail}`:text));
  }
 }
 return out.join('\n');
}
