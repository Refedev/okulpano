import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,dateKey,timeText,withPages,boardPage,widgetTypes,findWidgetType,makeWidget,THEME_COLORS,themePalette,themeStyle,harmonizeThemeWidgets,STRUCTURED_RENDERERS,parseStructuredItems,serializeStructuredItems,emptyStructuredRow} from '../dist/defaults.js';
import {todayRows,boardHTML,widgetContent,scheduleLayout} from '../dist/widgets.js';
import {rotationFrame} from '../dist/rotation.js';
import {parseCSV,validateRows} from '../dist/import.js';
import {validatePeriods,nextPeriodSlot,createWizardState,validateWizardStep} from '../dist/setup.js';

test('a dated classroom override replaces only the matching weekly class and period',()=>{
 const rows=[{gun:'Salı',tarih:'',sinif:'9/A',ders:1,derslik:'7'},{gun:'Salı',tarih:'',sinif:'9/B',ders:1,derslik:'8'},{gun:'',tarih:'2026-11-03',sinif:'9/A',ders:1,derslik:'13'}];
 const result=todayRows(rows,'2026-11-03');assert.equal(result.length,2);assert.equal(result.find(r=>r.sinif==='9/A').derslik,'13');
});
test('Istanbul day rolls over three hours before UTC',()=>assert.equal(dateKey(new Date('2026-11-02T21:30:00Z')),'2026-11-03'));
test('CSV quoted multiline fields survive import',()=>assert.deepEqual(parseCSV('ad;yer\n"Ayşe\nYılmaz";"Kat; 1"\n'),[['ad','yer'],['Ayşe\nYılmaz','Kat; 1']]));
test('weekly and dated room collisions are blocked in the demo too',()=>{
 const r=validateRows([['gun','tarih','sinif','ders','derslik'],['Salı','','9/A',1,7],['Salı','','9/B',1,13],['','2026-11-03','9/A',1,13]],'classrooms');assert.equal(r.errors.length,1);
});
test('school and announcement text is escaped in display markup',()=>{
 const s=initialState();s.settings.school='<img src=x onerror=alert(1)>';
 const html=boardHTML(s);assert.ok(!html.includes('<img src=x'));assert.ok(html.includes('&lt;img'));
});

function schedulePages(metrics,compact=false){
 const s=initialState(),w={...s.widgets[0],period:1,limit:12,...(compact?{h:2}:{})};
 s.classrooms=Array.from({length:19},(_,i)=>({id:String(i),tarih:dateKey(),gun:'',sinif:`9/A${i+1}`,ders:1,derslik:String(100+i),ogretmen:'Örnek Öğretmen'}));
 const layout=scheduleLayout(w,s,metrics),originalNow=Date.now,pages=[];
 try{for(let page=0;page<Math.ceil(s.classrooms.length/layout.limit);page++){Date.now=()=>page*10000;pages.push(widgetContent(w,s,metrics));}}finally{Date.now=originalNow;}
 return {layout,pages,classes:pages.flatMap(html=>Array.from(html.matchAll(/data-classroom="([^"]+)"/g),m=>m[1]))};
}
test('a wide classroom card paginates an odd class count without missing or duplicating records',()=>{
 const r=schedulePages({width:700,height:720});
 assert.equal(r.layout.columns,2);assert.equal(r.pages.length,2);
 assert.equal(r.classes.length,19);assert.equal(new Set(r.classes).size,19);
 assert.ok(r.pages[0].includes('data-columns="2"'));
 const rooms=r.pages.flatMap(html=>Array.from(html.matchAll(/class="room-number">([^<]*)<\/span>/g),m=>m[1]));
 assert.equal(rooms.length,19);assert.deepEqual(rooms,Array.from({length:19},(_,i)=>String(100+i)));
});
test('narrowing the same classroom card returns to one column and preserves all classes',()=>{
 const r=schedulePages({width:360,height:720});
 assert.equal(r.layout.columns,1);assert.ok(r.pages.length>2);
 assert.equal(r.classes.length,19);assert.equal(new Set(r.classes).size,19);
 assert.ok(r.pages.every(html=>html.includes('data-columns="1"')));
});
test('a short classroom card keeps rows within its available height and still shows every record',()=>{
 const r=schedulePages({width:700,height:110},true);
 assert.equal(r.layout.columns,1);assert.equal(r.layout.limit,1);
 assert.equal(r.classes.length,19);assert.equal(new Set(r.classes).size,19);
});

test('quarter boundaries switch five-row groups and the next visit resumes remaining rows',()=>{
 const state=initialState(),widget={...state.widgets[0],period:1,limit:5};
 state.classrooms=Array.from({length:23},(_,i)=>({sinif:`9/${i+1}`,derslik:String(i+1),ders:1,tarih:dateKey()}));
 const cases=[[0,0,1,5],[9999,0,1,5],[10000,0,6,5],[20000,0,11,5],[30000,0,16,5],[40000,1,1,5],[80000,0,21,3]];
 for(const [time,page,first,count] of cases){
  const frame=rotationFrame(time,2);
  const html=widgetContent(widget,state,{width:800,height:720},frame);
  const rows=Array.from(html.matchAll(/data-classroom="9\/(\d+)"/g),match=>Number(match[1]));
  assert.equal(frame.pageIndex,page);
  assert.deepEqual(rows,Array.from({length:count},(_,i)=>first+i));
 }
});

test('a legacy custom school keeps its name and its original widget layout',()=>{
 const state=initialState();
 const original=boardPage(state,'main').widgets;
 const upgraded=withPages({...state,pages:undefined,widgets:original,settings:{...state.settings,school:'Özel okul'}});
 assert.equal(upgraded.settings.school,'Özel okul');
 assert.deepEqual(boardPage(upgraded,'main').widgets,original);
 assert.ok(boardPage(upgraded,'details').widgets.length);
});

test('timeText formats midnight as 00:xx instead of 24:xx',()=>{
 assert.equal(timeText(new Date('2026-11-02T21:05:00Z')),'00:05');
});

test('boardHTML renders optional subtitle and grammatically clean status detail',()=>{
 const s=initialState();
 s.settings.subtitle='Yenişehir / Mersin';
 const withSub=boardHTML(s);
 assert.ok(withSub.includes('<p>Yenişehir / Mersin</p>'));
 assert.ok(!withSub.includes('’de başlıyor'));
 s.settings.subtitle='';
 const noSub=boardHTML(s);
 assert.ok(!noSub.includes('<p></p>'));
});

test('countdown widget handles empty, today, and yesterday calendar dates accurately',()=>{
 const s=initialState();
 const w={...s.widgets.find(x=>x.type==='countdown'),label:'Tören',target:''};
 assert.ok(widgetContent(w,s).includes('Tarih seçilmedi'));
 const today=dateKey();
 w.target=today+'T09:00';
 const todayHtml=widgetContent(w,s);
 assert.ok(todayHtml.includes('Bugün kutluyoruz!'));
 assert.ok(todayHtml.includes('>0<span>GÜN</span>'));
 const yesterday=dateKey(new Date(Date.now()-86400000));
 w.target=yesterday+'T23:59';
 assert.ok(widgetContent(w,s).includes('Etkinlik tarihi geçti'));
});

test('duty initials, list trimming, counter subtitle, and rotationFrame edge cases work cleanly',()=>{
 const s=initialState();
 s.duty=[{id:'1',gun:'',tarih:dateKey(),ad:'  Ayşe   Yılmaz  ',yer:'Bahçe'}];
 const dutyW=s.widgets.find(w=>w.type==='duty');
 assert.ok(widgetContent(dutyW,s).includes('>AY<'));

 const listW={...s.widgets[0],id:'l1',type:'rules',title:'Kurallar',items:'  Birinci  \n   \nİkinci'};
 const listHtml=widgetContent(listW,s);
 assert.ok(listHtml.includes('Birinci'));
 assert.ok(!listHtml.includes('>03<'));

 const counterW={...s.widgets[0],id:'c1',type:'counter',title:'Sayaç',value:'42',unit:'Öğrenci',text:'Proje ekibi',subtitle:'2026 dönemi'};
 assert.ok(widgetContent(counterW,s).includes('2026 dönemi'));

 const frame=rotationFrame(-500,0);
 assert.equal(frame.pageIndex,0);
 assert.equal(frame.turn,0);
});

test('validateRows clears gun on dated rows and rejects >200-char fields',()=>{
 const longName='A'.repeat(201);
 const r=validateRows([['gun','tarih','sinif','ders','derslik','ogretmen'],['Salı','2026-11-03','9/A',1,7,'Ali'],['Salı','','9/B',1,8,longName]],'classrooms');
 assert.equal(r.rows.length,1);
 assert.equal(r.rows[0].gun,'');
 assert.equal(r.errors.length,1);
});

test('setup wizard helpers validate periods, slots, and steps',()=>{
 assert.equal(validatePeriods([['08:30','09:10'],['09:20','10:00']]),'');
 assert.ok(validatePeriods([['09:00','08:30']]));
 assert.ok(validatePeriods([['08:30','09:30'],['09:15','10:00']]));
 assert.deepEqual(nextPeriodSlot([['08:30','09:10']]),['09:20','10:00']);
 assert.deepEqual(nextPeriodSlot([['23:50','23:59']]),['','']);

 const w=createWizardState();
 assert.equal(w.mode,'initial');
 assert.ok(validateWizardStep(w,'welcome'));
 w.password='okul12';w.passwordConfirm='okul12';
 assert.equal(validateWizardStep(w,'welcome'),'');
 assert.ok(validateWizardStep(w,'school'));
 w.school='Örnek Lise';
 assert.equal(validateWizardStep(w,'school'),'');
});

test('themePalette generates valid lowercase hex tokens for all presets and edge colors',()=>{
 const hexRe=/^#[0-9a-f]{6}$/;
 for(const [hex] of [...THEME_COLORS,['#3b4652'],['#ffff00'],['#000000'],['#ffffff'],['bad']]){
  const p=themePalette(hex);
  for(const [k,v] of Object.entries(p)){
   assert.match(v,hexRe,`${hex} -> ${k}=${v}`);
  }
 }
 const style=themeStyle('#1f5f8b');
 assert.ok(style.includes('--accent:#1f5f8b'));
 assert.ok(style.includes('--accent-deep:'));
 assert.ok(style.includes('--accent-dark-card:'));

 const s=initialState();
 s.settings.accent='#1f5f8b';
 const html=boardHTML(s);
 assert.ok(html.includes('--accent:#1f5f8b'));
 assert.ok(html.includes('--accent-dark-card:'));
});

test('harmonizeThemeWidgets re-maps stock/previous theme cards without touching white or custom colors',()=>{
 const blue=themePalette('#1f5f8b'),burgundy=themePalette('#8f2d3b');
 const widgets=[
  {id:'1',color:'#ffffff'},
  {id:'2',color:'#e7f2ed'},
  {id:'3',color:'#193e38'},
  {id:'4',color:'#eaf0dc'},
  {id:'5',color:'#ff00aa'}
 ];
 harmonizeThemeWidgets(widgets,'#1f5f8b','#247b64');
 assert.equal(widgets[0].color,'#ffffff');
 assert.equal(widgets[1].color,blue.soft2);
 assert.equal(widgets[2].color,blue.deep);
 assert.equal(widgets[3].color,blue.tint);
 assert.equal(widgets[4].color,'#ff00aa');

 harmonizeThemeWidgets(widgets,'#8f2d3b','#1f5f8b');
 assert.equal(widgets[0].color,'#ffffff');
 assert.equal(widgets[1].color,burgundy.soft2);
 assert.equal(widgets[2].color,burgundy.deep);
 assert.equal(widgets[3].color,burgundy.tint);
 assert.equal(widgets[4].color,'#ff00aa');
});

test('widget catalog removes generic duplicates while preserving legacy resolution and valid makeWidget defaults',()=>{
 assert.equal(widgetTypes.length,23);
 for(const retired of ['next_classrooms','birthday','menu','events','rules','book','welcome','achievements','clubs','project','reminder','values']){
  assert.ok(!widgetTypes.some(t=>t.id===retired),`${retired} should not be in catalog`);
  assert.ok(findWidgetType(retired),`${retired} should still resolve for backwards compatibility`);
 }
 for(const t of widgetTypes){
  const w=makeWidget(t.id);
  assert.equal(w.type,t.id);
  assert.ok(w.w>=2&&w.w<=12&&w.h>=2&&w.h<=8);
 }
});

test('new and upgraded functional widgets render rich specialized output',()=>{
 const s=initialState();
 const today=dateKey();

 // free_rooms: classes on today have rooms 7..14 -> add room 999 to ensure it is reported as free
 s.classrooms=[
  {id:'c1',gun:'',tarih:today,sinif:'9/A',ders:1,derslik:'101',ogretmen:'Ali'},
  {id:'c2',gun:'',tarih:today,sinif:'9/B',ders:2,derslik:'102',ogretmen:'Veli'}
 ];
 const freeHtml=widgetContent({...makeWidget('free_rooms'),period:1},s,{width:480,height:400});
 assert.ok(freeHtml.includes('102'));
 assert.ok(!freeHtml.includes('>101<'));

 // next_classrooms renders without error
 const nextHtml=widgetContent(makeWidget('next_classrooms'),s,{width:480,height:400});
 assert.ok(nextHtml.includes('SIRADAKİ'));

 // bells renders periods and detects >=30 min lunch gap
 const bellsHtml=widgetContent(makeWidget('bells'),s,{width:480,height:600});
 assert.ok(bellsHtml.includes('08:30 – 09:10'));
 assert.ok(bellsHtml.includes('Öğle arası'));

 // school_summary shows duty and announcement counts
 const sumHtml=widgetContent(makeWidget('school_summary'),s,{width:480,height:360});
 assert.ok(sumHtml.includes('Aktif sınıf'));
 assert.ok(sumHtml.includes('Boş derslik'));

 // menu sums calories
 const menuW={...makeWidget('menu'),items:'Çorba | 150\nPilav | 250'};
 const menuHtml=widgetContent(menuW,s,{width:480,height:420});
 assert.ok(menuHtml.includes('400 kcal'));

 // exams timeline shows BUGÜN and YARIN
 const tomorrow=dateKey(new Date(Date.now()+86400000));
 const examsW={...makeWidget('exams'),items:`${tomorrow} | Fizik | 10/A\n${today} | Matematik | 9/A`};
 const examsHtml=widgetContent(examsW,s,{width:480,height:420});
 assert.ok(examsHtml.includes('BUGÜN'));
 assert.ok(examsHtml.includes('YARIN'));
 assert.ok(examsHtml.indexOf('Matematik')<examsHtml.indexOf('Fizik'));

 // birthday detects today DD.MM
 const [,m,d]=today.split('-');
 const bdayW={...makeWidget('birthday'),items:`${d}.${m} | Zeynep Ak | 11/A`};
 const bdayHtml=widgetContent(bdayW,s,{width:480,height:420});
 assert.ok(bdayHtml.includes('İyi ki doğdun!'));
 assert.ok(bdayHtml.includes('Zeynep Ak'));

 // contact kv, emergency alert, list checkboxes, scoreboard bars, word
 const kvHtml=widgetContent({...makeWidget('contact'),items:'Telefon | 0324 111 22 33'},s);
 assert.ok(kvHtml.includes('kv-key'));assert.ok(kvHtml.includes('0324 111 22 33'));

 const alertHtml=widgetContent({...makeWidget('emergency'),subtitle:'ACİL',text:'Toplantı 14:00'},s);
 assert.ok(alertHtml.includes('alert-card'));assert.ok(alertHtml.includes('ACİL'));

 const listHtml=widgetContent({...makeWidget('list'),items:'[x] Hazır | Tamam\n[ ] Bekleyen'},s);
 assert.ok(listHtml.includes('list-check done'));assert.ok(listHtml.includes('list-detail'));

 const barHtml=widgetContent({...makeWidget('scoreboard'),unit:'puan',items:'10/A | 85 | 100'},s);
 assert.ok(barHtml.includes('width:85%'));assert.ok(barHtml.includes('85 / 100 puan'));

 const wordHtml=widgetContent(makeWidget('word'),s);
 assert.ok(wordHtml.includes('Resilience'));assert.ok(wordHtml.includes('word-tag'));

 // quote multi-rotation & counter goal bar & weather icons
 const quoteHtml=widgetContent({...makeWidget('quote'),text:'Birinci | Yazar 1\n---\nİkinci | Yazar 2'},s,{width:400,height:300},{group:1,pageIndex:0,quarter:1,turn:0,elapsedInTurn:0});
 assert.ok(quoteHtml.includes('İkinci'));assert.ok(quoteHtml.includes('2 / 2'));

 const counterHtml=widgetContent({...makeWidget('counter'),value:'74/100',unit:'kitap',text:'Hedef'},s);
 assert.ok(counterHtml.includes('%74'));assert.ok(counterHtml.includes('width:74%'));

 const rainHtml=widgetContent({...makeWidget('weather'),text:'Sağanak yağmurlu'},s);
 const snowHtml=widgetContent({...makeWidget('weather'),text:'Yoğun kar yağışı'},s);
 assert.notEqual(rainHtml,snowHtml);
});

test('list widgets support custom-interval page switching and overflowing smooth vertical scroll',()=>{
 const s=initialState(),today=dateKey();
 s.classrooms=Array.from({length:15},(_,i)=>({id:`c${i}`,gun:'',tarih:today,sinif:`9/${i+1}`,ders:1,derslik:String(100+i),ogretmen:'Ali'}));

 // Custom 4-second page switching
 const pageW={...makeWidget('classrooms'),period:1,scroll:'page',interval:4};
 const r0=widgetContent(pageW,s,{width:400,height:600},rotationFrame(0,1));
 const r4=widgetContent(pageW,s,{width:400,height:600},rotationFrame(4000,1));
 const r8=widgetContent(pageW,s,{width:400,height:600},rotationFrame(8000,1));
 assert.ok(r0.includes('9/1'));
 assert.ok(r4.includes('9/7')&&!r4.includes('9/1<'));
 assert.ok(r8.includes('9/13'));

 // Smooth scroll wraps overflowing lists across renderers and scales --vscroll-dur
 const smoothClassHtml=widgetContent({...makeWidget('classrooms'),period:1,scroll:'smooth',interval:10},s,{width:400,height:400});
 assert.ok(smoothClassHtml.includes('data-scroll="smooth"'));
 assert.ok(smoothClassHtml.includes('vscroll-track'));
 assert.ok(smoothClassHtml.includes('aria-hidden="true"'));
 assert.ok(smoothClassHtml.includes('--vscroll-dur:'));

 const slowMenu=widgetContent({...makeWidget('menu'),scroll:'smooth',interval:16,items:Array.from({length:12},(_,i)=>`Yemek ${i+1} | 100`).join('\n')},s,{width:400,height:260});
 const fastMenu=widgetContent({...makeWidget('menu'),scroll:'smooth',interval:5,items:Array.from({length:12},(_,i)=>`Yemek ${i+1} | 100`).join('\n')},s,{width:400,height:260});
 const slowDur=Number(slowMenu.match(/--vscroll-dur:(\d+)s/)[1]);
 const fastDur=Number(fastMenu.match(/--vscroll-dur:(\d+)s/)[1]);
 assert.ok(slowDur>fastDur);

 s.duty=Array.from({length:6},(_,i)=>({id:`d${i}`,gun:'',tarih:today,ad:`Öğretmen ${i+1}`,yer:'Bahçe'}));
 const smoothDuty=widgetContent({...makeWidget('duty'),scroll:'smooth',interval:10},s,{width:400,height:160});
 assert.ok(smoothDuty.includes('data-scroll="smooth"'));

 const smoothList=widgetContent({...makeWidget('list'),scroll:'smooth',interval:10,items:Array.from({length:10},(_,i)=>`Öğe ${i+1}`).join('\n')},s,{width:400,height:240});
 assert.ok(smoothList.includes('data-scroll="smooth"'));

 const smoothBars=widgetContent({...makeWidget('scoreboard'),scroll:'smooth',interval:10,items:Array.from({length:8},(_,i)=>`Sınıf ${i+1} | ${90-i} | 100`).join('\n')},s,{width:400,height:240});
 assert.ok(smoothBars.includes('data-scroll="smooth"'));

 // Short lists that fit in card height must NOT duplicate or animate in smooth mode
 const shortList=widgetContent({...makeWidget('list'),scroll:'smooth',interval:10,items:'Tek 1\nTek 2'},s,{width:400,height:400});
 assert.ok(!shortList.includes('data-scroll="smooth"'));
 assert.ok(!shortList.includes('vscroll-track'));
 assert.ok(!shortList.includes('vscroll-group'));
});

test('structured item row editor helpers round-trip cleanly across all 6 structured renderers',()=>{
 assert.deepEqual(STRUCTURED_RENDERERS,['menu','timeline','birthday','kv','bars','list']);
 const s=initialState();

 // menu: kcal cleanup, empty omit, and sanitization of | and newlines
 const menuRows=parseStructuredItems('menu','Mercimek Çorbası | 180 kcal\nSalata\n   ');
 assert.deepEqual(menuRows,[{name:'Mercimek Çorbası',kcal:'180'},{name:'Salata',kcal:''}]);
 assert.equal(serializeStructuredItems('menu',[...menuRows,{name:'',kcal:'90'},{name:'Pilav | Sade\nTereyağlı',kcal:'240 kcal'}]),'Mercimek Çorbası | 180\nSalata\nPilav Sade Tereyağlı | 240');
 const menuW={...makeWidget('menu'),items:serializeStructuredItems('menu',menuRows)};
 assert.ok(widgetContent(menuW,s).includes('180 kcal'));

 // timeline: DD.MM.YYYY -> YYYY-MM-DD, impossible date treated as title, undated detail preserved
 const tlRows=parseStructuredItems('timeline','15.05.2026 | Matematik Sınavı | Salon A\n31.02.2026 | Hatalı Tarih | Not\nGenel Toplantı | Konferans Salonu');
 assert.deepEqual(tlRows,[
  {date:'2026-05-15',title:'Matematik Sınavı',detail:'Salon A'},
  {date:'',title:'31.02.2026',detail:'Hatalı Tarih · Not'},
  {date:'',title:'Genel Toplantı',detail:'Konferans Salonu'}
 ]);
 assert.equal(serializeStructuredItems('timeline',tlRows),'2026-05-15 | Matematik Sınavı | Salon A\n31.02.2026 | Hatalı Tarih · Not\nGenel Toplantı | Konferans Salonu');
 assert.ok(widgetContent({...makeWidget('exams'),items:serializeStructuredItems('timeline',tlRows)},s).includes('Matematik Sınavı'));

 // birthday: D.M, YYYY-MM-DD zero-padding and plain fallback
 const bdayRows=parseStructuredItems('birthday','5.12 | Zeynep Kaya | 10/B\n2026-01-03 | Ali Demir\nAyşe Yılmaz | 9/A');
 assert.deepEqual(bdayRows,[
  {date:'05.12',name:'Zeynep Kaya',note:'10/B'},
  {date:'03.01',name:'Ali Demir',note:''},
  {date:'',name:'Ayşe Yılmaz',note:'9/A'}
 ]);
 assert.equal(serializeStructuredItems('birthday',bdayRows),'05.12 | Zeynep Kaya | 10/B\n03.01 | Ali Demir\nAyşe Yılmaz | 9/A');

 // kv: preserves colons/pipes in value on parse, serializes cleanly
 const kvRows=parseStructuredItems('kv','Telefon | 0324 000 | Dahili 10\nSadece Not');
 assert.deepEqual(kvRows,[{key:'Telefon',value:'0324 000 | Dahili 10'},{key:'',value:'Sadece Not'}]);
 assert.equal(serializeStructuredItems('kv',[{key:'Saat | Mesai',value:'08:30'},{key:'',value:'Açık'}]),'Saat Mesai | 08:30\nAçık');
 assert.ok(widgetContent({...makeWidget('contact'),items:serializeStructuredItems('kv',kvRows)},s).includes('0324 000'));

 // bars: defaults empty value to 0 when max is specified
 const barRows=parseStructuredItems('bars','10/A | 85 | 100\n9/B | 42');
 assert.deepEqual(barRows,[{label:'10/A',value:'85',max:'100'},{label:'9/B',value:'42',max:''}]);
 assert.equal(serializeStructuredItems('bars',[...barRows,{label:'11/C',value:'',max:'100'}]),'10/A | 85 | 100\n9/B | 42\n11/C | 0 | 100');
 assert.ok(widgetContent({...makeWidget('scoreboard'),items:serializeStructuredItems('bars',barRows)},s).includes('width:85%'));

 // list: none / todo / done markers & emptyStructuredRow check inheritance
 const listRows=parseStructuredItems('list','[x] Hazır | Detay\n[✓] Onaylı\n[ ] Bekleyen\nDüz Madde | Açıklama');
 assert.deepEqual(listRows,[
  {check:'done',text:'Hazır',detail:'Detay'},
  {check:'done',text:'Onaylı',detail:''},
  {check:'todo',text:'Bekleyen',detail:''},
  {check:'none',text:'Düz Madde',detail:'Açıklama'}
 ]);
 assert.equal(serializeStructuredItems('list',listRows),'[x] Hazır | Detay\n[x] Onaylı\n[ ] Bekleyen\nDüz Madde | Açıklama');
 assert.equal(emptyStructuredRow('list',listRows).check,'todo');
 assert.equal(emptyStructuredRow('list',[{check:'none',text:'Tek',detail:''}]).check,'none');
 const renderedList=widgetContent({...makeWidget('list'),items:serializeStructuredItems('list',listRows)},s);
 assert.ok(renderedList.includes('list-check done'));
 assert.ok(renderedList.includes('list-detail'));
});

test('real school duty matrix and classroom grid parse cleanly and render on TV widgets',()=>{
 const dutyCsv=[
  'KADRİ ŞAMAN MTSO MTAL NÖBET LİSTESİ,,,,,,,,,,,',
  'TARİH,GÜN , BAHÇE(DOĞU),ÖN BAHÇE,BAHÇE(BATI),,BODRUM KAT,ZEMİN KAT (DOĞU),ZEMİN KAT (BATI),1.KAT,2.KAT,NÖBETÇİ İDARECİ',
  '2026-11-30,PAZARTESİ,E.NURCAN ,S.KALKAN , C.B.KESKİN ,E.TURAN ,Y.DUYAROĞLU, F.ÜNSAL ,D.KURT M.BOLACALI,Y. CENGİZ , U.DELİKURT ,T.ALAKOÇ',
  '2027-01-01,CUMA,1 OCAK YILBAŞI TATİLİ,,,,,,,,,'
 ].join('\n');
 const dRes=validateRows(parseCSV(dutyCsv),'duty');
 assert.equal(dRes.format,'duty_matrix');
 assert.equal(dRes.errors.length,0);
 assert.equal(dRes.rows.length,12);
 assert.ok(dRes.rows.some(r=>r.ad==='E.TURAN'&&r.yer==='BAHÇE(BATI)'));
 assert.ok(dRes.rows.some(r=>r.ad==='D.KURT'&&r.yer==='ZEMİN KAT (BATI)'));
 assert.ok(dRes.rows.some(r=>r.ad==='M.BOLACALI'&&r.yer==='ZEMİN KAT (BATI)'));
 assert.ok(dRes.rows.some(r=>r.tarih==='2027-01-01'&&r.yer==='Resmi Tatil'));

 const gridCsv=[
  'ALAN,SINIF,PAZARTESİ,,,,,,,,,,SALI,,,,,,,,,,',
  ',,1,2,3,4,5,6,7,8,9,10,1,2,3,4,5,6,7,8,9,10',
  'BİLİŞİM,11-B,D17,,Atölye,,,,,,,,D-17,,,,,,,,,,',
  ',12-B,İŞLETMELERDE MESLEKİ EĞİTİM,,,,,,,,,,,,,,,,,,,,',
  'BİYOMEDİKAL,AT9-A,Atölye-D17,,,,,D17,,,,,D-4,,,,,,,,,,',
  'ELEKTRİK,12-E,D-1,,,,,,,,,,İŞLETMELERDE MESLEKİ EĞİTİM,,,,,,,,,,',
  ',,"D17 : 3,4,5",,,,,,,,,,,,,,,,,,,,'
 ].join('\n');
 const cRes=validateRows(parseCSV(gridCsv),'classrooms');
 assert.equal(cRes.format,'classroom_grid');
 assert.equal(cRes.errors.length,0);
 assert.equal(cRes.rows.length,80);

 const s=initialState();
 const today=dateKey();
 s.duty=[
  {id:'d1',gun:'',tarih:today,ad:'C.B.KESKİN',yer:'BAHÇE(BATI)'},
  {id:'d2',gun:'',tarih:today,ad:'T.ALAKOÇ',yer:'NÖBETÇİ İDARECİ'}
 ];
 const dutyHtml=widgetContent(makeWidget('duty'),s,{width:400,height:400});
 assert.ok(dutyHtml.includes('>CK<'));
 assert.ok(dutyHtml.includes('duty-manager'));

 s.classrooms=cRes.rows.filter(r=>r.gun==='Pazartesi').map(r=>({...r,gun:'',tarih:today}));
 const schedHtml=widgetContent({...makeWidget('classrooms'),period:3},s,{width:700,height:600});
 assert.ok(schedHtml.includes('room-long'));
 assert.ok(schedHtml.includes('İŞLETMELERDE MESLEKİ EĞİTİM'));

 const freeHtml=widgetContent({...makeWidget('free_rooms'),period:3},s,{width:500,height:400});
 assert.ok(freeHtml.includes('D-17'));
 assert.ok(!freeHtml.includes('Atölye'));
 assert.ok(!freeHtml.includes('İŞLETMELERDE'));
});

test('admin preview and live display share classroom pagination without 5-row cap and wrap 10-char rooms',()=>{
 const s=initialState(),today=dateKey();
 s.classrooms=Array.from({length:22},(_,i)=>({
  id:`r${i}`,gun:'',tarih:today,sinif:`10-${i+1}`,ders:1,
  derslik:i===0?'Atölye-D17':i===1?'Atölye':'D-10',
  ogretmen:'BİLİŞİM'
 }));
 const w={...makeWidget('classrooms'),period:1,limit:11};
 const metrics={width:700,height:720};
 const previewPage1=widgetContent(w,s,metrics);
 const displayPage1=widgetContent(w,s,metrics,rotationFrame(0,2));
 const displayPage2=widgetContent(w,s,metrics,rotationFrame(10000,2));
 assert.ok(previewPage1.includes('1 / 2'));
 assert.ok(displayPage1.includes('1 / 2'));
 assert.ok(displayPage2.includes('2 / 2'));
 assert.equal((previewPage1.match(/data-classroom=/g)||[]).length,11);
 assert.equal((displayPage1.match(/data-classroom=/g)||[]).length,11);
 assert.equal((displayPage2.match(/data-classroom=/g)||[]).length,11);
 assert.ok(displayPage1.includes('class="room-number room-long" title="Atölye-D17">Atölye-D17</span>'));
 assert.ok(displayPage1.includes('class="room-number">Atölye</span>'));
 assert.ok(displayPage1.includes('class="room-number">D-10</span>'));
});
