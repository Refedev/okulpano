import {DAYS,uid} from './defaults.js';
const normalize=s=>String(s??'').trim().toLocaleLowerCase('tr').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
const normalizeWords=s=>String(s??'').trim().toLocaleLowerCase('tr').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const SHARED_ROOM_RE=/(?:^|\b)(?:atolye|atol|atl|isletme|staj|sporsalon|kutuphane|konferans|bahce|bos|tatil)/;
const SPLIT_DUTY_INITIAL=/(?<=[A-Za-zÇĞİÖŞÜçğıöşü]{2})\s+(?=[A-ZÇĞİÖŞÜ]\.\s*[A-ZÇĞİÖŞÜ])/;
const HOLIDAY_KEYWORDS=['tatil','bayram','yilbasi','idari izin'];
export const isSharedRoom=v=>SHARED_ROOM_RE.test(normalizeWords(v));
const cellStr=(row,idx)=>(idx<0||idx>=row.length||row[idx]==null)?'':String(row[idx]).trim();
function splitDutyNames(cell){
 const names=[];
 for(const chunk of String(cell||'').split(/[\n;/]+/)){
  const cleaned=chunk.replace(/\s+/g,' ').trim();
  if(!cleaned)continue;
  for(const part of cleaned.split(SPLIT_DUTY_INITIAL)){
   const item=part.replace(/^[ ,;]+|[ ,;]+$/g,'');
   if(item)names.push(item);
  }
 }
 return names;
}
function isDutyMatrixHeader(row){
 const normed=Array.from({length:row.length},(_,i)=>normalize(row[i]));
 const tCol=normed.findIndex(h=>aliases.tarih.includes(h));
 const gCol=normed.findIndex(h=>aliases.gun.includes(h));
 if(tCol<0&&gCol<0)return null;
 if(normed.some(h=>aliases.ad.includes(h))&&normed.some(h=>aliases.yer.includes(h)))return null;
 const startCol=Math.max(tCol,gCol)+1;
 let count=0;
 for(let i=startCol;i<row.length;i++)if(cellStr(row,i))count++;
 if(count<2)return null;
 return {tCol,gCol,startCol};
}
function expandDutyMatrix(matrix){
 let hdrIdx=-1,hdrInfo=null;
 for(let i=0;i<Math.min(12,matrix.length);i++){
  const info=isDutyMatrixHeader(matrix[i]||[]);
  if(info){hdrIdx=i;hdrInfo=info;break;}
 }
 if(!hdrInfo)return null;
 const buildLocations=(hdrRow,startCol,spanCols)=>{
  const locs=new Map();
  let prev='';
  for(let c=startCol;c<spanCols;c++){
   const label=cellStr(hdrRow,c).replace(/\s+/g,' ').trim();
   if(label)prev=label;
   if(prev)locs.set(c,prev);
  }
  return locs;
 };
 let {tCol,gCol,startCol}=hdrInfo;
 const maxCols=Math.max(...matrix.slice(hdrIdx).map(r=>r.length));
 let locations=buildLocations(matrix[hdrIdx],startCol,Math.max(matrix[hdrIdx].length,maxCols));
 const expanded=[],seen=new Set();
 for(const row of matrix.slice(hdrIdx+1)){
  const newHdr=isDutyMatrixHeader(row);
  if(newHdr){tCol=newHdr.tCol;gCol=newHdr.gCol;startCol=newHdr.startCol;locations=buildLocations(row,startCol,Math.max(row.length,maxCols));continue;}
  const rawTarih=cellStr(row,tCol),rawGun=cellStr(row,gCol);
  if(!rawTarih&&!rawGun)continue;
  const filled=[];
  for(const [col,locName] of locations.entries()){
   const val=cellStr(row,col).replace(/\s+/g,' ').trim();
   if(val)filled.push([locName,val]);
  }
  if(!filled.length)continue;
  const firstVal=filled[0][1],words=normalizeWords(firstVal);
  if(filled.length===1&&HOLIDAY_KEYWORDS.some(k=>words.includes(k))&&!/^[A-ZÇĞİÖŞÜ]\./.test(firstVal)){
   const key=`${rawTarih||rawGun}|${firstVal}|Resmi Tatil`;
   if(!seen.has(key)){seen.add(key);expanded.push([rawGun,rawTarih,firstVal,'Resmi Tatil']);}
   continue;
  }
  for(const [locName,val] of filled){
   for(const name of splitDutyNames(val)){
    const key=`${rawTarih||rawGun}|${name}|${locName}`;
    if(!seen.has(key)){seen.add(key);expanded.push([rawGun,rawTarih,name,locName]);}
   }
  }
 }
 return expanded.length?[['gun','tarih','ad','yer'],...expanded]:null;
}
function cleanGridRoom(text,hasDPrefix){
 let s=String(text||'').replace(/\s+/g,' ').trim().replace(/\bD\s*-\s*(\d+)/gi,'D-$1');
 if(hasDPrefix){
  const m=s.match(/^D\s*-?\s*(\d+)$/i);
  if(m)return `D-${m[1]}`;
  if(/^\d+$/.test(s))return `D-${s}`;
 }
 return s;
}
function expandClassroomGrid(matrix){
 const dayLookup=new Map(DAYS.map(d=>[normalize(d),d]));
 const limit=Math.min(matrix.length-1,10);
 let found=null;
 for(let idx=0;idx<limit;idx++){
  const dayRow=matrix[idx]||[],periodRow=matrix[idx+1]||[];
  const dayCols=[];
  for(let i=0;i<dayRow.length;i++)if(dayLookup.has(normalize(cellStr(dayRow,i))))dayCols.push(i);
  if(dayCols.length<2)continue;
  const firstDayCol=dayCols[0];
  let curDay='';const periodCols=[];
  const width=Math.max(dayRow.length,periodRow.length);
  for(let col=firstDayCol;col<width;col++){
   const dRaw=normalize(cellStr(dayRow,col));
   if(dayLookup.has(dRaw))curDay=dayLookup.get(dRaw);
   const pRaw=cellStr(periodRow,col);
   if(curDay&&/^\d{1,2}(\.0+)?$/.test(pRaw)){
    const pNum=Number(pRaw);
    if(pNum>=1&&pNum<=12)periodCols.push([col,curDay,pNum]);
   }
  }
  if(periodCols.length>=4){found={idx,dayRow,periodRow,firstDayCol,periodCols};break;}
 }
 if(!found)return null;
 const {idx,dayRow,periodRow,firstDayCol,periodCols}=found;
 let sinifCol=-1,alanCol=-1;
 for(const hdr of [dayRow,periodRow]){
  for(let col=0;col<firstDayCol;col++){
   const h=normalize(cellStr(hdr,col));
   if(sinifCol<0&&aliases.sinif.includes(h))sinifCol=col;
   else if(alanCol<0&&['alan','bolum','dal','department','ogretmen','teacher'].includes(h))alanCol=col;
  }
 }
 if(sinifCol<0)sinifCol=firstDayCol-1;
 if(sinifCol<0)return null;
 if(alanCol<0&&sinifCol>=1)alanCol=0;
 const dataRows=matrix.slice(idx+2);
 let dPrefixed=0;
 for(const row of dataRows){
  if(!cellStr(row,sinifCol))continue;
  for(const [col] of periodCols)if(/^D\s*-?\s*\d+$/i.test(cellStr(row,col)))dPrefixed++;
 }
 const hasDPrefix=dPrefixed>=3;
 const expanded=[];let curAlan='';
 for(const row of dataRows){
  if(alanCol>=0){const a=cellStr(row,alanCol).replace(/\s+/g,' ').trim();if(a)curAlan=a;}
  const sinif=cellStr(row,sinifCol).replace(/\s+/g,' ').trim();
  if(!sinif)continue;
  let curVal='';
  for(const [col,day,pNum] of periodCols){
   const rawCell=cellStr(row,col);
   if(rawCell)curVal=cleanGridRoom(rawCell,hasDPrefix);
   if(curVal)expanded.push([day,'',sinif,String(pNum),curVal,curAlan]);
  }
 }
 return expanded.length?[['gun','tarih','sinif','ders','derslik','ogretmen'],...expanded]:null;
}
const aliases={gun:['gun','day'],tarih:['tarih','date'],sinif:['sinif','class','sube'],ders:['ders','dersno','derssaati','period'],derslik:['derslik','derslikno','oda','room','sinifno'],ogretmen:['ogretmen','ogretmenadi','teacher'],ad:['ad','adsoyad','ogretmen','ogretmenadi','isim','name'],yer:['yer','gorevyeri','nobetyeri','konum','location']};
export function parseCSV(text){
 const sampleLines=text.replace(/^\ufeff/,'').split(/\r?\n/).filter(l=>l.trim()).slice(0,5);
 const probeLine=sampleLines.sort((a,b)=>Math.max(b.split(';').length,b.split(',').length,b.split('\t').length)-Math.max(a.split(';').length,a.split(',').length,a.split('\t').length))[0]||'';
 const delimiter=[';',',','\t'].sort((a,b)=>probeLine.split(b).length-probeLine.split(a).length)[0];
 const rows=[];let row=[],cell='',quoted=false;
 text=text.replace(/^\ufeff/,'');
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
  else if(!quoted&&(c===delimiter||c==='\n'||c==='\r')){row.push(cell);cell='';if(c!==delimiter){if(c==='\r'&&text[i+1]==='\n')i++;if(row.some(s=>s.trim()))rows.push(row);row=[];}}
  else cell+=c;
 }
 if(quoted)throw new Error('CSV dosyasında kapatılmamış tırnak var.');
 row.push(cell);if(row.some(s=>s.trim()))rows.push(row);return rows;
}
async function parseXLSX(buffer){
 const v=new DataView(buffer),files=new Map();let end=-1;
 for(let i=v.byteLength-22;i>=Math.max(0,v.byteLength-65557);i--)if(v.getUint32(i,true)===0x06054b50){end=i;break;}
 if(end<0)throw new Error('Geçerli bir Excel dosyası değil.');
 let off=v.getUint32(end+16,true),total=0;
 const dec=new TextDecoder();
 for(let n=0;n<v.getUint16(end+10,true);n++){
  if(v.getUint32(off,true)!==0x02014b50)throw new Error('Excel arşivi bozuk.');
  const method=v.getUint16(off+10,true),compressed=v.getUint32(off+20,true),size=v.getUint32(off+24,true),nl=v.getUint16(off+28,true),el=v.getUint16(off+30,true),cl=v.getUint16(off+32,true),local=v.getUint32(off+42,true);
  total+=size;if(total>40*1024*1024)throw new Error('Açılmış Excel boyutu 40 MB sınırını aşıyor.');
  const name=dec.decode(new Uint8Array(buffer,off+46,nl));
  files.set(name,{method,compressed,local});off+=46+nl+el+cl;
 }
 async function read(name){
  const f=files.get(name);if(!f)return null;
  const start=f.local+30+v.getUint16(f.local+26,true)+v.getUint16(f.local+28,true);
  let bytes=new Uint8Array(buffer,start,f.compressed);
  if(f.method===8){if(!globalThis.DecompressionStream)throw new Error('Excel için güncel Chromium kullanın veya CSV yükleyin.');bytes=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());}
  else if(f.method!==0)throw new Error('Desteklenmeyen Excel sıkıştırması.');
  const xml=new DOMParser().parseFromString(dec.decode(bytes),'text/xml');if(xml.querySelector('parsererror'))throw new Error('Excel XML verisi okunamadı.');return xml;
 }
 const strings=(await read('xl/sharedStrings.xml'))?.getElementsByTagNameNS('*','si');
 const shared=strings?Array.from(strings).map(si=>Array.from(si.getElementsByTagNameNS('*','t')).map(t=>t.textContent).join('')):[];
 const book=await read('xl/workbook.xml'),rels=await read('xl/_rels/workbook.xml.rels');
 if(['1','true'].includes(book?.getElementsByTagNameNS('*','workbookPr')[0]?.getAttribute('date1904')))throw new Error('Excel 1904 tarih sistemi desteklenmiyor. 1900 sistemi veya CSV kullanın.');
 const id=book?.getElementsByTagNameNS('*','sheet')[0]?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');
 const target=Array.from(rels?.getElementsByTagNameNS('*','Relationship')||[]).find(r=>r.getAttribute('Id')===id)?.getAttribute('Target')||'worksheets/sheet1.xml';
 const path=target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'');
 const sheet=await read(path);if(!sheet)throw new Error('İlk çalışma sayfası bulunamadı.');
 return Array.from(sheet.getElementsByTagNameNS('*','row')).map(r=>{
  const row=[];let nextCol=1;for(const c of r.getElementsByTagNameNS('*','c')){
   const letters=(c.getAttribute('r')||'').toUpperCase().replace(/[^A-Z]/g,'');
   let col=0;
   if(letters){for(const ch of letters)col=col*26+ch.charCodeAt(0)-64;}
   else col=nextCol;
   nextCol=col+1;
   if(col>128||col<1)throw new Error('En fazla 128 sütun desteklenir.');
   const t=c.getAttribute('t'),value=c.getElementsByTagNameNS('*','v')[0]?.textContent||'';
   if(t==='e')throw new Error('Excel hücresinde formül hatası var: '+value);
   row[Math.max(0,col-1)]=t==='s'?shared[Number(value)]||'':t==='inlineStr'?Array.from(c.getElementsByTagNameNS('*','t')).map(t=>t.textContent).join(''):t==='d'?value.split('T')[0]:value;
  }return row;
 });
}
export function validateRows(matrix,kind){
 if(matrix.length<2)throw new Error('Başlık ve en az bir veri satırı gerekli.');
 const keys=kind==='classrooms'?['gun','tarih','sinif','ders','derslik','ogretmen']:['gun','tarih','ad','yer'];
 const required=kind==='classrooms'?['sinif','ders','derslik']:['ad','yer'];
 const row0Norm=Array.from({length:(matrix[0]||[]).length},(_,i)=>normalize(matrix[0][i]));
 const isFlat=required.every(k=>row0Norm.some(h=>aliases[k].includes(h)))&&(row0Norm.some(h=>aliases.gun.includes(h))||row0Norm.some(h=>aliases.tarih.includes(h)));
 let detectedFormat='table';
 if(!isFlat){
  const expanded=kind==='duty'?expandDutyMatrix(matrix):expandClassroomGrid(matrix);
  if(expanded){matrix=expanded;detectedFormat=kind==='duty'?'duty_matrix':'classroom_grid';}
 }
 if(matrix.length>10001)throw new Error('Bir dosyada en fazla 10.000 satır yükleyebilirsiniz.');
 const headers=Array.from({length:matrix[0].length},(_,i)=>normalize(matrix[0][i]));
 const indexes=Object.fromEntries(keys.map(k=>[k,headers.findIndex(h=>aliases[k].includes(h))]));
 const missing=required.filter(k=>indexes[k]<0);if(missing.length)throw new Error('Eksik sütun: '+missing.join(', '));
 if(indexes.gun<0&&indexes.tarih<0)throw new Error('gun veya tarih sütunu gerekli.');
 const errors=[],rows=[],seen=new Set(),rooms=new Set(),sourceLines=new Map();
 matrix.slice(1).forEach((cells,i)=>{
  if(!cells.some(c=>String(c||'').trim()))return;
  const r=Object.fromEntries(keys.map(k=>[k,String(cells[indexes[k]]??'').trim()]));
  const fail=message=>errors.push({row:i+2,message});
  if(required.some(k=>!r[k])){fail('Zorunlu alanlar boş bırakılamaz.');return;}
  if(Object.values(r).some(v=>v.length>200)){fail('Bir alan en fazla 200 karakter olabilir.');return;}
  if(r.tarih){
   if(/^\d{5}(\.0+)?$/.test(r.tarih)){const d=new Date(Date.UTC(1899,11,30)+Number(r.tarih)*86400000);r.tarih=d.toISOString().slice(0,10);}
   const tr=r.tarih.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);if(tr)r.tarih=`${tr[3]}-${tr[2].padStart(2,'0')}-${tr[1].padStart(2,'0')}`;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(r.tarih)||!Number.isFinite(new Date(r.tarih).getTime())||new Date(r.tarih).toISOString().slice(0,10)!==r.tarih){fail('Tarih YYYY-AA-GG veya GG.AA.YYYY olmalı.');return;}
   r.gun='';
  }else{const d=DAYS.find(d=>normalize(d)===normalize(r.gun));if(!d){fail('Geçerli bir gün adı gerekli.');return;}r.gun=d;}
  if(kind==='classrooms'){r.ders=Number(r.ders);if(!Number.isInteger(r.ders)||r.ders<1||r.ders>12){fail('Ders 1–12 arasında tam sayı olmalı.');return;}}
  const k=kind==='classrooms'?`${r.tarih||r.gun}|${r.sinif}|${r.ders}`:`${r.tarih||r.gun}|${r.ad}|${r.yer}`;
  if(seen.has(k)){fail('Aynı kayıt dosyada birden fazla kez bulunuyor.');return;}seen.add(k);
  if(kind==='classrooms'&&!isSharedRoom(r.derslik)){const room=`${r.tarih||r.gun}|${r.ders}|${r.derslik}`;if(rooms.has(room)){fail('Aynı derslik aynı saatte iki sınıfa atanmış.');return;}rooms.add(room);}
  const record={...r,id:uid()};rows.push(record);sourceLines.set(record.id,i+2);
 });
 if(kind==='classrooms')for(const date of new Set(rows.filter(r=>r.tarih).map(r=>r.tarih))){
  const day=DAYS[(new Date(date+'T12:00:00Z').getUTCDay()+6)%7],dated=rows.filter(r=>r.tarih===date),overrides=new Set(dated.map(r=>r.sinif+'|'+r.ders));
  const effective=[...rows.filter(r=>!r.tarih&&r.gun===day&&!overrides.has(r.sinif+'|'+r.ders)),...dated],occupied=new Set();
  for(const r of effective){if(isSharedRoom(r.derslik))continue;const key=r.ders+'|'+r.derslik;if(occupied.has(key))errors.push({row:sourceLines.get(r.id),message:date+': aynı derslik haftalık planla çakışıyor.'});occupied.add(key);}
 }
 return {rows,errors,total:matrix.length-1,format:detectedFormat};
}
export async function readTable(file,kind){
 if(file.size>8*1024*1024)throw new Error('Tablo dosyası en fazla 8 MB olabilir.');
 const buffer=await file.arrayBuffer();
 let matrix;
 if(file.name.toLowerCase().endsWith('.xlsx')){matrix=await parseXLSX(buffer);}
 else{
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}
  catch{try{text=new TextDecoder('windows-1254',{fatal:true}).decode(buffer);}catch{throw new Error('CSV dosyası metin olarak okunamadı. UTF-8 veya Windows-1254 biçiminde kaydedin.');}}
  matrix=parseCSV(text);
 }
 return validateRows(matrix,kind);
}
