import {DAYS,uid} from './defaults.js';
const normalize=s=>String(s??'').trim().toLocaleLowerCase('tr').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
const aliases={gun:['gun','day'],tarih:['tarih','date'],sinif:['sinif','class','sube'],ders:['ders','dersno','derssaati','period'],derslik:['derslik','derslikno','oda','room','sinifno'],ogretmen:['ogretmen','ogretmenadi','teacher'],ad:['ad','adsoyad','ogretmen','ogretmenadi','isim','name'],yer:['yer','gorevyeri','nobetyeri','konum','location']};
export function parseCSV(text){
 const line=text.replace(/^\ufeff/,'').split(/\r?\n/)[0];
 const delimiter=[';',',','\t'].sort((a,b)=>line.split(b).length-line.split(a).length)[0];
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
   if(col>64||col<1)throw new Error('En fazla 64 sütun desteklenir.');
   const t=c.getAttribute('t'),value=c.getElementsByTagNameNS('*','v')[0]?.textContent||'';
   if(t==='e')throw new Error('Excel hücresinde formül hatası var: '+value);
   row[Math.max(0,col-1)]=t==='s'?shared[Number(value)]||'':t==='inlineStr'?Array.from(c.getElementsByTagNameNS('*','t')).map(t=>t.textContent).join(''):t==='d'?value.split('T')[0]:value;
  }return row;
 });
}
export function validateRows(matrix,kind){
 if(matrix.length<2)throw new Error('Başlık ve en az bir veri satırı gerekli.');
 if(matrix.length>10001)throw new Error('Bir dosyada en fazla 10.000 satır yükleyebilirsiniz.');
 const headers=matrix[0].map(normalize),keys=kind==='classrooms'?['gun','tarih','sinif','ders','derslik','ogretmen']:['gun','tarih','ad','yer'];
 const indexes=Object.fromEntries(keys.map(k=>[k,headers.findIndex(h=>aliases[k].includes(h))]));
 const required=kind==='classrooms'?['sinif','ders','derslik']:['ad','yer'];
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
  if(kind==='classrooms'){const room=`${r.tarih||r.gun}|${r.ders}|${r.derslik}`;if(rooms.has(room)){fail('Aynı derslik aynı saatte iki sınıfa atanmış.');return;}rooms.add(room);}
  const record={...r,id:uid()};rows.push(record);sourceLines.set(record.id,i+2);
 });
 if(kind==='classrooms')for(const date of new Set(rows.filter(r=>r.tarih).map(r=>r.tarih))){
  const day=DAYS[(new Date(date+'T12:00:00Z').getUTCDay()+6)%7],dated=rows.filter(r=>r.tarih===date),overrides=new Set(dated.map(r=>r.sinif+'|'+r.ders));
  const effective=[...rows.filter(r=>!r.tarih&&r.gun===day&&!overrides.has(r.sinif+'|'+r.ders)),...dated],occupied=new Set();
  for(const r of effective){const key=r.ders+'|'+r.derslik;if(occupied.has(key))errors.push({row:sourceLines.get(r.id),message:date+': aynı derslik haftalık planla çakışıyor.'});occupied.add(key);}
 }
 return {rows,errors,total:matrix.length-1};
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
