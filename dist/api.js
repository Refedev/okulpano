import {initialState,clone,uid} from './defaults.js';
import {readTable} from './import.js';
const KEY='okulpano-demo-v1';
export class API {
 demo=false;csrf='';rev=0;
 async readJson(res,fallback='İşlem tamamlanamadı.'){
  try{return await res.json();}
  catch{return {error:fallback};}
 }
 async init(){
  const res=await fetch('/api/status',{cache:'no-store',credentials:'same-origin'});
  if(res.status===404||!res.headers.get('content-type')?.includes('application/json')){this.demo=true;return {authenticated:true,configured:true,demo:true};}
  if(!res.ok)throw new Error('Sunucuya ulaşılamadı.');
  const s=await res.json();this.csrf=s.csrf||'';return s;
 }
 readDemo(){try{return JSON.parse(localStorage.getItem(KEY))||{};}catch{return {};}}
 async request(path,body,method='POST'){
  const headers={'X-CSRF-Token':this.csrf};
  if(body!==undefined)headers['Content-Type']='application/json';
  const res=await fetch('/api/'+path,{method,credentials:'same-origin',headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
  const data=await this.readJson(res);if(!res.ok){const e=new Error(data.error||'İşlem tamamlanamadı.');e.status=res.status;throw e;}if(data.csrf)this.csrf=data.csrf;return data;
 }
 async load(){
  if(this.demo){const d=this.readDemo();this.rev=d.revision||0;return clone(d.draft||initialState());}
  const r=await this.request('admin/state',undefined,'GET');this.rev=r.revision;return r.state;
 }
 async save(state){
  if(this.demo){const d=this.readDemo(),revision=(d.revision||0)+1;localStorage.setItem(KEY,JSON.stringify({...d,draft:state,revision}));this.rev=revision;return;}
  const r=await this.request('draft',{state,revision:this.rev});this.rev=r.revision;
 }
 async publish(){
  if(this.demo){const d=this.readDemo();d.published=clone(d.draft||initialState());d.published.publishedAt=new Date().toISOString();d.publishedRevision=d.revision||0;localStorage.setItem(KEY,JSON.stringify(d));return d.published.publishedAt;}
  return (await this.request('publish',{revision:this.rev})).publishedAt;
 }
 async board(){
  if(this.demo){const d=this.readDemo();return {state:clone(d.published||initialState()),revision:d.publishedRevision??0,configured:true};}
  return this.request('board',undefined,'GET');
 }
 async import(file,kind){
  if(this.demo)return readTable(file,kind);
  const res=await fetch('/api/import?kind='+encodeURIComponent(kind),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream','X-CSRF-Token':this.csrf,'X-File-Name':encodeURIComponent(file.name)},body:file});
  const data=await this.readJson(res,'Dosya okunamadı.');if(!res.ok)throw new Error(data.error||'Dosya okunamadı.');return data;
 }
 async setupImport(file,kind){
  if(this.demo)return readTable(file,kind);
  const res=await fetch('/api/setup/import?kind='+encodeURIComponent(kind),{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name)},body:file});
  const data=await this.readJson(res,'Dosya okunamadı.');if(!res.ok)throw new Error(data.error||'Dosya okunamadı.');return data;
 }
 async upload(file){
  if(this.demo){if(file.size>3*1024*1024)throw new Error('Demo için en fazla 3 MB dosya seçin. Pi sürümünde sınır 25 MB.');const url=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});return {id:uid(),name:file.name,type:file.type,url};}
  const res=await fetch('/api/media',{method:'POST',credentials:'same-origin',headers:{'Content-Type':file.type||'application/octet-stream','X-CSRF-Token':this.csrf,'X-File-Name':encodeURIComponent(file.name)},body:file});const d=await this.readJson(res,'Yükleme başarısız.');if(!res.ok)throw new Error(d.error||'Yükleme başarısız.');return d;
 }
 async updateStatus(){
  if(this.demo)return {demo:true,state:'idle',version:'1.0.0',repo:'Refedev/okulpano',branch:'main',updateAvailable:false,writable:false,mode:'zip',commits:[]};
  return this.request('update/status',undefined,'GET');
 }
 async updateCheck(){
  if(this.demo)throw new Error('Demo modunda güncelleme denetimi kapalıdır.');
  return this.request('update/check',{});
 }
 async updateConfig(repo,branch){
  if(this.demo)throw new Error('Demo modunda güncelleme kaynağı değiştirilemez.');
  return this.request('update/config',{repo,branch});
 }
 async updateApply(target='',force=false){
  if(this.demo)throw new Error('Demo modunda güncelleme yüklenemez.');
  return this.request('update/apply',{confirm:true,target,force:Boolean(force)});
 }
}
