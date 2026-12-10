import {API} from './api.js';
import {initialState,makeWidget,widgetTypes,findWidgetType,LIST_RENDERERS,STRUCTURED_RENDERERS,parseStructuredItems,serializeStructuredItems,emptyStructuredRow,clone,DAYS,uid,dateKey,dayName,dateText,timeText,periodTimes,PERIOD_PRESETS,THEME_COLORS,themePalette,themeVars,harmonizeThemeWidgets,withPages,widgetsOnPage,boardPage,MAX_PAGES} from './defaults.js';
import {boardHTML,widgetContent,icon,esc,todayRows} from './widgets.js';
import {rotationFrame,ROTATION_COLORS,TURN_MS} from './rotation.js';
import {validateRows} from './import.js';
import {createWizardState,setupWizardHTML,waitingDisplayHTML,validateWizardStep,validateWizardAll,validatePeriods,nextPeriodSlot} from './setup.js';
const api=new API(),app=document.querySelector('#app'),modalRoot=document.querySelector('#modal-root');
let state,view='designer',selected=null,propertyTab='content',category='Tümü',query='',filterDay=DAYS[0],filterDate='',filterPeriod='',history=[],future=[],saveTimer,saveQueue=Promise.resolve(),dirty=false,saveError=false,modalData=null,displayState,displayRevision=-1,displayDay='',drag=null,lastPublished=null;
let pageId,cycleStart,cycleFrame,displayPage,progressTurn=-1,progressAnimation;
let wizard=null,displayUnconfigured=false,lastClockMinute='',serverStatus=null,showAuthPass=false;
let itemDraft=null;const rawItemWidgets=new Set();
let updateInfo=null,updateBannerDismissed=false,updateBusy=false,updateRetryTimer=null,displayBootId='',modalLocked=false;
const clearItemDraft=()=>{itemDraft=null;};
const getStructuredRows=(w,renderer)=>(itemDraft&&itemDraft.id===w.id&&itemDraft.renderer===renderer)?itemDraft.rows:parseStructuredItems(renderer,w.items);
const calcMenuKcalTotal=rows=>(rows||[]).reduce((sum,r)=>{const m=String(r?.kcal||'').match(/\d+/);return sum+(m?Number(m[0]):0);},0);
function refreshWidgetPreview(w){
 const article=document.querySelector(`.editable-host [data-widget="${CSS.escape(w.id)}"]`);
 if(!article)return;
 const body=article.querySelector('.widget-body');
 const metrics=body&&body.clientWidth>0&&body.clientHeight>0?{width:body.clientWidth,height:body.clientHeight}:undefined;
 const t=document.createElement('template');t.innerHTML=widgetContent(w,state,metrics);
 for(const cls of ['.widget-heading','.widget-body'])article.querySelector(cls)?.replaceWith(t.content.querySelector(cls));
 article.setAttribute('aria-label',w.title);
}
const activePage=()=>state.pages.find(p=>p.id===pageId)||state.pages[0];
const pageWidgets=()=>widgetsOnPage(state,activePage().id);
const previewState=()=>boardPage(state,activePage().id);
const displayMode=/^\/display\/?$/.test(location.pathname)||location.hash==='#display';
function applyThemeColor(accent='#247b64'){
 for(const [k,v] of Object.entries(themeVars(accent)))document.documentElement.style.setProperty(k,v);
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',themePalette(accent).deep);
}
function cleanupWizard(){if(wizard?.logoPreviewUrl){URL.revokeObjectURL(wizard.logoPreviewUrl);}wizard=null;}
function renderWizard(focus=false){
 if(!wizard)return;
 applyThemeColor(wizard.accent);
 app.innerHTML=setupWizardHTML(wizard);
 if(focus){app.querySelector('#wizard-form input:not([hidden]),#wizard-form textarea,#wizard-form select')?.focus();}
}
function downloadTemplate(kind){
 const rows=kind==='classrooms'?'gun;tarih;sinif;ders;derslik;ogretmen\nPazartesi;;9/A;1;7;Ayşe Yılmaz\n;2026-11-03;9/A;1;13;Ayşe Yılmaz\n':'gun;tarih;ad;yer\nPazartesi;;Ayşe Yılmaz;1. kat\n';
 download(kind==='classrooms'?'derslik-sablonu.csv':'nobet-sablonu.csv','\ufeff'+rows,'text/csv;charset=utf-8');
}
const nav=[['designer','monitor','Pano'],['classrooms','table','Derslikler'],['duty','users','Nöbetçiler'],['announcements','megaphone','Duyurular'],['media','image','Medya'],['settings','settings','Ayarlar']];
const labels=Object.fromEntries(nav.map(([id,_,label])=>[id,label]));
const button=(action,label,ico='',cls='',extra='')=>`<button type="button" class="btn ${cls}" data-action="${action}" aria-label="${esc(label)}" title="${esc(label)}" ${extra}>${ico?icon(ico,18):''}<span class="${cls.includes('btn-icon-only')?'sr-only':'btn-label'}">${esc(label)}</span></button>`;
const tool=(action,label,ico,extra='',cls='')=>`<button type="button" class="tool-btn ${cls}" data-action="${action}" aria-label="${esc(label)}" title="${esc(label)}" data-tooltip="${esc(label)}" ${extra}>${icon(ico,20)}</button>`;
function sizeControl(w,prop,label,ico,max){return `<div class="size-control"><label for="widget-${prop}">${icon(ico,16)} ${label}</label><div>${tool('resize-widget',(prop==='w'?'Genişliği':'Yüksekliği')+' azalt','minus',`data-prop-name="${prop}" data-delta="-1" ${w[prop]<=2||!canPlace({...w,[prop]:w[prop]-1},w.id)?'disabled':''}`)}<input id="widget-${prop}" name="${prop}" type="number" min="2" max="${max}" value="${w[prop]}" data-prop aria-label="${label}">${tool('resize-widget',(prop==='w'?'Genişliği':'Yüksekliği')+' artır','plus',`data-prop-name="${prop}" data-delta="1" ${w[prop]>=max||!canPlace({...w,[prop]:w[prop]+1},w.id)?'disabled':''}`)}</div></div>`;}

const field=(label,content,hint='')=>`<label class="field"><span>${label}</span>${content}${hint?`<small>${hint}</small>`:''}</label>`;
const input=(name,value,type='text',attrs='')=>`<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}>`;
const select=(name,value,options,attrs='')=>`<select name="${name}" ${attrs}>${options.map(v=>{const [val,title]=Array.isArray(v)?v:[v,v];return `<option value="${esc(val)}" ${String(value)===String(val)?'selected':''}>${esc(title)}</option>`;}).join('')}</select>`;
function toast(message,error=false){const el=document.querySelector('#toast');el.textContent=message;el.className=error?'show error':'show';clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.className='',4500);}
function snapshot(){history.push(clone(state));if(history.length>25)history.shift();future=[];}
function changed({render=true}={}){dirty=true;saveError=false;clearTimeout(saveTimer);saveTimer=setTimeout(()=>persist(),450);if(render)renderApp();else statusLabel();}
function statusLabel(){const el=document.querySelector('#save-label');if(el)el.innerHTML=saveError?'Kaydedilemedi':dirty?'Kaydediliyor…':`${icon('check',13)} Taslak kaydedildi`;}
async function persist(){
 clearTimeout(saveTimer);const copy=clone(state);dirty=false;
 saveQueue=saveQueue.catch(()=>{}).then(()=>api.save(copy)).then(()=>{saveError=false;statusLabel();}).catch(e=>{saveError=true;dirty=true;statusLabel();toast(e.status===409?'Başka bir yönetici değişiklik yaptı. Yedeğinizi alıp sayfayı yenileyin.':e.message,true);throw e;});
 try{await saveQueue;}catch{}
 return !saveError;
}
function modal(title,html,footer='',wide=false,locked=false){
 modalLocked=locked;
 modalRoot.innerHTML=`<div class="modal-shade"><section class="modal ${wide?'wide':''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><div><span class="eyebrow">OKULPANO ÇALIŞMA ALANI</span><h2>${esc(title)}</h2></div>${locked?'':`<button class="icon-btn" data-action="close-modal" aria-label="Kapat">${icon('close')}</button>`}</header><div class="modal-body">${html}</div>${footer?`<footer>${footer}</footer>`:''}</section></div>`;
 modalRoot.querySelector('input,select,textarea,button')?.focus();
}
function closeModal(force=false){if(modalLocked&&!force)return;modalLocked=false;modalRoot.innerHTML='';modalData=null;}
function updateBannerHTML(){
 if(!updateInfo?.updateAvailable||updateBannerDismissed||api.demo)return '';
 return `<div class="update-banner" role="status"><div class="update-banner-text">${icon('download',18)}<span><b>Yeni sürüm mevcut (${esc(updateInfo.remoteShort||'güncel')})</b> · ${esc(updateInfo.remoteMessage||'Güncelleme hazır')}</span></div><div class="update-banner-actions">${button('prompt-update','Güncelle','download','btn-primary btn-sm')}${view!=='settings'?button('navigate','Ayarlar','settings','btn-white btn-sm','data-view="settings"'):''}<button type="button" class="icon-btn" data-action="dismiss-update-banner" aria-label="Bildirimi gizle" title="Gizle">${icon('close',16)}</button></div></div>`;
}
function formatIstanbulStamp(iso){
 if(!iso)return 'Henüz denetlenmedi';
 const d=new Date(iso);
 return Number.isFinite(d.getTime())?d.toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'}):'Henüz denetlenmedi';
}
function updateCard(){
 const u=updateInfo||{state:'idle',version:'1.0.0',repo:'Refedev/okulpano',branch:'main',commits:[],writable:true,mode:'zip'};
 const st=u.demo?'demo':updateBusy?'checking':(u.state||'idle');
 const badgeMap={
  available:['Yeni güncelleme var','is-available'],
  up_to_date:['Güncel','is-ok'],
  checking:['Denetleniyor…','is-checking'],
  applying:['Güncelleniyor…','is-checking'],
  restarting:['Yeniden başlatılıyor…','is-checking'],
  offline:['İnternet yok','is-offline'],
  error:['Denetim hatası','is-error'],
  demo:['Demo modu','is-offline'],
  idle:['Hazır','is-ok']
 };
 const [badgeLabel,badgeCls]=badgeMap[st]||badgeMap.idle;
 const curCommit=u.currentShort?` · ${u.currentShort}`:'';
 const commits=Array.isArray(u.commits)?u.commits:[];
 const safeUrl=typeof u.remoteUrl==='string'&&u.remoteUrl.startsWith('https://github.com/')?u.remoteUrl:'';
 return `<section class="panel settings-card update-panel" aria-label="Yazılım güncellemesi"><div class="update-head"><div class="section-title"><div><h3>Yazılım güncellemesi</h3><p>GitHub deposundan yeni sürümleri denetler. Yükleme yalnızca sizin onayınızla başlar.</p></div><span class="update-badge ${badgeCls}">${esc(badgeLabel)}</span></div></div><div class="update-meta-grid"><div><span>Mevcut sürüm</span><b>v${esc(u.version||'1.0.0')}${esc(curCommit)}</b></div><div><span>GitHub kaynağı</span><b>${esc(u.repo||'Refedev/okulpano')} (${esc(u.branch||'main')})</b></div><div><span>Son denetim</span><b>${esc(formatIstanbulStamp(u.checkedAt))}</b></div><div><span>Güncelleme yöntemi</span><b>${u.mode==='git'?'Git (hızlı eşitleme)':'GitHub Arşivi (ZIP)'}</b></div></div>${u.writable===false&&!api.demo?`<div class="info-box">${icon('alert',19)}<p>Uygulama klasörüne yazma izni yok. Raspberry Pi’de güncelleme için bir kez <code>bash deploy/install.sh</code> komutunu çalıştırın.</p></div>`:''}${u.dirty&&!api.demo?`<div class="update-dirty-note">${icon('alert',17)}<span>Klasörde yerel dosya değişiklikleri var. Normal güncelleme engellenirse <b>Zorla güncelle</b> seçeneğini kullanabilirsiniz.</span></div>`:''}${u.updateAvailable?`<div class="update-release"><div class="update-release-head"><div><span class="update-version-arrow">${esc(u.currentShort||'mevcut')} ${icon('arrow',14)} <b>${esc(u.remoteShort||'yeni')}</b></span>${u.aheadBy?`<small>${u.aheadBy} yeni değişiklik</small>`:''}</div>${safeUrl?`<a class="btn btn-white btn-sm" href="${esc(safeUrl)}" target="_blank" rel="noopener">${icon('external',14)} GitHub’da incele</a>`:''}</div><p class="update-release-msg">${esc(u.remoteMessage||'Yeni sürüm hazır.')}</p>${u.remoteDate?`<small class="update-release-date">Tarih: ${esc(formatIstanbulStamp(u.remoteDate))}${u.remoteAuthor?' · '+esc(u.remoteAuthor):''}</small>`:''}${commits.length?`<ul class="update-commits">${commits.map(c=>`<li><code>${esc(c.sha)}</code><span>${esc(c.message)}</span></li>`).join('')}</ul>`:''}</div>`:''}${u.error?`<div class="update-error-note ${st==='offline'?'is-offline':''}">${icon(st==='offline'?'wifi':'alert',17)}<span>${esc(u.error)}</span></div>`:''}<div class="update-actions">${button('check-update',updateBusy||st==='checking'?'Denetleniyor…':'Güncellemeleri denetle','download','btn-white',updateBusy||st==='checking'||api.demo?'disabled':'')}${u.updateAvailable&&u.writable!==false&&!api.demo?button('prompt-update','Güncellemeyi yükle ve yeniden başlat','upload','btn-primary',updateBusy?'disabled':''):''}${u.writable!==false&&!api.demo?button('prompt-force-update','Zorla güncelle','undo','btn-danger-soft',updateBusy?'disabled':''):''}</div><details class="update-source"><summary>Güncelleme kaynağını düzenle (${esc(u.repo||'Refedev/okulpano')} · ${esc(u.branch||'main')})</summary><form id="update-config-form"><div class="update-config-row">${field('GitHub deposu',input('repo',u.repo||'Refedev/okulpano','text','required maxlength="120" placeholder="Refedev/okulpano"'))}${field('Dal (branch)',input('branch',u.branch||'main','text','required maxlength="120" placeholder="main"'))}</div><button type="submit" class="btn btn-white small">${icon('save',15)} Kaynağı kaydet</button></form></details></section>`;
}
function refreshUpdateUI(){
 const settingsBtn=document.querySelector('.nav-item[data-view="settings"]');
 if(settingsBtn){
  let dot=settingsBtn.querySelector('.nav-dot');
  if(updateInfo?.updateAvailable&&!api.demo){
   if(!dot){dot=document.createElement('span');dot.className='nav-dot';dot.title='Yeni güncelleme var';dot.setAttribute('aria-label','Yeni güncelleme var');settingsBtn.insertBefore(dot,settingsBtn.querySelector('.nav-count'));}
  }else if(dot){dot.remove();}
 }
 const bannerSlot=document.querySelector('#update-banner-slot');
 if(bannerSlot)bannerSlot.innerHTML=updateBannerHTML();
 const panelSlot=document.querySelector('#update-panel-slot');
 if(panelSlot){
  const activeEl=document.activeElement;
  if(!activeEl||!panelSlot.contains(activeEl)){
   const wasOpen=!!panelSlot.querySelector('.update-source')?.open;
   panelSlot.innerHTML=updateCard();
   if(wasOpen){const det=panelSlot.querySelector('.update-source');if(det)det.open=true;}
  }
 }
}
async function loadUpdateStatus(){
 clearTimeout(updateRetryTimer);
 try{
  updateInfo=await api.updateStatus();
  refreshUpdateUI();
  if(updateInfo?.state==='checking'){
   updateRetryTimer=setTimeout(()=>loadUpdateStatus(),3000);
  }
 }catch{}
}
function route(next){
 clearItemDraft();filterPeriod='';filterDate='';
 if(next==='library'){view='designer';query='';selected=null;renderApp();openLibrary();return;}
 view=next==='overview'?'designer':next;query='';selected=null;renderApp();
}
function renderApp(){
 if(!state)return;
 applyThemeColor(state.settings.accent);
 pageId=activePage().id;
 const descriptions={designer:'TV panonuzu düzenleyin. Sürükleyip bırakın veya sağdan içeriği değiştirin.',classrooms:'Günlük ve haftalık derslik programını yönetin.',duty:'Nöbetçi öğretmenleri ve görev yerlerini düzenleyin.',announcements:'Panoda otomatik değişecek okul duyurularını yönetin.',media:'Panoda kullanılacak fotoğraf ve videoları yükleyin.',settings:'Okul kimliği, tema rengi, zil saatleri ve yedekleme.'};
 const navCounts={classrooms:state.classrooms.length,duty:state.duty.length,announcements:state.announcements.length,media:state.media.length};
 const publishSummary=lastPublished?'Son yayın: '+new Date(lastPublished).toLocaleTimeString('tr-TR',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit'}):'Henüz yayınlanmadı';
 const publishTitle=lastPublished?'Son yayın: '+new Date(lastPublished).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'}):'Henüz TV’ye yayınlanmadı';
 app.innerHTML=`<div class="shell"><aside class="sidebar"><a class="brand" href="/" title="OkulPano" aria-label="OkulPano ana sayfa"><img src="/mark.svg" alt=""><span class="brand-text"><b>okulpano</b><small>Pano yönetimi</small></span></a><nav aria-label="Yönetim bölümleri">${nav.map(([id,ico,label])=>`<button type="button" class="nav-item ${view===id?'active':''}" data-action="navigate" data-view="${id}" aria-label="${label}" data-tooltip="${label}" ${view===id?'aria-current="page"':''}>${icon(ico,20)}<span class="nav-text">${label}</span>${id==='settings'&&updateInfo?.updateAvailable&&!api.demo?'<span class="nav-dot" title="Yeni güncelleme var" aria-label="Yeni güncelleme var"></span>':''}${navCounts[id]?`<span class="nav-count">${navCounts[id]}</span>`:''}</button>`).join('')}</nav><div class="sidebar-bottom"><div class="sidebar-publish" title="${esc(publishTitle)}"><span class="live-dot"></span><span>${esc(publishSummary)}</span></div><button type="button" class="sidebar-link" data-action="help" aria-label="Yardım" data-tooltip="Yardım">${icon('help',19)}<span class="nav-text">Yardım</span></button>${!api.demo?`<button type="button" class="sidebar-link" data-action="logout" aria-label="Çıkış yap" data-tooltip="Çıkış yap">${icon('logout',19)}<span class="nav-text">Çıkış yap</span></button>`:''}</div></aside><main class="main"><header class="topbar"><button class="school-context" data-action="navigate" data-view="settings" title="Okul bilgilerini düzenle">${icon('book',20)}<span><b>${esc(state.settings.school)}</b><small>${esc(state.settings.subtitle||'Okul bilgileri · düzenlemek için tıklayın')}</small></span></button><div class="topbar-right"><span id="save-label" class="save-state" aria-live="polite"></span><span class="local-badge"><i></i>${api.demo?'DEMO':'YEREL AĞ'}</span></div></header><div class="page-heading"><div><h1>${labels[view]||'Pano'}${view==='designer'?'<span class="tag-outline">Taslak</span>':''}</h1><p>${descriptions[view]||''}</p></div><div class="heading-actions">${button('preview','Önizleme','monitor','btn-white')}${button('publish','Yayınla','upload','btn-primary')}</div></div><div id="update-banner-slot">${updateBannerHTML()}</div>${api.demo?'<div class="demo-note">'+icon('circle',14)+' Demo: Değişiklikler yalnızca bu tarayıcıya kaydedilir.</div>':''}<div class="page-content">${view==='designer'?designer():view==='classrooms'||view==='duty'?dataTable():view==='announcements'?announcements():view==='media'?media():settings()}</div></main></div>`;
 bindBoard();fitBoards();statusLabel();
}

function pagesModal(){
 const active=activePage().id;
 const rows=state.pages.map((p,i)=>{
  const count=widgetsOnPage(state,p.id).length;
  return `<div class="page-modal-row ${p.id===active?'active':''}"><span class="page-modal-num">${i+1}</span><button type="button" class="page-modal-pick" data-action="select-page" data-page-id="${esc(p.id)}"><b>${esc(p.title)}</b><small>${count} widget${p.id===active?' · Seçili':''}</small></button><div class="page-modal-actions">${tool('move-page','Yukarı al','up',`data-page-id="${esc(p.id)}" data-direction="-1" ${i===0?'disabled':''}`)}${tool('move-page','Aşağı al','down',`data-page-id="${esc(p.id)}" data-direction="1" ${i===state.pages.length-1?'disabled':''}`)}${tool('rename-page','Adlandır','edit',`data-page-id="${esc(p.id)}"`)}${tool('delete-page','Sayfayı sil','trash',`data-page-id="${esc(p.id)}" ${state.pages.length===1?'disabled':''}`,'tool-danger')}</div></div>`;
 }).join('');
 modal('Pano sayfaları',`<p class="field-help">TV ekranında sayfalar sırayla otomatik döner. Düzenlemek istediğiniz sayfayı seçin.</p><div class="pages-modal-list">${rows}</div>`,button('close-modal','Kapat','','btn-white')+button('add-page','Yeni sayfa ekle','plus','btn-primary',state.pages.length>=MAX_PAGES?'disabled':''));
}
function designer(){
 const w=state.widgets.find(w=>w.id===selected);
 const current=activePage();
 const selectPage=select('board-page',current.id,state.pages.map((page,i)=>[page.id,`${i+1}. ${page.title}`]),'id="board-page" aria-label="Pano sayfası"');
 return `<div class="designer-layout"><div class="canvas-column"><div class="canvas-toolbar"><div class="toolbar-group toolbar-pages">${selectPage}${button('manage-pages','Sayfalar','layers','btn-white btn-sm')}</div><div class="toolbar-group toolbar-actions">${button('open-library','Widget ekle','plus','btn-soft btn-sm')}${button('templates','Hazır düzen','grid','btn-white btn-sm')}${button('toggle-theme',state.settings.theme==='light'?'Gece':'Aydınlık',state.settings.theme==='light'?'moon':'sun','btn-white btn-sm',`title="TV pano temasını değiştir (${state.settings.theme==='light'?'Gece temasına geç':'Aydınlık temaya geç'})"`)}</div><div class="toolbar-group toolbar-meta">${tool('undo','Geri al · Ctrl+Z','undo',history.length?'':'disabled')}${tool('redo','Yinele · Ctrl+Shift+Z','redo',future.length?'':'disabled')}<span class="canvas-device" title="Ekran oranı">${icon('monitor',15)}<span>${esc(state.settings.ratio)}</span></span></div></div><div class="canvas-workspace"><div class="canvas-frame"><div class="board-host editable-host" data-board-host>${boardHTML(previewState(),selected,true)}</div></div></div><div class="canvas-bottom-bar"><span>${icon('grip',15)} Sürükleyerek taşıyın · ${icon('expand',15)} Köşeden boyutlandırın</span><span>${pageWidgets().length} widget · ${esc(current.title)}</span></div></div><aside class="properties" aria-label="Widget düzenleyici">${w?widgetProperties(w):widgetLayers()}</aside></div>`;
}

function widgetLayers(){return `<div class="inspector-header"><div><span class="inspector-symbol">${icon('layers',20)}</span><h3>Widget’lar <small>${pageWidgets().length}</small></h3></div>${tool('open-library','Widget ekle','plus','','tool-primary')}</div><p class="inspector-hint">İçeriğini düzenlemek için listeden veya panodan bir widget seçin.</p><div class="layer-list">${pageWidgets().map(w=>{const meta=findWidgetType(w.type);return `<button type="button" class="layer-item" data-action="select-widget" data-id="${w.id}" aria-label="${esc(w.title)} düzenle"><span class="layer-icon">${icon(meta?.icon,19)}</span><span><b>${esc(w.title)}</b>${w.title!==meta?.name?`<small>${esc(meta?.name||'Widget')}</small>`:''}</span>${icon('chevron',16)}</button>`;}).join('')||`<div class="inspector-empty">${icon('layers',34)}<p>Bu sayfada henüz widget yok.</p></div>`}</div><button type="button" class="add-widget-dashed" data-action="open-library">${icon('plus',18)} Widget ekle</button>`;}

function structuredItemsEditor(w,r){
 const titles={menu:'Yemek listesi',timeline:'Sınav / etkinlikler',birthday:'Doğum günleri',kv:'Bilgi satırları',bars:'Puan / hedef satırları',list:'Liste öğeleri'};
 const rawHints={
  menu:'Her satıra bir yemek. Kalori için | ekleyin: Mercimek Çorbası | 180',
  timeline:'Biçim: YYYY-AA-GG | Başlık | Açıklama (GG.AA.YYYY da olur).',
  birthday:'Biçim: GG.AA | Ad Soyad | Sınıf.',
  kv:'Biçim: Etiket | Değer (örn. Telefon | 0324 000 00 00)',
  bars:'Biçim: Etiket | Değer | Maks (örn. 10/A | 85 | 100).',
  list:'Her satıra bir öğe. İsteğe bağlı: Başlık | Detay veya [x] Tamamlandı.'
 };
 const isRaw=rawItemWidgets.has(w.id);
 if(isRaw){
  return `<div class="row-editor-wrap"><div class="row-editor-head"><span>${titles[r]}</span><button type="button" class="link-toggle" data-action="toggle-raw-items">Kutucuklara dön</button></div><label class="field"><textarea name="items" data-prop rows="7" maxlength="10000" aria-label="${titles[r]}">${esc(w.items)}</textarea><small>${rawHints[r]}</small></label></div>`;
 }
 const rows=getStructuredRows(w,r);
 const reorderable=['menu','kv','bars','list'].includes(r);
 const moveBtns=i=>reorderable?`<div class="row-move-stack"><button type="button" class="row-move-btn" data-action="move-item-row" data-index="${i}" data-delta="-1" title="Yukarı taşı" aria-label="Yukarı taşı" ${i===0?'disabled':''}>${icon('up',12)}</button><button type="button" class="row-move-btn" data-action="move-item-row" data-index="${i}" data-delta="1" title="Aşağı taşı" aria-label="Aşağı taşı" ${i===rows.length-1?'disabled':''}>${icon('down',12)}</button></div>`:'';
 const delBtn=i=>`<button type="button" class="row-del-btn" data-action="remove-item-row" data-index="${i}" title="Satırı sil" aria-label="Satırı sil">${icon('close',14)}</button>`;
 const rowHTML=(row,i)=>{
  if(r==='menu'){
   return `<div class="row-item"><div class="row-line"><input type="text" data-row-field="name" data-index="${i}" value="${esc(row.name)}" placeholder="Yemek adı" maxlength="120" aria-label="Yemek adı"><input type="text" class="row-kcal" data-row-field="kcal" data-index="${i}" value="${esc(row.kcal)}" placeholder="kcal" inputmode="numeric" maxlength="12" aria-label="Kalori">${moveBtns(i)}${delBtn(i)}</div></div>`;
  }
  if(r==='timeline'){
   return `<div class="row-item"><div class="row-line"><input type="text" data-row-field="title" data-index="${i}" value="${esc(row.title)}" placeholder="Etkinlik veya sınav adı" maxlength="140" aria-label="Etkinlik adı">${delBtn(i)}</div><div class="row-line"><input type="date" class="row-date" data-row-field="date" data-index="${i}" value="${esc(row.date)}" aria-label="Tarih"><input type="text" data-row-field="detail" data-index="${i}" value="${esc(row.detail)}" placeholder="Açıklama / saat (isteğe bağlı)" maxlength="160" aria-label="Açıklama"></div></div>`;
  }
  if(r==='birthday'){
   return `<div class="row-item"><div class="row-line"><input type="text" data-row-field="name" data-index="${i}" value="${esc(row.name)}" placeholder="Ad Soyad" maxlength="120" aria-label="Ad Soyad">${delBtn(i)}</div><div class="row-line"><input type="text" class="row-md" data-row-field="date" data-index="${i}" value="${esc(row.date)}" placeholder="GG.AA" inputmode="decimal" maxlength="10" aria-label="Gün ve ay"><input type="text" data-row-field="note" data-index="${i}" value="${esc(row.note)}" placeholder="Sınıf / not (örn. 10/B)" maxlength="120" aria-label="Sınıf veya not"></div></div>`;
  }
  if(r==='kv'){
   return `<div class="row-item"><div class="row-line"><input type="text" data-row-field="key" data-index="${i}" value="${esc(row.key)}" placeholder="Etiket (örn. Telefon)" maxlength="80" aria-label="Etiket">${moveBtns(i)}${delBtn(i)}</div><div class="row-line"><input type="text" data-row-field="value" data-index="${i}" value="${esc(row.value)}" placeholder="Değer (örn. 0324 000 00 00)" maxlength="200" aria-label="Değer"></div></div>`;
  }
  if(r==='bars'){
   return `<div class="row-item"><div class="row-line"><input type="text" data-row-field="label" data-index="${i}" value="${esc(row.label)}" placeholder="Etiket (örn. 10/A)" maxlength="100" aria-label="Etiket">${moveBtns(i)}${delBtn(i)}</div><div class="row-line"><input type="text" data-row-field="value" data-index="${i}" value="${esc(row.value)}" placeholder="Değer" inputmode="decimal" maxlength="20" aria-label="Değer"><input type="text" data-row-field="max" data-index="${i}" value="${esc(row.max)}" placeholder="Maks (opsiyonel)" inputmode="decimal" maxlength="20" aria-label="Maksimum değer"></div></div>`;
  }
  const checkSymbol=row.check==='done'?icon('check',14):row.check==='todo'?'':String(i+1).padStart(2,'0');
  const checkLabel=row.check==='done'?'Tamamlandı (değiştirmek için tıkla)':row.check==='todo'?'Yapılacak (değiştirmek için tıkla)':'Sıra numarası (onay kutusu eklemek için tıkla)';
  return `<div class="row-item"><div class="row-line"><button type="button" class="row-check-btn is-${row.check}" data-action="cycle-list-check" data-index="${i}" title="${checkLabel}" aria-label="${checkLabel}">${checkSymbol}</button><input type="text" data-row-field="text" data-index="${i}" value="${esc(row.text)}" placeholder="Madde metni" maxlength="160" aria-label="Madde metni">${moveBtns(i)}${delBtn(i)}</div><div class="row-line row-detail-indent"><input type="text" data-row-field="detail" data-index="${i}" value="${esc(row.detail)}" placeholder="Alt açıklama (isteğe bağlı)" maxlength="180" aria-label="Alt açıklama"></div></div>`;
 };
 const totalKcal=r==='menu'?calcMenuKcalTotal(rows):0;
 const helperNote=r==='timeline'?'<small class="row-editor-note">Tarihe göre otomatik sıralanır, kalan gün hesaplanır.</small>':r==='birthday'?'<small class="row-editor-note">Bugünün ve yaklaşan 14 günün doğum günleri otomatik gösterilir.</small>':'';
 return `<div class="row-editor-wrap"><div class="row-editor-head"><span>${titles[r]}</span><button type="button" class="link-toggle" data-action="toggle-raw-items">Toplu metin</button></div><div class="row-editor" data-row-editor="${r}">${rows.map(rowHTML).join('')||'<div class="row-editor-empty">Henüz satır yok. Aşağıdan ekleyin.</div>'}</div>${r==='menu'?`<div class="row-editor-meta" data-menu-kcal-total ${totalKcal?'':'hidden'}>Toplam: ${totalKcal} kcal</div>`:''}${helperNote}<button type="button" class="btn-add-row" data-action="add-item-row">${icon('plus',16)} Satır ekle</button></div>`;
}

function widgetProperties(w){
 const t=findWidgetType(w.type)||{name:'Widget',icon:'grid',renderer:'text'},r=t.renderer;
 let custom='';
 if(r==='text')custom+=field('İçerik',`<textarea name="text" data-prop rows="4" maxlength="10000">${esc(w.text)}</textarea>`)+field('Alt başlık / not',input('subtitle',w.subtitle,'text','data-prop maxlength="400"'));
 if(r==='alert')custom+=field('Uyarı etiketi',input('subtitle',w.subtitle,'text','data-prop maxlength="400" placeholder="ÖNEMLİ BİLGİLENDİRME"'))+field('Duyuru metni',`<textarea name="text" data-prop rows="4" maxlength="10000">${esc(w.text)}</textarea>`);
 if(r==='quote')custom+=field('Söz / metin',`<textarea name="text" data-prop rows="4" maxlength="10000">${esc(w.text)}</textarea>`,'Birden fazla söz için araya --- yazabilirsiniz.')+field('Yazar / kaynak',input('subtitle',w.subtitle,'text','data-prop maxlength="400"'));
 if(r==='word')custom+=field('Kelime / kavram',input('value',w.value,'text','data-prop maxlength="400"'))+field('Tür / telaffuz',input('unit',w.unit,'text','data-prop maxlength="400" placeholder="İngilizce · isim"'))+field('Anlam / açıklama',`<textarea name="text" data-prop rows="3" maxlength="10000">${esc(w.text)}</textarea>`)+field('Örnek cümle (isteğe bağlı)',input('subtitle',w.subtitle,'text','data-prop maxlength="400"'));
 if(r==='menu')custom+=field('Öğün / saat bilgisi',input('subtitle',w.subtitle,'text','data-prop maxlength="400" placeholder="Öğle Yemeği · 12:00 – 13:00"'));
 if(STRUCTURED_RENDERERS.includes(r))custom+=structuredItemsEditor(w,r);
 if(r==='kv')custom+=field('Alt not (isteğe bağlı)',input('subtitle',w.subtitle,'text','data-prop maxlength="400"'));
 if(r==='bars')custom+=field('Birim (isteğe bağlı)',input('unit',w.unit,'text','data-prop maxlength="400" placeholder="puan, kitap, %"'));
 if(r==='counter')custom+=`<div class="field-row">${field('Değer',input('value',w.value,'text','data-prop maxlength="400"'))}${field('Birim',input('unit',w.unit,'text','data-prop maxlength="400"'))}</div>`+field('Açıklama',`<textarea name="text" data-prop rows="3" maxlength="10000">${esc(w.text)}</textarea>`,'Hedef çubuğu için 74/100 biçimini kullanabilirsiniz.')+field('Alt not',input('subtitle',w.subtitle,'text','data-prop maxlength="400"'));
 if(r==='weather')custom+=`<div class="field-row">${field('Sıcaklık',input('value',w.value,'text','data-prop maxlength="400"'))}${field('Birim',input('unit',w.unit,'text','data-prop maxlength="400"'))}</div>`+field('Hava durumu',`<textarea name="text" data-prop rows="2" maxlength="10000">${esc(w.text)}</textarea>`,'Metne göre ikon seçilir: güneşli, bulutlu, yağmurlu, karlı, rüzgarlı, fırtınalı.')+field('Ek bilgi / tavsiye',input('subtitle',w.subtitle,'text','data-prop maxlength="400"'));
 if(r==='countdown')custom+=field('Hedef tarih',input('target',String(w.target||'').slice(0,16),'datetime-local','data-prop'))+field('Etkinlik adı',`<textarea name="label" data-prop rows="3" maxlength="400">${esc(w.label)}</textarea>`);
 if(r==='schedule'||r==='free_rooms'){
  const periodOpts=[[0,'Otomatik · Şu anki ders'],...Array.from({length:state.settings.periods.length},(_,i)=>[i+1,`${i+1}. ders`])];
  if(Number(w.period)>state.settings.periods.length)periodOpts.push([Number(w.period),`${w.period}. ders (aralık dışı)`]);
  custom+=field('Gösterilecek ders',select('period',w.period,periodOpts,'data-prop'));
 }
 if(r==='next_schedule')custom+=`<p class="field-help">Bir sonraki ders otomatik seçilir.</p>${button('navigate','Derslik planını düzenle','edit','btn-white small','data-view="classrooms"')}`;
 if(['duty','schedule','next_schedule','free_rooms'].includes(r)&&(w.scroll||'page')==='page')custom+=field(r==='schedule'||r==='next_schedule'?'Sayfa başına üst sınır':r==='free_rooms'?'Sayfadaki derslik sayısı':'Sayfadaki kayıt',input('limit',w.limit,'number','min="1" max="12" data-prop'),'TV’de alanın elverdiği ölçüde sayfalama yapılır.');
 if(r==='free_rooms')custom+=button('navigate','Derslik planını düzenle','edit','btn-white small','data-view="classrooms"');
 if(r==='bells')custom+=`<p class="field-help">Ayarlar’daki ders ve zil saatlerinden otomatik okunur.</p>${button('navigate','Zil saatlerini düzenle','edit','btn-white small','data-view="settings"')}`;
 if(r==='summary')custom+=`<p class="field-help">Derslik, nöbet, duyuru ve zil saatlerinden canlı hesaplanır.</p>`;
 if(LIST_RENDERERS.includes(r)){
  const scrollMode=w.scroll||'page';
  const sec=Number(w.interval)||10;
  custom+=field('Kaydırma modu',select('scroll',scrollMode,[['page','Belirli saniyede sayfa değiştir'],['smooth','Yavaşça aşağı kaydır']],'data-prop'));
  if(scrollMode==='page'){
   custom+=field('Değişim süresi (saniye)',input('interval',sec,'number','min="3" max="120" data-prop'),'10 sn TV çeyrek çubuğuyla eşzamanlı değişir.');
  }else{
   custom+=field('Kayma hızı',`<div class="speed-presets">${[[5,'Hızlı'],[10,'Normal'],[16,'Yavaş']].map(([v,lbl])=>`<button type="button" class="preset-pill ${sec===v?'active':''}" data-action="widget-speed" data-interval="${v}">${lbl}</button>`).join('')}</div>${input('interval',sec,'number','min="3" max="120" data-prop')}`,'Değer büyüdükçe kayma yavaşlar. Liste karta sığıyorsa kaydırma yapılmaz.');
  }
 }
 if(['image','slideshow','video'].includes(r)){
  const available=state.media.filter(m=>r==='video'?m.type.startsWith('video/'):m.type.startsWith('image/'));
  custom+=`<div class="field"><span>Medya seçimi</span><div class="media-choices">${available.map(m=>`<label><input type="checkbox" data-media-select="${esc(m.id)}" ${w.media.includes(m.id)?'checked':''}><span>${esc(m.name)}</span></label>`).join('')||'<p>Önce medya kütüphanesine dosya yükleyin.</p>'}</div></div>`;
  custom+=field('Görüntü yerleşimi',select('fit',w.fit,[['cover','Alanı doldur'],['contain','Tamamını göster']],'data-prop'));
  if(r==='slideshow')custom+=field('Geçiş aralığı (saniye)',input('interval',w.interval,'number','min="3" max="120" data-prop'));
 }
 if(r==='announcements')custom+=`<p class="field-help">İçerik Duyurular bölümünden gelir. TV’de her çeyrekte sıradaki duyuru gösterilir.</p>${button('navigate','Duyuruları düzenle','edit','btn-white small','data-view="announcements"')}`;
 if(r==='duty')custom+=`<p class="field-help">Günün kayıtları otomatik seçilir.</p>${button('navigate','Nöbet listesini düzenle','edit','btn-white small','data-view="duty"')}`;
 const p=themePalette(state.settings.accent);
 const rawColors=[['#ffffff','Beyaz'],[p.soft2,'Tema açık'],[p.tint,'Tema yumuşak'],['#f6eddf','Krem'],[p.deep,'Tema koyu'],['#1c3441','Lacivert'],['#fff0e9','Şeftali']];
 const seenColors=new Set();
 const colors=rawColors.filter(([c])=>{const lc=c.toLowerCase();if(seenColors.has(lc))return false;seenColors.add(lc);return true;});
 const appearance=`<div class="setting-caption">${icon('image',16)} Arka plan</div><div class="swatches">${colors.map(([c,name])=>`<button type="button" class="swatch ${c.toLowerCase()===String(w.color||'').toLowerCase()?'active':''}" style="background:${c}" data-action="color" data-color="${c}" title="${name}" aria-label="${name}" aria-pressed="${c.toLowerCase()===String(w.color||'').toLowerCase()}"></button>`).join('')}<input type="color" name="color" data-prop value="${esc(w.color)}" title="Özel renk" aria-label="Özel renk"></div><div class="setting-caption">${icon('expand',16)} Boyut</div><div class="size-controls">${sizeControl(w,'w','Genişlik','arrow',12)}${sizeControl(w,'h','Yükseklik','expand',8)}</div><div class="setting-caption">${icon('move',16)} Konum</div><div class="nudge-controls">${[[0,-1,'Yukarı taşı','up'],[-1,0,'Sola taşı','left'],[0,1,'Aşağı taşı','down'],[1,0,'Sağa taşı','chevron']].map(([dx,dy,label,i])=>tool('nudge-widget',label,i,`data-dx="${dx}" data-dy="${dy}" ${canPlace({...w,x:w.x+dx,y:w.y+dy},w.id)?'':'disabled'}`)).join('')}</div><p class="field-help">Panoda sürükleyebilir veya ok tuşlarını kullanabilirsiniz.</p>`;
 return `<div class="inspector-header"><div><span class="inspector-symbol">${icon(t.icon,20)}</span><h3>${esc(t.name)}</h3></div><button type="button" class="btn-back" data-action="property-tab" aria-label="Widget listesine dön">${icon('left',15)}<span>Liste</span></button></div><div class="inspector-tabs" role="tablist" aria-label="Widget ayarları"><button type="button" role="tab" aria-selected="${propertyTab==='content'}" aria-controls="inspector-panel" class="${propertyTab==='content'?'active':''}" data-action="inspector-tab" data-tab="content">${icon('text',17)} İçerik</button><button type="button" role="tab" aria-selected="${propertyTab==='appearance'}" aria-controls="inspector-panel" class="${propertyTab==='appearance'?'active':''}" data-action="inspector-tab" data-tab="appearance">${icon('settings',17)} Görünüm</button></div><div id="inspector-panel" class="property-body" role="tabpanel" aria-label="${propertyTab==='content'?'İçerik':'Görünüm'}">${propertyTab==='content'?field('Başlık',input('title',w.title,'text','data-prop maxlength="80" aria-label="Widget başlığı"'))+custom:appearance}</div><div class="inspector-footer">${button('duplicate-widget','Çoğalt','copy','btn-white btn-sm')}${button('delete-widget','Kaldır','trash','btn-danger-soft btn-sm')}</div>`;
}

function library(inModal=false){
 const cats=[['Tümü','grid'],['Okul','book'],['Zaman','clock'],['İçerik','text'],['Medya','image']],list=widgetTypes.filter(t=>(category==='Tümü'||t.category===category)&&(!query||(t.name+' '+t.description).toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr'))));
 return `<div class="library-top"><div class="category-tabs" aria-label="Widget kategorileri">${cats.map(([c,i])=>`<button type="button" class="${category===c?'active':''}" data-action="category" data-category="${c}" aria-label="${c}" title="${c}" aria-pressed="${category===c}">${icon(i,18)}<span>${c}</span>${c==='Tümü'?`<small>${widgetTypes.length}</small>`:''}</button>`).join('')}</div><label class="search-input">${icon('search',18)}<input id="widget-search" aria-label="Widget ara" placeholder="Widget ara…" value="${esc(query)}" autocomplete="off"></label></div><div class="widget-catalog ${inModal?'compact':''}">${list.map(t=>`<button type="button" class="catalog-card" data-action="add-widget" data-type="${t.id}" aria-label="${esc(t.name)} ekle" title="${esc(t.description)}"><span class="catalog-icon cat-${t.category}">${icon(t.icon,29)}</span><h3>${esc(t.name)}</h3><p class="catalog-desc">${esc(t.description)}</p><span class="catalog-category">${esc(t.category)}</span><span class="catalog-plus">${icon('plus',17)}</span></button>`).join('')||'<div class="empty-state">Widget bulunamadı.</div>'}</div>`;
}

function dataTable(){
 const kind=view,q=query.toLocaleLowerCase('tr');
 const allRows=state[kind]||[];
 const datedKeys=Array.from(new Set(allRows.map(r=>r.tarih).filter(Boolean))).sort();
 const datedCounts=new Map();
 for(const r of allRows)if(r.tarih)datedCounts.set(r.tarih,(datedCounts.get(r.tarih)||0)+1);
 const hasWeekly=allRows.some(r=>!r.tarih);
 if(!filterDate&&!hasWeekly&&datedKeys.length){
  const today=dateKey();
  filterDate=datedKeys.includes(today)?today:(datedKeys.find(d=>d>=today)||datedKeys[datedKeys.length-1]);
 }
 const fields=kind==='classrooms'?r=>[r.sinif,r.ders,r.derslik,r.ogretmen,r.gun,r.tarih]:r=>[r.ad,r.yer,r.gun,r.tarih];
 const rows=allRows.filter(r=>(filterDate==='__all__'?true:filterDate?r.tarih===filterDate:!r.tarih&&r.gun===filterDay)&&(kind!=='classrooms'||!filterPeriod||Number(r.ders)===Number(filterPeriod))&&(!q||fields(r).join(' ').toLocaleLowerCase('tr').includes(q)));
 rows.sort(kind==='classrooms'?(a,b)=>Number(a.ders)-Number(b.ders)||String(a.sinif).localeCompare(b.sinif,'tr',{numeric:true}):(a,b)=>String(a.tarih||a.gun).localeCompare(b.tarih||b.gun)||String(a.yer).localeCompare(b.yer,'tr')||String(a.ad).localeCompare(b.ad,'tr'));
 const emptyCols=kind==='classrooms'?6:4;
 const formatDateOpt=dk=>{const [y,m,d]=dk.split('-');const dn=dayName(new Date(dk+'T12:00:00+03:00'));return `${d}.${m}.${y} · ${dn} (${datedCounts.get(dk)||0})`;};
 const savedDateSelect=datedKeys.length?select('saved-date',filterDate,[['',hasWeekly?'Haftalık günler':'Tarih seçin'],['__all__',`Tüm kayıtlar (${allRows.length})`],...datedKeys.map(dk=>[dk,formatDateOpt(dk)])],'id="saved-date" aria-label="Kayıtlı tarihler"'):'';
 const maxPeriod=Math.max(state.settings.periods.length,...allRows.map(r=>Number(r.ders)||0),10);
 const periodFilterSelect=kind==='classrooms'?select('filter-period',filterPeriod,[['','Tüm dersler'],...Array.from({length:Math.min(12,maxPeriod)},(_,i)=>[String(i+1),`${i+1}. ders`])],'id="filter-period" aria-label="Ders saati filtresi"'):'';
 const dateInputVal=filterDate==='__all__'?'':filterDate;
 const dayTabsMarkup=hasWeekly||!datedKeys.length?`<div class="day-tabs">${DAYS.slice(0,5).map(d=>`<button class="${!filterDate&&filterDay===d?'active':''}" data-action="day" data-day="${d}">${d}</button>`).join('')}${select('weekend',filterDate?'':filterDay,[['','Diğer günler'],...DAYS.slice(5)],'id="weekend-day"')}</div>`:'<div class="dated-only-pill">Tarihli çizelge</div>';
 return `<section class="panel data-panel"><div class="data-toolbar"><div class="data-toolbar-title"><h3>${kind==='classrooms'?'Derslik programı':'Nöbet çizelgesi'}</h3><span class="count-pill">${allRows.length} kayıt</span></div><div class="toolbar-group">${button('template','Şablon','download','btn-white small')}${button('import','Excel / CSV yükle','upload','btn-white small')}${button('add-row','Kayıt ekle','plus','btn-primary small')}</div></div><div class="data-filters">${dayTabsMarkup}<div class="date-filter">${periodFilterSelect}${savedDateSelect}<label>Özel tarih ${input('filter-date',dateInputVal,'date','id="filter-date"')}</label>${dateInputVal?'<button class="icon-btn" data-action="clear-date" aria-label="Tarihi temizle">'+icon('close',15)+'</button>':''}</div></div><div class="table-search"><label class="search-input">${icon('search',17)}<input id="table-search" placeholder="${kind==='classrooms'?'Sınıf, derslik veya alan ara…':'Öğretmen veya görev yeri ara…'}" value="${esc(query)}"></label><small>${rows.length} kayıt gösteriliyor</small></div><div class="table-scroll"><table><thead><tr>${(kind==='classrooms'?['SINIF','DERS','DERSLİK','ALAN / ÖĞRETMEN','GÜN / TARİH']:['ÖĞRETMEN','GÖREV YERİ','GÜN / TARİH']).map(h=>`<th>${h}</th>`).join('')}<th></th></tr></thead><tbody>${rows.slice(0,500).map(r=>`<tr>${kind==='classrooms'?`<td><span class="class-badge">${esc(r.sinif)}</span></td><td>${r.ders}. ders <small>${esc(state.settings.periods[r.ders-1]?.join(' – ')||'')}</small></td><td><span class="room-badge">${esc(r.derslik)}</span></td><td>${esc(r.ogretmen||'—')}</td>`:`<td><span class="person-inline"><span class="tiny-avatar">${esc((r.ad||'').trim()[0]?.toLocaleUpperCase('tr')||'?')}</span>${esc(r.ad)}</span></td><td>${esc(r.yer)}</td>`}<td>${esc(r.tarih||r.gun)}</td><td class="row-actions"><button class="icon-btn" data-action="edit-row" data-id="${r.id}" title="Düzenle">${icon('edit',16)}</button><button class="icon-btn delete" data-action="delete-row" data-id="${r.id}" title="Sil">${icon('trash',16)}</button></td></tr>`).join('')||`<tr><td colspan="${emptyCols}"><div class="empty-state">${icon(kind==='classrooms'?'table':'users',40)}<h3>Bu gün için kayıt yok.</h3><p>Yeni bir kayıt ekleyebilir veya tablonuzu yükleyebilirsiniz.</p></div></td></tr>`}</tbody></table></div><div class="table-foot">${icon('help',16)} Haftalık ve tarihli kayıtların yanı sıra okulunuzun çok sütunlu nöbet ve 10 derslik haftalık çizelge Excel/CSV dosyalarını da doğrudan yükleyebilirsiniz.${rows.length>500?' İlk 500 kayıt gösteriliyor; filtre veya arama ile daraltın.':''}</div></section>`;
}
function announcements(){return `<div class="section-actions"><span class="muted">${state.announcements.length} duyuru · TV’de otomatik geçiş</span>${button('add-announcement','Duyuru ekle','plus','btn-primary')}</div><div class="announcement-cards">${state.announcements.map(a=>`<article class="announcement-admin"><div class="announcement-admin-head"><span class="tag-outline">${esc(a.tag||'DUYURU')}</span><div><button class="icon-btn" data-action="edit-announcement" data-id="${a.id}" title="Düzenle">${icon('edit',17)}</button><button class="icon-btn delete" data-action="delete-announcement" data-id="${a.id}" title="Sil">${icon('trash',17)}</button></div></div><h2>${esc(a.title)}</h2><p>${esc(a.text)}</p><footer>${icon('calendar',15)} ${a.date?esc(a.date):'Hemen başlar'} ${a.end?' — '+esc(a.end):' · Süresiz'}</footer></article>`).join('')||'<div class="empty-state">Henüz duyuru eklenmedi.</div>'}</div>`;}
function media(){return `<div class="section-actions"><span class="muted">Fotoğraf ve videolar · ${api.demo?'Demo: 3':'Pi: 25'} MB / dosya</span><label class="btn btn-primary">${icon('upload',17)} Dosya yükle<input id="media-upload" type="file" accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm" hidden multiple></label></div><div class="upload-drop" id="media-drop">${icon('images',36)}<h3>Okulunuzun hikâyesini görsellerle anlatın.</h3><p>Fotoğraf veya videoları buraya bırakın. PNG, JPG, WebP, GIF, MP4, WebM.</p></div><div class="media-grid">${state.media.map(m=>`<article class="media-card">${m.type.startsWith('video/')?`<video src="${esc(m.url)}" muted preload="metadata"></video>`:`<img src="${esc(m.url)}" alt="${esc(m.name)}" loading="lazy">`}<div><span><b>${esc(m.name)}</b><small>${m.type.startsWith('video/')?'Video':'Görsel'}</small></span><button class="icon-btn delete" data-action="delete-media" data-id="${m.id}" title="Kütüphaneden kaldır">${icon('trash',17)}</button></div></article>`).join('')}</div>`;}
function settings(){return `<div class="settings-stack"><form id="settings-form" class="settings-layout"><section class="panel settings-card"><div class="section-title"><div><h3>Okul kimliği</h3><p>TV ekranının üst kısmında görünen bilgiler.</p></div>${icon('book',24)}</div>${field('Okul adı',input('school',state.settings.school,'text','required maxlength="100"'))}${field('Alt başlık / slogan (isteğe bağlı)',input('subtitle',state.settings.subtitle||'','text','maxlength="160" placeholder="Örn. Yenişehir / Mersin"'))}${field('Alt bilgi bandı',`<textarea name="ticker" rows="3" maxlength="1000">${esc(state.settings.ticker)}</textarea>`)}<div class="field"><span>Okul logosu</span><div class="logo-picker">${state.settings.logo?`<img src="${esc(state.settings.logo)}" alt="Mevcut logo">`:'<img src="/mark.svg" alt="Varsayılan simge">'}<label class="btn btn-white small">${icon('upload',16)} Logo yükle<input id="logo-upload" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden></label>${button('remove-logo','Kaldır','trash','btn-white small',state.settings.logo?'':'disabled')}</div></div></section><section class="panel settings-card"><div class="section-title"><div><h3>Ekran görünümü</h3><p>Televizyonunuza uygun yerleşimi seçin.</p></div>${icon('monitor',24)}</div>${field('Ekran oranı',select('ratio',state.settings.ratio,[['16:9','16:9 · Yatay televizyon'],['9:16','9:16 · Dikey ekran'],['4:3','4:3 · Klasik ekran']]))}${field('Tema',select('theme',state.settings.theme,[['light','Aydınlık · Açık ve ferah'],['dark','Gece · Koyu ve sakin']]))}${field('Tema rengi',`<div class="theme-color-picker"><div class="swatches">${THEME_COLORS.map(([hex,name])=>`<button type="button" class="swatch ${String(state.settings.accent||'').toLowerCase()===hex?'active':''}" style="background:${hex}" data-action="settings-accent" data-color="${hex}" title="${name}" aria-label="${name}" aria-pressed="${String(state.settings.accent||'').toLowerCase()===hex}"></button>`).join('')}<input id="settings-accent-input" name="accent" type="color" value="${esc(state.settings.accent)}" title="Özel tema rengi" aria-label="Özel tema rengi"></div><code class="accent-hex" data-settings-accent-hex>${esc(String(state.settings.accent||'').toUpperCase())}</code></div>`,'TV panosu ve yönetim paneli seçilen renge göre güncellenir.')}<div class="info-box">${icon('clock',19)}<p>Saat, gün ve tarihler <b>Europe/Istanbul</b> saat dilimine göre hesaplanır.</p></div></section><section class="panel settings-card"><div class="section-title"><div><h3>Ders ve zil saatleri</h3><p>Otomatik ders ve teneffüs widget’larının kaynağı.</p></div>${icon('bell',23)}</div><div class="period-presets"><span>Hazır şablon:</span>${PERIOD_PRESETS.map(p=>`<button type="button" class="preset-pill ${state.settings.periods.length===p.count?'active':''}" data-action="apply-period-preset" data-count="${p.count}" title="${esc(p.note)}">${esc(p.label)}</button>`).join('')}</div><div class="period-editor">${state.settings.periods.map(([start,end],i)=>`<div class="period-row-admin"><span>${i+1}. ders</span>${input('start-'+i,start,'time','required')}${icon('arrow',15)}${input('end-'+i,end,'time','required')}<button type="button" class="icon-btn delete" data-action="remove-period" data-index="${i}" title="Bu dersi sil" ${state.settings.periods.length<=1?'disabled':''}>${icon('trash',15)}</button></div>`).join('')}</div><div class="settings-period-actions"><button type="button" class="btn btn-white small" data-action="add-period" ${state.settings.periods.length>=12?'disabled':''}>${icon('plus',15)} Ders saati ekle (${state.settings.periods.length}/12)</button></div></section><section class="panel settings-card"><div class="section-title"><div><h3>Yedekleme ve hesap</h3><p>Tüm yerleşim ve kayıtlarınız elinizin altında.</p></div>${icon('save',23)}</div><p class="muted">JSON yedeği yerleşimi, tabloları ve duyuruları içerir. Medya dosyaları sunucuda saklanır.</p><div class="settings-backup">${button('export','Yedeği indir','download','btn-white')}<label class="btn btn-white">${icon('upload',17)} Yedeği geri yükle<input id="restore-upload" type="file" accept=".json" hidden></label></div><div class="settings-account-actions">${button('open-wizard','Kurulum sihirbazını yeniden aç','settings','btn-white')}${!api.demo?button('change-password','Yönetici şifresini değiştir','lock','btn-white'):''}</div><div class="info-box"><p>TV adresi: <code>/display</code><br>Yönetim adresi: <code>/admin</code><br>Son yayın: ${lastPublished?esc(new Date(lastPublished).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'})):'Henüz yayınlanmadı'}</p></div></section><div class="settings-submit-bar"><span>Değişiklikler önce taslağa kaydedilir. TV’ye göndermek için üstten <b>Yayınla</b>’ya basın.</span><button type="submit" class="btn btn-primary">${icon('save',17)} Ayarları kaydet</button></div></form><div id="update-panel-slot">${updateCard()}</div></div>`;}
function syncSettingsFormToDraft(){
 const form=document.querySelector('#settings-form');if(!form)return;
 const data=Object.fromEntries(new FormData(form));
 if(typeof data.school==='string'&&data.school.trim())state.settings.school=data.school.trim();
 if(typeof data.subtitle==='string')state.settings.subtitle=data.subtitle.trim();
 if(typeof data.ticker==='string')state.settings.ticker=data.ticker;
 if(['16:9','9:16','4:3'].includes(data.ratio))state.settings.ratio=data.ratio;
 if(['light','dark'].includes(data.theme))state.settings.theme=data.theme;
 if(/^#[0-9a-fA-F]{6}$/.test(data.accent||'')&&data.accent.toLowerCase()!==String(state.settings.accent||'').toLowerCase()){
  harmonizeThemeWidgets(state.widgets,data.accent,state.settings.accent);
  state.settings.accent=data.accent;
 }
 state.settings.periods=state.settings.periods.map(([s,e],i)=>[data['start-'+i]||s,data['end-'+i]||e]);
}
function fitBoards(){
 document.querySelectorAll('[data-board-host]').forEach(host=>{
  const ratio=(displayMode?displayState:state)?.settings.ratio||'16:9';
  const [rw,rh]=ratio.split(':').map(Number),bw=rw===9?1080:1920,bh=bw*rh/rw;
  host.style.aspectRatio=`${rw}/${rh}`;
  if(displayMode){host.style.width=`${Math.min(innerWidth,innerHeight*rw/rh)}px`;}
  const board=host.querySelector('.board');if(!board)return;
  board.style.width=bw+'px';board.style.height=bh+'px';board.style.transform=`scale(${host.clientWidth/bw})`;board.dataset.portrait=String(rh>rw);
  const activeState=displayMode?displayPage:state;
  if(activeState)for(const w of activeState.widgets){
   const r=findWidgetType(w.type)?.renderer;
   if(!LIST_RENDERERS.includes(r))continue;
   const article=board.querySelector(`[data-widget="${CSS.escape(w.id)}"]`),body=article?.querySelector('.widget-body');
   if(!body||body.clientWidth<=0||body.clientHeight<=0)continue;
   const t=document.createElement('template');t.innerHTML=widgetContent(w,activeState,{width:body.clientWidth,height:body.clientHeight},displayMode?cycleFrame:undefined);
   const next=t.content.querySelector('.widget-body');if(next&&body.innerHTML!==next.innerHTML)body.replaceWith(next);
  }
 });
}
new ResizeObserver(()=>fitBoards()).observe(app);window.addEventListener('resize',fitBoards);
function canPlace(candidate,ignore=null){return ['x','y','w','h'].every(k=>Number.isInteger(candidate[k]))&&candidate.x>=0&&candidate.y>=0&&candidate.w>=2&&candidate.h>=2&&candidate.x+candidate.w<=12&&candidate.y+candidate.h<=8&&!pageWidgets().some(w=>w.id!==ignore&&candidate.x<w.x+w.w&&candidate.x+candidate.w>w.x&&candidate.y<w.y+w.h&&candidate.y+candidate.h>w.y);}
function freePlace(w){for(let y=0;y<=8-w.h;y++)for(let x=0;x<=12-w.w;x++)if(canPlace({...w,x,y}))return {x,y};return null;}
function bindBoard(){
 document.querySelectorAll('.editable-host .board-widget').forEach(el=>{
  el.addEventListener('pointerdown',e=>{
   if(e.button!==0)return;e.preventDefault();const id=el.dataset.widget;
   if(selected!==id){clearItemDraft();selected=id;propertyTab='content';renderApp();}
   const node=document.querySelector(`.editable-host [data-widget="${CSS.escape(id)}"]`),grid=node.parentElement,r=grid.getBoundingClientRect();
   if(!r.width||!r.height)return;
   const board=node.closest('.board'),scale=board.getBoundingClientRect().width/board.offsetWidth,gridStyle=getComputedStyle(grid),gapX=parseFloat(gridStyle.columnGap)*scale,gapY=parseFloat(gridStyle.rowGap)*scale;
   const w=state.widgets.find(w=>w.id===id);
   drag={id,startX:e.clientX,startY:e.clientY,original:clone(w),candidate:clone(w),resize:!!e.target.closest('.resize-handle'),node,cw:(r.width+gapX)/12,ch:(r.height+gapY)/8,moved:false,valid:true};node.classList.add('dragging');
  });
 });
}
document.addEventListener('pointermove',e=>{
 if(!drag)return;const d=drag,dx=Math.round((e.clientX-d.startX)/d.cw),dy=Math.round((e.clientY-d.startY)/d.ch);
 d.moved=d.moved||Math.abs(e.clientX-d.startX)+Math.abs(e.clientY-d.startY)>5;
 d.candidate={...d.original,...(d.resize?{w:Math.max(2,Math.min(12-d.original.x,d.original.w+dx)),h:Math.max(2,Math.min(8-d.original.y,d.original.h+dy))}:{x:Math.max(0,Math.min(12-d.original.w,d.original.x+dx)),y:Math.max(0,Math.min(8-d.original.h,d.original.y+dy))})};
 d.valid=canPlace(d.candidate,d.id);d.node.classList.toggle('invalid',!d.valid);
 d.node.style.gridColumn=`${d.candidate.x+1}/span ${d.candidate.w}`;d.node.style.gridRow=`${d.candidate.y+1}/span ${d.candidate.h}`;
});
document.addEventListener('pointerup',()=>{if(!drag)return;const d=drag;drag=null;if(d.moved&&d.valid){snapshot();Object.assign(state.widgets.find(w=>w.id===d.id),d.candidate);changed();}else if(d.moved){toast('Bu alan dolu. Başka bir konum deneyin.',true);renderApp();}else{d.node.classList.remove('dragging');}});
document.addEventListener('pointercancel',()=>{if(drag){drag=null;renderApp();}});
function openLibrary(){category='Tümü';query='';modal('Widget ekle',library(true),'',true);}
function rowModal(id=null){
 const defaultDate=filterDate==='__all__'?'':filterDate;
 const r=state[view].find(r=>r.id===id)||{gun:filterDay,tarih:defaultDate,sinif:'',ders:Number(filterPeriod)||1,derslik:'',ogretmen:'',ad:'',yer:''};modalData={kind:view,id};
 const specific=view==='classrooms'?`<div class="field-row">${field('Sınıf',input('sinif',r.sinif,'text','required placeholder="9-B" maxlength="30"'))}${field('Ders',input('ders',r.ders,'number','required min="1" max="12"'))}</div>${field('Derslik',input('derslik',r.derslik,'text','required placeholder="D-10 veya Atölye" maxlength="60"'))}${field('Alan / Öğretmen (isteğe bağlı)',input('ogretmen',r.ogretmen,'text','maxlength="100"'))}`:`${field('Öğretmen adı',input('ad',r.ad,'text','required maxlength="100"'))}${field('Görev yeri',input('yer',r.yer,'text','required placeholder="1. kat" maxlength="100"'))}`;
 modal(id?'Kaydı düzenle':'Yeni kayıt',`<form id="row-form">${specific}<div class="field-row">${field('Haftanın günü',select('gun',r.gun||filterDay,DAYS))}${field('Özel tarih (isteğe bağlı)',input('tarih',r.tarih,'date'))}</div><div class="info-box">${icon('calendar',18)}<p>Tarih seçilirse kayıt yalnızca o gün geçerlidir. Boş bırakırsanız her hafta tekrarlanır.</p></div><button class="btn btn-primary full" type="submit">${icon('save',17)} Kaydet</button></form>`);
}
function announcementModal(id=null){
 const a=state.announcements.find(a=>a.id===id)||{title:'',text:'',tag:'DUYURU',date:'',end:''};modalData={id};
 modal(id?'Duyuruyu düzenle':'Yeni duyuru',`<form id="announcement-form">${field('Başlık',input('title',a.title,'text','required maxlength="160"'))}${field('Duyuru metni',`<textarea name="text" rows="5" required maxlength="1500">${esc(a.text)}</textarea>`)}${field('Etiket',input('tag',a.tag,'text','maxlength="40"'))}<div class="field-row">${field('Başlangıç tarihi',input('date',a.date,'date'))}${field('Bitiş tarihi',input('end',a.end,'date'))}</div><button class="btn btn-primary full" type="submit">${icon('save',17)} Kaydet</button></form>`);
}
function download(name,content,mime='application/json'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type:mime}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function dataValidation(rows,kind){const keys=kind==='classrooms'?['gun','tarih','sinif','ders','derslik','ogretmen']:['gun','tarih','ad','yer'];return validateRows([keys,...rows.map(r=>keys.map(k=>r[k]??''))],kind);}
function confirmAction(title,text,action,extra=''){modal(title,`<p class="confirm-text">${text}</p>`,button('close-modal','Vazgeç','','btn-white')+button(action,'Onayla','check','btn-primary',extra));}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-action]');if(!el||el.disabled)return;const a=el.dataset.action;
 try{
  if(a==='navigate'){closeModal();route(el.dataset.view);}
  else if(a==='close-modal')closeModal();
  else if(a==='school-info')modal('Merkez pano',`<div class="info-box">${icon('monitor',30)}<p><b>${esc(state.settings.school)}</b><br>Bu kurulum tek TV panosu içindir. Pano sayfaları sırayla yayınlanır.</p></div>`,button('navigate','Okul bilgilerini düzenle','edit','btn-primary','data-view="settings"'));
  else if(a==='manage-pages')pagesModal();
  else if(a==='select-page'){pageId=el.dataset.pageId;selected=null;clearItemDraft();closeModal();renderApp();}
  else if(a==='add-page'||a==='rename-page'){
   const rename=a==='rename-page';
   const targetPage=state.pages.find(p=>p.id===el.dataset.pageId)||activePage();
   modal(rename?'Sayfayı adlandır':'Sayfa ekle',
    `<form id="page-form" data-rename="${rename}" data-page-id="${esc(targetPage.id)}">${field('Sayfa adı',input('title',rename?targetPage.title:`Sayfa ${state.pages.length+1}`,'text','required maxlength="60"'))}<button type="submit" class="btn btn-primary full">${icon('save',17)} Kaydet</button></form>`);
   modalRoot.querySelector('input')?.select();
  }
  else if(a==='move-page'){
   const targetPage=state.pages.find(p=>p.id===el.dataset.pageId)||activePage();
   const index=state.pages.indexOf(targetPage),to=index+Number(el.dataset.direction);
   if(index<0||to<0||to>=state.pages.length)return;
   snapshot();
   [state.pages[index],state.pages[to]]=[state.pages[to],state.pages[index]];
   const inPagesModal=!!modalRoot.querySelector('.pages-modal-list');
   changed();
   if(inPagesModal)pagesModal();
  }
  else if(a==='delete-page'){
   const targetPage=state.pages.find(p=>p.id===el.dataset.pageId)||activePage();
   confirmAction('Sayfayı sil',`“${esc(targetPage.title)}” ve bu sayfadaki widget’lar kaldırılacak.`,'confirm-page-delete',`data-page-id="${esc(targetPage.id)}"`);
  }
  else if(a==='confirm-page-delete'){
   if(state.pages.length===1)return;
   snapshot();
   const targetId=el.dataset.pageId||activePage().id;
   const removed=new Set(widgetsOnPage(state,targetId).map(w=>w.id));
   state.pages=state.pages.filter(page=>page.id!==targetId);
   state.widgets=state.widgets.filter(w=>!removed.has(w.id));
   if(!state.pages.some(p=>p.id===pageId))pageId=state.pages[0].id;
   selected=null;clearItemDraft();closeModal();changed();
  }
  else if(a==='open-library')openLibrary();
  else if(a==='category'){category=el.dataset.category;if(modalRoot.innerHTML)modal('Widget ekle',library(true),'',true);else renderApp();}
  else if(a==='add-widget'){
   const w=makeWidget(el.dataset.type);let pos=freePlace(w);
   if(!pos){w.w=3;w.h=2;pos=freePlace(w);}
   if(!pos){w.w=2;w.h=2;pos=freePlace(w);}
   if(!pos){toast('Panoda boş alan yok. Önce bir widget’ı küçültün veya kaldırın.',true);return;}
   harmonizeThemeWidgets([w],state.settings.accent,'#247b64');
   snapshot();Object.assign(w,pos,{page:activePage().id});state.widgets.push(w);selected=w.id;clearItemDraft();propertyTab='content';view='designer';closeModal();changed();toast('Widget panonuza eklendi.');
  }else if(a==='select-widget'){clearItemDraft();selected=el.dataset.id;propertyTab='content';renderApp();}
  else if(a==='property-tab'){clearItemDraft();selected=null;renderApp();}
  else if(a==='inspector-tab'){propertyTab=el.dataset.tab;renderApp();}
  else if(a==='toggle-raw-items'){
   const w=state.widgets.find(w=>w.id===selected);if(!w)return;
   if(rawItemWidgets.has(w.id))rawItemWidgets.delete(w.id);else rawItemWidgets.add(w.id);
   clearItemDraft();renderApp();
  }
  else if(a==='add-item-row'){
   const w=state.widgets.find(w=>w.id===selected),r=w&&findWidgetType(w.type)?.renderer;
   if(!w||!STRUCTURED_RENDERERS.includes(r))return;
   const rows=clone(getStructuredRows(w,r));
   rows.push(emptyStructuredRow(r,rows));
   itemDraft={id:w.id,renderer:r,rows};
   renderApp();
   const lastInput=document.querySelector('.row-editor .row-item:last-child input');
   if(lastInput){lastInput.focus();lastInput.scrollIntoView({block:'nearest'});}
  }
  else if(a==='remove-item-row'){
   const w=state.widgets.find(w=>w.id===selected),r=w&&findWidgetType(w.type)?.renderer;
   if(!w||!STRUCTURED_RENDERERS.includes(r))return;
   const idx=Number(el.dataset.index);
   const nextRows=clone(getStructuredRows(w,r)).filter((_,i)=>i!==idx);
   const nextItems=serializeStructuredItems(r,nextRows);
   itemDraft={id:w.id,renderer:r,rows:nextRows};
   if(nextItems!==w.items){snapshot();w.items=nextItems;changed();}
   else renderApp();
  }
  else if(a==='move-item-row'){
   const w=state.widgets.find(w=>w.id===selected),r=w&&findWidgetType(w.type)?.renderer;
   if(!w||!STRUCTURED_RENDERERS.includes(r))return;
   const idx=Number(el.dataset.index),to=idx+Number(el.dataset.delta);
   const rows=clone(getStructuredRows(w,r));
   if(idx<0||to<0||to>=rows.length)return;
   [rows[idx],rows[to]]=[rows[to],rows[idx]];
   const nextItems=serializeStructuredItems(r,rows);
   itemDraft={id:w.id,renderer:r,rows};
   if(nextItems!==w.items){snapshot();w.items=nextItems;changed();}
   else renderApp();
  }
  else if(a==='cycle-list-check'){
   const w=state.widgets.find(w=>w.id===selected),r=w&&findWidgetType(w.type)?.renderer;
   if(!w||r!=='list')return;
   const idx=Number(el.dataset.index),rows=clone(getStructuredRows(w,'list'));
   if(!rows[idx])return;
   const order={none:'todo',todo:'done',done:'none'};
   rows[idx].check=order[rows[idx].check]||'todo';
   const nextItems=serializeStructuredItems('list',rows);
   itemDraft={id:w.id,renderer:'list',rows};
   if(nextItems!==w.items){snapshot();w.items=nextItems;changed();}
   else renderApp();
  }
  else if(a==='resize-widget'||a==='nudge-widget'){
   const w=state.widgets.find(w=>w.id===selected);if(!w)return;
   const candidate={...w};
   if(a==='resize-widget'){const prop=el.dataset.propName;candidate[prop]+=Number(el.dataset.delta);if(candidate[prop]<2||candidate[prop]>(prop==='w'?12:8))return;}
   else{candidate.x+=Number(el.dataset.dx);candidate.y+=Number(el.dataset.dy);}
   if(!canPlace(candidate,w.id)){toast('Bu alanda başka bir widget var.',true);return;}
   snapshot();Object.assign(w,candidate);changed();
  }
  else if(a==='toggle-theme'){snapshot();state.settings.theme=state.settings.theme==='light'?'dark':'light';changed();}
  else if(a==='templates'){
   modal('Yerleşim seç',`<div class="template-options">${[['classic','Klasik pano','table'],['schedule','Geniş derslik planı','layers'],['empty','Boş pano','plus']].map(([id,label,i])=>`<button type="button" data-action="preset" data-preset="${id}"><span class="template-picture template-${id}">${icon(i,40)}</span><b>${label}</b></button>`).join('')}</div>`,'',true);
  }

  else if(a==='color'){const w=state.widgets.find(w=>w.id===selected);if(w){snapshot();w.color=el.dataset.color;changed();}}
  else if(a==='widget-speed'){const w=state.widgets.find(w=>w.id===selected);if(w){snapshot();w.interval=Number(el.dataset.interval);changed();}}
  else if(a==='delete-widget'){if(!state.widgets.some(w=>w.id===selected))return;snapshot();state.widgets=state.widgets.filter(w=>w.id!==selected);selected=null;clearItemDraft();changed();toast('Widget kaldırıldı. Geri al ile geri getirebilirsiniz.');}
  else if(a==='duplicate-widget'){const found=state.widgets.find(w=>w.id===selected);if(!found)return;const w=clone(found),pos=freePlace(w);if(!pos){toast('Çoğaltmak için panoda yeterli boş alan yok.',true);return;}snapshot();Object.assign(w,pos,{id:uid()});state.widgets.push(w);selected=w.id;clearItemDraft();changed();}
  else if(a==='undo'&&history.length){future.push(clone(state));state=history.pop();selected=null;clearItemDraft();changed();}
  else if(a==='redo'&&future.length){history.push(clone(state));state=future.pop();selected=null;clearItemDraft();changed();}
  else if(a==='preset')confirmAction('Yerleşimi değiştir', 'Mevcut widget yerleşimi değişecek. Derslik kayıtları ve içerikler korunur.', 'apply-preset',`data-preset="${el.dataset.preset}"`);
  else if(a==='apply-preset'){
   snapshot();
   const preset=el.dataset.preset,current=activePage().id;
   const widgets=preset==='empty'?[]:harmonizeThemeWidgets(widgetsOnPage(initialState(),preset==='schedule'?'details':'main'),state.settings.accent,'#247b64');
   const previous=new Set(pageWidgets().map(w=>w.id));
   state.widgets=state.widgets.filter(w=>!previous.has(w.id)).concat(widgets.map(w=>({...w,id:uid(),page:current})));
   selected=null;clearItemDraft();closeModal();changed();
  }
  else if(a==='preview'){modal('TV önizleme · Taslak',`<div class="preview-board"><div class="board-host" data-board-host>${boardHTML(previewState())}</div></div><p class="field-help">Bu önizleme taslağı gösterir. TV ekranına yansıtmak için Yayınla’ya basın.</p>`,button('open-display','Yayındaki TV ekranını aç','external','btn-white')+button('publish','Yayınla','arrow','btn-primary'),true);fitBoards();}
  else if(a==='open-display'){window.open(api.demo?'/?demo=1#display':'/display','_blank','noopener');}
  else if(a==='publish'){
   const origHTML=el.innerHTML;el.disabled=true;el.innerHTML=icon('clock',17)+' Yayınlanıyor…';
   if(!(await persist())){el.disabled=false;el.innerHTML=origHTML;return;}
   try{lastPublished=await api.publish();state.publishedAt=lastPublished;closeModal();renderApp();toast('Pano yayınlandı. TV en geç 5 saniye içinde güncellenecek.');}
   catch(pubErr){el.disabled=false;el.innerHTML=origHTML;toast(pubErr.message,true);}
  }else if(a==='day'){filterDay=el.dataset.day;filterDate='';renderApp();}
  else if(a==='clear-date'){filterDate='';renderApp();}
  else if(a==='add-row')rowModal();else if(a==='edit-row')rowModal(el.dataset.id);
  else if(a==='delete-row'){snapshot();state[view]=state[view].filter(r=>r.id!==el.dataset.id);changed();toast('Kayıt silindi.');}
  else if(a==='template'){downloadTemplate(view);}
  else if(a==='import'){modalData={kind:view};modal('Tabloyu içe aktar',`<div class="import-steps"><span class="active">1. Dosya seç</span><i></i><span>2. Kontrol et</span><i></i><span>3. Aktar</span></div><label class="file-drop">${icon('upload',40)}<b>Excel veya CSV dosyanızı seçin</b><span>.xlsx, .csv · en fazla 8 MB · 10.000 satır</span><input id="table-upload" type="file" accept=".xlsx,.csv" hidden></label><p class="field-help">${view==='classrooms'?'Hem okulunuzun haftalık derslik matrisi (ALAN, SINIF, PAZARTESİ…CUMA / 1…10) hem de satır tabanlı şablon doğrudan tanınır.':'Hem tarihli nöbet matrisi (TARİH, GÜN, görev yerleri…) hem de satır tabanlı şablon doğrudan tanınır.'}</p>`);}
  else if(a==='confirm-import'){
   const {kind,result}=modalData,mode=modalRoot.querySelector('[name="import-mode"]').value,rows=mode==='replace'?result.rows:[...state[kind],...result.rows];const check=dataValidation(rows,kind);
   if(check.errors.length){toast(check.errors[0].message+' Var olan kayıtlarla çakışıyor olabilir.',true);return;}
   snapshot();state[kind]=rows;filterDate='';filterPeriod='';closeModal();changed();
   const maxP=kind==='classrooms'?Math.max(0,...rows.map(r=>Number(r.ders)||0)):0;
   if(kind==='classrooms'&&maxP>state.settings.periods.length){
    toast(`${result.rows.length} kayıt aktarıldı. Tabloda ${maxP}. derse kadar kayıt var; Ayarlar’dan ${maxP} ders saatini seçmeyi unutmayın.`);
   }else{
    toast(`${result.rows.length} kayıt taslağa aktarıldı. TV’ye yansıtmak için yayınlayın.`);
   }
  }else if(a==='add-announcement')announcementModal();else if(a==='edit-announcement')announcementModal(el.dataset.id);
  else if(a==='delete-announcement'){snapshot();state.announcements=state.announcements.filter(a=>a.id!==el.dataset.id);changed();}
  else if(a==='delete-media'){
   const inUse=state.widgets.some(w=>w.media.includes(el.dataset.id))||state.settings.logo===state.media.find(m=>m.id===el.dataset.id)?.url;if(inUse){toast('Önce bu medyayı widget veya okul logosundan kaldırın.',true);return;}
   snapshot();state.media=state.media.filter(m=>m.id!==el.dataset.id);changed();toast('Medya taslak kütüphanesinden kaldırıldı. Yayındaki dosya korunur.');
  }else if(a==='remove-logo'){syncSettingsFormToDraft();snapshot();state.settings.logo='';changed();}
  else if(a==='apply-period-preset'){
   const preset=PERIOD_PRESETS.find(p=>p.count===Number(el.dataset.count));if(!preset)return;
   syncSettingsFormToDraft();snapshot();state.settings.periods=clone(preset.periods);
   for(const w of state.widgets)if(Number(w.period)>state.settings.periods.length)w.period=0;
   changed();toast(`${preset.count} ders saati şablonu uygulandı.`);
  }
  else if(a==='add-period'){
   syncSettingsFormToDraft();
   if(state.settings.periods.length>=12){toast('En fazla 12 ders saati tanımlanabilir.',true);return;}
   snapshot();state.settings.periods.push(nextPeriodSlot(state.settings.periods));changed();
  }
  else if(a==='remove-period'){
   syncSettingsFormToDraft();
   if(state.settings.periods.length<=1){toast('En az 1 ders saati bulunmalıdır.',true);return;}
   const idx=Number(el.dataset.index);snapshot();state.settings.periods.splice(idx,1);
   for(const w of state.widgets)if(Number(w.period)>state.settings.periods.length)w.period=0;
   changed();
  }
  else if(a==='settings-accent'){
   const color=el.dataset.color;
   const inp=document.querySelector('#settings-accent-input');if(inp)inp.value=color;
   const hex=document.querySelector('[data-settings-accent-hex]');if(hex)hex.textContent=color.toUpperCase();
   document.querySelectorAll('[data-action="settings-accent"]').forEach(btn=>{
    const on=btn.dataset.color===color;btn.classList.toggle('active',on);btn.setAttribute('aria-pressed',String(on));
   });
   applyThemeColor(color);
  }
  else if(a==='open-wizard'){syncSettingsFormToDraft();wizard=createWizardState({existingState:state,addresses:serverStatus?.addresses||[],port:serverStatus?.port||location.port});renderWizard(true);}
  else if(a==='dismiss-update-banner'){updateBannerDismissed=true;refreshUpdateUI();}
  else if(a==='check-update'){
   if(updateBusy||api.demo)return;
   updateBusy=true;refreshUpdateUI();
   try{
    updateInfo=await api.updateCheck();
    updateBannerDismissed=false;
    toast(updateInfo.updateAvailable?`Yeni güncelleme bulundu (${updateInfo.remoteShort}).`:updateInfo.error?updateInfo.error:'Yazılımınız güncel.',!!updateInfo.error);
   }finally{updateBusy=false;refreshUpdateUI();}
  }
  else if(a==='prompt-update'){
   if(!updateInfo?.updateAvailable||updateBusy||api.demo)return;
   modal('Yazılım güncellemesini onayla',`<div class="update-confirm-box"><p><b>${esc(updateInfo.repo)}</b> (${esc(updateInfo.branch)}) kaynağındaki <b>${esc(updateInfo.remoteShort)}</b> sürümü yüklenecek.</p><p class="update-confirm-msg">${esc(updateInfo.remoteMessage||'')}</p><label class="update-force-check"><input type="checkbox" id="update-force-flag" ${updateInfo?.dirty?'checked':''}><span>Yerel dosya değişikliklerini görmezden gel (zorla güncelle)</span></label><div class="info-box">${icon('check',18)}<p>Okul verileriniz (<code>data/</code> klasöründeki pano düzeni, derslik/nöbet kayıtları, duyurular, medya dosyaları, yönetici şifresi ve <code>.env</code> dosyası) korunur. Güncelleme tamamlanınca sunucu otomatik yeniden başlatılır.</p></div></div>`,button('close-modal','Vazgeç','','btn-white')+button('apply-update','Evet, güncelle ve yeniden başlat','upload','btn-primary'));
  }
  else if(a==='prompt-force-update'){
   if(updateBusy||api.demo||updateInfo?.writable===false)return;
   modal('Zorla güncellemeyi onayla',`<div class="update-confirm-box"><p><b>${esc(updateInfo?.repo||'Refedev/okulpano')}</b> (${esc(updateInfo?.branch||'main')}) dalındaki en güncel sürüme zorla eşitlenecek.</p><div class="update-dirty-note">${icon('alert',18)}<span>Takip edilen ve sonradan eklenen kod/dosya değişiklikleri silinip uzak sürümle değiştirilecek.</span></div><div class="info-box">${icon('check',18)}<p><code>data/</code> klasöründeki veritabanı, medya dosyaları, yönetici şifreniz ve <code>.env</code> ayar dosyanız korunur. Güncelleme tamamlanınca sunucu otomatik yeniden başlatılır.</p></div></div>`,button('close-modal','Vazgeç','','btn-white')+button('apply-update','Evet, zorla güncelle ve yeniden başlat','upload','btn-primary','data-force="true"'));
  }
  else if(a==='apply-update'){
   if(updateBusy||api.demo)return;
   const force=el.dataset.force==='true'||Boolean(document.querySelector('#update-force-flag')?.checked);
   updateBusy=true;
   modal('Yazılım güncelleniyor',`<div class="update-progress">${icon('clock',28)}<div><h3 id="update-progress-title">${force?'Zorla güncelleme':'Güncelleme'} indiriliyor ve doğrulanıyor…</h3><p id="update-progress-note">Lütfen bu pencereyi kapatmayın. Pano verileriniz ve .env ayarlarınız korunur.</p></div></div>`,'',false,true);
   try{
    const res=await api.updateApply(force?'':(updateInfo?.remoteCommit||''),force);
    const titleEl=document.querySelector('#update-progress-title');
    const noteEl=document.querySelector('#update-progress-note');
    if(titleEl)titleEl.textContent='Güncelleme tamamlandı!';
    if(noteEl)noteEl.textContent='Sunucu yeniden başlatılıyor, sayfa birkaç saniye içinde otomatik yenilenecek…';
    let sawDrop=false;
    for(let attempt=0;attempt<45;attempt++){
     await new Promise(r=>setTimeout(r,1500));
     try{
      const ping=await fetch('/api/status',{cache:'no-store',credentials:'same-origin'});
      if(ping.ok){
       const info=await ping.json();
       if((info.bootId&&res.bootId&&info.bootId!==res.bootId)||sawDrop){
        modalLocked=false;location.reload();return;
       }
      }
     }catch{sawDrop=true;}
    }
    modalLocked=false;
    modal('Yeniden başlatma bekleniyor',`<p class="confirm-text">Güncelleme uygulandı ancak sunucu henüz yanıt vermedi. Sayfayı elle yenileyebilirsiniz.</p>`,button('close-modal','Kapat','','btn-white')+button('reload-page','Sayfayı yenile','arrow','btn-primary'));
   }catch(err){
    updateBusy=false;modalLocked=false;
    const errActions=button('close-modal','Kapat','','btn-white')+(!force&&updateInfo?.writable!==false?button('prompt-force-update','Zorla güncelle','undo','btn-danger-soft'):'');
    modal('Güncelleme tamamlanamadı',`<div class="update-error-note">${icon('alert',18)}<span>${esc(err.message)}</span></div><p class="field-help">Mevcut sürümünüz ve okul verileriniz korundu.</p>`,errActions);
    loadUpdateStatus();
   }
  }
  else if(a==='reload-page'){location.reload();}
  else if(a==='export')download('okulpano-yedek-'+dateKey()+'.json',JSON.stringify({format:'okulpano',version:1,state},null,2));
  else if(a==='apply-restore'){snapshot();state=withPages(modalData.state);closeModal();selected=null;clearItemDraft();changed();toast('Yedek taslağa geri yüklendi.');}
  else if(a==='change-password')modal('Yönetici şifresi',`<form id="password-form">${field('Mevcut şifre',input('current','','password','required autocomplete="current-password"'))}${field('Yeni şifre',input('password','','password','required minlength="6" autocomplete="new-password"'))}${field('Yeni şifre (tekrar)',input('confirm','','password','required minlength="6" autocomplete="new-password"'))}<button class="btn btn-primary full" type="submit">Şifreyi değiştir</button></form>`);
  else if(a==='logout'){await api.request('logout',{});location.reload();}
  else if(a==='auth-toggle-pass'){showAuthPass=!showAuthPass;const inp=document.querySelector('#auth-form input[name="password"]');if(inp){inp.type=showAuthPass?'text':'password';inp.focus();}el.innerHTML=icon(showAuthPass?'eyeOff':'eye',18);el.setAttribute('aria-label',showAuthPass?'Şifreyi gizle':'Şifreyi göster');}
  else if(a==='wizard-toggle-pass'&&wizard){wizard.showPassword=!wizard.showPassword;renderWizard();}
  else if(a==='wizard-choice'&&wizard){wizard[el.dataset.field]=el.dataset.value;wizard.error='';renderWizard();}
  else if(a==='wizard-accent'&&wizard){wizard.accent=el.dataset.color;wizard.error='';renderWizard();}
  else if(a==='wizard-remove-logo'&&wizard){if(wizard.logoPreviewUrl){URL.revokeObjectURL(wizard.logoPreviewUrl);wizard.logoPreviewUrl='';}wizard.logoFile=null;wizard.removeLogo=true;renderWizard();}
  else if(a==='wizard-period-preset'&&wizard){
   const preset=PERIOD_PRESETS.find(p=>p.count===Number(el.dataset.count));if(!preset)return;
   wizard.periods=clone(preset.periods);wizard.error='';renderWizard();
  }
  else if(a==='wizard-add-period'&&wizard){
   if(wizard.periods.length>=12)return;
   wizard.periods.push(nextPeriodSlot(wizard.periods));wizard.error='';renderWizard();
  }
  else if(a==='wizard-remove-period'&&wizard){
   if(wizard.periods.length<=1)return;
   wizard.periods.splice(Number(el.dataset.index),1);wizard.error='';renderWizard();
  }
  else if(a==='wizard-template'){downloadTemplate(el.dataset.kind);}
  else if(a==='wizard-clear-import'&&wizard){wizard[el.dataset.kind]=null;wizard.error='';renderWizard();}
  else if(a==='wizard-next'&&wizard){
   const err=validateWizardStep(wizard,wizard.steps[wizard.step].id);
   if(err){wizard.error=err;renderWizard(true);toast(err,true);return;}
   wizard.error='';wizard.step=Math.min(wizard.steps.length-1,wizard.step+1);wizard.maxStep=Math.max(wizard.maxStep,wizard.step);renderWizard(true);
  }
  else if(a==='wizard-skip'&&wizard){
   wizard.error='';wizard.step=Math.min(wizard.steps.length-1,wizard.step+1);wizard.maxStep=Math.max(wizard.maxStep,wizard.step);renderWizard(true);
  }
  else if(a==='wizard-prev'&&wizard){wizard.error='';wizard.step=Math.max(0,wizard.step-1);renderWizard();}
  else if(a==='wizard-goto'&&wizard){
   const target=Number(el.dataset.step);if(target>wizard.maxStep||target===wizard.step)return;
   if(target>wizard.step){
    for(let i=wizard.step;i<target;i++){
     const err=validateWizardStep(wizard,wizard.steps[i].id);
     if(err){wizard.step=i;wizard.error=err;renderWizard(true);toast(err,true);return;}
    }
   }
   wizard.error='';wizard.step=target;renderWizard();
  }
  else if(a==='wizard-cancel'&&wizard&&wizard.mode==='reconfigure'){cleanupWizard();renderApp();}
  else if(a==='wizard-finish'&&wizard){await finishWizard();}
  else if(a==='help')modal('Pano nasıl çalışır?',`<div class="help-list"><div><span>01</span><section><h3>İçeriğinizi hazırlayın</h3><p>Derslik planını ve nöbet tablosunu CSV / Excel olarak yükleyin. Yüklemeden önce hataları kontrol edin.</p></section></div><div><span>02</span><section><h3>Panonuzu tasarlayın</h3><p>Widget’ı seçin. İçerik veya Görünüm sekmesinden düzenleyin. Artı/eksi ile boyutlandırabilir, oklarla taşıyabilirsiniz.</p></section></div><div><span>03</span><section><h3>Okulunuzla paylaşın</h3><p>Yayınla düğmesi taslağı TV’ye gönderir. Raspberry Pi’de Chromium’u <code>http://localhost:8080/display</code> adresinde kiosk modunda açın.</p></section></div></div><div class="info-box"><p>${api.demo?'Bu önizleme örnek verilerle çalışır ve yalnızca bu tarayıcıya kaydeder. Asıl Python sunucusu SQLite ile kalıcı kayıt, şifre korumalı yönetici girişi ve cihazlar arasında yayın sunar.':'Sunucu internetsiz çalışır. Fotoğraf ve videolar Pi üzerinde saklanır. Başka bilgisayardan Pi’nin yerel IP adresini kullanarak /admin sayfasına erişebilirsiniz.'}</p></div>`);
 }catch(err){toast(err.message,true);el.disabled=false;}
});
async function finishWizard(){
 if(!wizard||wizard.busy)return;
 const invalid=validateWizardAll(wizard);
 if(invalid){wizard.step=invalid.stepIndex;wizard.error=invalid.error;renderWizard(true);toast(invalid.error,true);return;}
 wizard.busy=true;wizard.error='';renderWizard();
 try{
  if(wizard.mode==='initial'){
   const harmonizeOnSetup=wizard.layout==='classic'&&wizard.accent.toLowerCase()!=='#247b64';
   const payload={
    password:wizard.password,
    settings:{school:wizard.school.trim(),subtitle:wizard.subtitle.trim(),ticker:wizard.ticker,ratio:wizard.ratio,theme:wizard.theme,accent:wizard.accent,periods:wizard.periods},
    layout:wizard.layout,
    dataMode:wizard.dataMode,
    publish:wizard.publish&&!wizard.logoFile&&!harmonizeOnSetup
   };
   if(wizard.classrooms?.rows?.length)payload.classrooms=wizard.classrooms.rows;
   if(wizard.duty?.rows?.length)payload.duty=wizard.duty.rows;
   if(wizard.announcement?.title?.trim()||wizard.announcement?.text?.trim()){
    payload.announcement={title:wizard.announcement.title.trim(),text:wizard.announcement.text.trim(),tag:wizard.announcement.tag.trim()||'DUYURU',date:'',end:''};
   }
   await api.request('setup',payload);
   let loaded=withPages(await api.load());
   let needSave=false;
   if(harmonizeOnSetup){harmonizeThemeWidgets(loaded.widgets,wizard.accent,'#247b64');needSave=true;}
   if(wizard.logoFile){
    try{const m=await api.upload(wizard.logoFile);loaded.media.push(m);loaded.settings.logo=m.url;needSave=true;}
    catch(logoErr){toast('Logo yüklenemedi: '+logoErr.message+' (Ayarlardan ekleyebilirsiniz.)',true);}
   }
   if(needSave)await api.save(loaded);
   if(wizard.publish&&(wizard.logoFile||harmonizeOnSetup))loaded.publishedAt=await api.publish();
   cleanupWizard();
   if(/^\/setup\/?$/.test(location.pathname))history.replaceState(null,'','/admin');
   state=loaded;lastPublished=state.publishedAt;view='designer';selected=null;clearItemDraft();history=[];future=[];
   renderApp();toast('Kurulum tamamlandı! Okul panonuz hazır.');
   loadUpdateStatus();
  }else{
   snapshot();
   let uploadedLogo=null;
   if(wizard.logoFile)uploadedLogo=await api.upload(wizard.logoFile);
   const prevAccent=state.settings.accent;
   state.settings={...state.settings,school:wizard.school.trim(),subtitle:wizard.subtitle.trim(),ticker:wizard.ticker,ratio:wizard.ratio,theme:wizard.theme,accent:wizard.accent,periods:clone(wizard.periods)};
   if(uploadedLogo){state.media.push(uploadedLogo);state.settings.logo=uploadedLogo.url;}
   else if(wizard.removeLogo){state.settings.logo='';}
   if(wizard.layout==='classic'){
    const def=initialState();state.pages=def.pages;state.widgets=def.widgets;
   }else if(wizard.layout==='schedule'){
    const def=initialState();state.pages=[{id:'main',title:'Derslikler ve nöbet'}];state.widgets=widgetsOnPage(def,'details').map(w=>({...w,id:uid(),page:'main'}));
   }else if(wizard.layout==='empty'){
    state.pages=[{id:'main',title:'Günlük pano'}];state.widgets=[];
   }
   if(wizard.accent.toLowerCase()!==String(prevAccent||'').toLowerCase()||wizard.layout==='classic'){
    harmonizeThemeWidgets(state.widgets,wizard.accent,prevAccent);
   }
   for(const w of state.widgets)if(Number(w.period)>state.settings.periods.length)w.period=0;
   if(wizard.dataMode==='clean'){
    state.classrooms=[];state.duty=[];state.announcements=[];
   }else if(wizard.dataMode==='sample'){
    const def=initialState();state.classrooms=def.classrooms;state.duty=def.duty;state.announcements=def.announcements;
   }
   for(const kind of ['classrooms','duty']){
    if(!wizard[kind]?.rows?.length)continue;
    const replace=wizard.dataMode!=='keep'||wizard.importMode==='replace';
    const rows=replace?clone(wizard[kind].rows):[...state[kind],...clone(wizard[kind].rows)];
    if(!replace){const check=dataValidation(rows,kind);if(check.errors.length)throw new Error(check.errors[0].message);}
    state[kind]=rows;
   }
   if(wizard.announcement?.title?.trim()&&wizard.announcement?.text?.trim()){
    state.announcements.unshift({id:uid(),title:wizard.announcement.title.trim(),text:wizard.announcement.text.trim(),tag:wizard.announcement.tag.trim()||'DUYURU',date:'',end:'',featured:true});
   }
   pageId=state.pages[0].id;selected=null;
   const ok=await persist();
   if(!ok){state=history.pop()||state;wizard.busy=false;wizard.error='Değişiklikler kaydedilemedi.';renderWizard();return;}
   if(wizard.publish){lastPublished=await api.publish();state.publishedAt=lastPublished;}
   cleanupWizard();view='designer';clearItemDraft();renderApp();toast('Kurulum ayarları güncellendi.');
  }
 }catch(err){
  if(wizard.mode==='reconfigure'&&history.length)state=history.pop();
  wizard.busy=false;wizard.error=err.message;renderWizard();toast(err.message,true);
 }
}
function handleWizardLogoFile(file){
 if(!wizard||!file)return;
 if(file.type&&!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)){toast('Logo PNG, JPG, WebP veya GIF dosyası olmalıdır.',true);return;}
 const maxBytes=api.demo?3*1024*1024:25*1024*1024;
 if(file.size>maxBytes){toast(`Logo en fazla ${api.demo?3:25} MB olabilir.`,true);return;}
 if(wizard.logoPreviewUrl)URL.revokeObjectURL(wizard.logoPreviewUrl);
 wizard.logoFile=file;wizard.removeLogo=false;wizard.logoPreviewUrl=URL.createObjectURL(file);wizard.error='';renderWizard();
}
document.addEventListener('change',async e=>{
 const el=e.target;
 try{
  if(wizard){
   if(el.matches('[data-wizard-field]')){
    const f=el.dataset.wizardField;
    if(f==='publish')wizard.publish=el.checked;
    else if(f==='importMode')wizard.importMode=el.value;
    else if(f==='accent'){wizard.accent=el.value;renderWizard();}
    return;
   }
   if(el.matches('[data-wizard-period]')){
    wizard.periods[Number(el.dataset.wizardPeriod)][Number(el.dataset.col)]=el.value;
    wizard.error='';
    const hint=document.querySelector('[data-period-hint]');
    if(hint){const err=validatePeriods(wizard.periods);hint.className='setup-period-status '+(err?'bad':'ok');hint.textContent=err||`${wizard.periods.length} ders saati hazır (${wizard.periods[0][0]} – ${wizard.periods[wizard.periods.length-1][1]})`;}
    return;
   }
   if(el.id==='wizard-logo-upload'&&el.files[0]){handleWizardLogoFile(el.files[0]);el.value='';return;}
   if(el.matches('[data-wizard-import]')&&el.files[0]){
    const kind=el.dataset.wizardImport,file=el.files[0];
    toast(file.name+' kontrol ediliyor…');
    const result=wizard.mode==='initial'?await api.setupImport(file,kind):await api.import(file,kind);
    wizard[kind]={fileName:file.name,rows:result.rows,errors:result.errors};wizard.error='';el.value='';renderWizard();
    toast(result.errors.length?`${result.errors.length} satırda hata bulundu.`:`${result.rows.length} kayıt doğrulandı.`);
    return;
   }
  }
  if(el.matches('[data-row-field]')){
   const firstEdit=el.dataset.editing==='true';
   delete el.dataset.editing;
   const w=state.widgets.find(w=>w.id===selected),r=w&&findWidgetType(w.type)?.renderer;
   if(!w||!STRUCTURED_RENDERERS.includes(r))return;
   const idx=Number(el.dataset.index),fieldName=el.dataset.rowField;
   const rows=clone(getStructuredRows(w,r));
   if(!rows[idx]||rows[idx][fieldName]===el.value)return;
   rows[idx][fieldName]=el.value;
   const serialized=serializeStructuredItems(r,rows);
   if(serialized.length>10000){toast('İçerik en fazla 10.000 karakter olabilir.',true);renderApp();return;}
   if(!firstEdit&&serialized!==w.items)snapshot();
   itemDraft={id:w.id,renderer:r,rows};
   if(serialized!==w.items){
    w.items=serialized;changed({render:false});
    document.querySelector('[data-action="undo"]')?.removeAttribute('disabled');
    refreshWidgetPreview(w);
   }
   return;
  }
  if(el.matches('[data-prop]')){
   if(el.dataset.editing==='true'){delete el.dataset.editing;return;}
   const w=state.widgets.find(w=>w.id===selected);if(!w)return;
   const isNumeric=el.type==='number'||el.name==='period';
   const value=isNumeric?Number(el.value):el.value;
   if(isNumeric){
    const bounds={w:[2,12],h:[2,8],limit:[1,12],interval:[3,120],period:[0,12]}[el.name];
    if(!Number.isInteger(value)||(bounds&&(value<bounds[0]||value>bounds[1]))){
     toast(bounds?`Değer ${bounds[0]}–${bounds[1]} arasında tam sayı olmalı.`:'Geçerli bir tam sayı girin.',true);renderApp();return;
    }
   }
   if(el.name==='scroll'&&!['page','smooth'].includes(value)){renderApp();return;}
   if(['w','h'].includes(el.name)&&!canPlace({...w,[el.name]:value},w.id)){toast('Bu boyut başka bir widget ile çakışıyor veya pano dışına taşıyor.',true);renderApp();return;}
   snapshot();
   if(el.name==='interval'&&LIST_RENDERERS.includes(findWidgetType(w.type)?.renderer)&&!w.scroll)w.scroll='page';
   w[el.name]=value;changed();
  }else if(el.id==='board-page'){pageId=el.value;selected=null;clearItemDraft();renderApp();}
  else if(el.matches('[data-media-select]')){const w=state.widgets.find(w=>w.id===selected);if(!w)return;snapshot();w.media=el.checked?(w.type==='slideshow'?[...w.media,el.dataset.mediaSelect]:[el.dataset.mediaSelect]):w.media.filter(id=>id!==el.dataset.mediaSelect);changed();}
  else if(el.id==='weekend-day'&&el.value){filterDay=el.value;filterDate='';renderApp();}
  else if(el.id==='saved-date'){filterDate=el.value;renderApp();}
  else if(el.id==='filter-period'){filterPeriod=el.value;renderApp();}
  else if(el.id==='filter-date'){filterDate=el.value;renderApp();}
  else if(el.id==='table-upload'&&el.files[0]){
   const kind=modalData.kind,file=el.files[0];modal('Tablo okunuyor',`<div class="empty-state">${icon('clock',32)}<p>Dosya kontrol ediliyor…</p></div>`);
   const result=await api.import(file,kind);modalData={kind,result};
   const fmtTag=result.format==='duty_matrix'?'<span class="format-pill">Tarihli nöbet matrisi algılandı</span>':result.format==='classroom_grid'?'<span class="format-pill">Haftalık derslik matrisi algılandı</span>':'';
   modal('Yükleme önizlemesi',`<div class="import-summary"><span class="${result.errors.length?'warn':'success'}">${icon(result.errors.length?'alert':'check',26)}</span><div><h3>${result.rows.length} geçerli kayıt bulundu</h3><p>${esc(file.name)} · ${result.errors.length} hata</p>${fmtTag}</div></div>${result.errors.length?`<div class="import-errors">${result.errors.slice(0,20).map(er=>`<p><b>Satır ${er.row}:</b> ${esc(er.message)}</p>`).join('')}</div><p class="field-help">Hatalı dosyalar kısmen aktarılmaz. Tüm hataları düzeltip tekrar yükleyin.</p>`:`<div class="import-preview"><table><thead><tr>${(kind==='classrooms'?['Sınıf','Ders','Derslik','Alan','Gün / tarih']:['Öğretmen','Yer','Gün / tarih']).map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${result.rows.slice(0,8).map(r=>`<tr>${kind==='classrooms'?`<td>${esc(r.sinif)}</td><td>${r.ders}</td><td>${esc(r.derslik)}</td><td>${esc(r.ogretmen||'—')}</td>`:`<td>${esc(r.ad)}</td><td>${esc(r.yer)}</td>`}<td>${esc(r.tarih||r.gun)}</td></tr>`).join('')}</tbody></table></div>${field('Aktarma yöntemi',select('import-mode','replace',[['replace','Bu tablodaki tüm kayıtların yerine koy (önerilen)'],['append','Var olan kayıtlara ekle']]))}`}`,button('close-modal','Vazgeç','','btn-white')+button('confirm-import','Taslağa aktar','check','btn-primary',result.errors.length||!result.rows.length?'disabled':''),true);
  }else if(el.id==='media-upload'){await uploadFiles(el.files);el.value='';}
  else if(el.id==='logo-upload'&&el.files[0]){
   const file=el.files[0];
   if(file.type&&!file.type.startsWith('image/')){el.value='';toast('Logo yalnızca görsel dosyası (PNG, JPG, WebP, GIF) olabilir.',true);return;}
   syncSettingsFormToDraft();
   const m=await api.upload(file);el.value='';
   if(!m.type?.startsWith('image/')){toast('Logo yalnızca görsel dosyası olabilir.',true);return;}
   snapshot();state.media.push(m);state.settings.logo=m.url;changed();toast('Logo güncellendi.');
  }
  else if(el.id==='restore-upload'&&el.files[0]){
   const file=el.files[0];el.value='';
   if(file.size>15*1024*1024)throw new Error('Yedek en fazla 15 MB olabilir.');const b=JSON.parse(await file.text());if(b.format!=='okulpano'||b.version!==1||!b.state?.settings||!Array.isArray(b.state.widgets)||!Array.isArray(b.state.classrooms)||!Array.isArray(b.state.duty)||!Array.isArray(b.state.media)||!Array.isArray(b.state.announcements))throw new Error('Geçerli bir OkulPano yedeği seçin.');
   b.state.settings.subtitle??='';
   // The server performs full validation before persisting restored content.
   for(const kind of ['classrooms','duty']){const c=dataValidation(b.state[kind],kind);if(c.errors.length)throw new Error('Yedekte geçersiz '+kind+' kaydı var.');}
   modalData={state:b.state};confirmAction('Yedeği geri yükle','Mevcut taslak bu yedekteki içerikle değişecek. Medya dosyalarının aynı Pi üzerinde bulunması gerekir.','apply-restore');
  }
 }catch(err){toast(err.message,true);if(el.id==='table-upload')closeModal();}
});
document.addEventListener('input',e=>{
 if(wizard&&e.target.matches('[data-wizard-field]')){
  const el=e.target,f=el.dataset.wizardField;
  if(f==='ann.title')wizard.announcement.title=el.value;
  else if(f==='ann.tag')wizard.announcement.tag=el.value;
  else if(f==='ann.text')wizard.announcement.text=el.value;
  else if(f!=='publish')wizard[f]=el.value;
  if(f==='school'){const s=document.querySelector('[data-preview-school]');if(s)s.textContent=el.value.trim()||'Okulunuzun adı burada görünecek';}
  if(f==='subtitle'){const sub=document.querySelector('[data-preview-subtitle]');if(sub){const v=el.value.trim();sub.textContent=v;sub.hidden=!v;}}
  if(f==='accent'){
   applyThemeColor(el.value);
   const hexEl=document.querySelector('[data-wizard-accent-hex]');if(hexEl)hexEl.textContent=el.value.toUpperCase();
   const preview=document.querySelector('.setup-board-preview');
   if(preview)for(const [k,v] of Object.entries(themeVars(el.value)))preview.style.setProperty(k,v);
   document.querySelectorAll('[data-action="wizard-accent"]').forEach(btn=>{
    const on=btn.dataset.color===el.value.toLowerCase();btn.classList.toggle('active',on);btn.setAttribute('aria-pressed',String(on));
   });
  }
  if(f==='password'||f==='passwordConfirm'){
   const hint=document.querySelector('[data-pass-hint]');
   if(hint){
    const len=wizard.password.length,matched=len>=6&&wizard.password===wizard.passwordConfirm;
    hint.className='setup-pass-hint '+(matched?'ok':'');
    hint.innerHTML=`${icon(matched?'check':'lock',15)} <span>${esc(len===0?'En az 6 karakter girin.':len<6?`En az ${6-len} karakter daha girin.`:!wizard.passwordConfirm?'Şifreyi tekrar alanına da yazın.':matched?'Şifreler eşleşti, devam etmeye hazır.':'Şifreler henüz eşleşmiyor.')}</span>`;
   }
  }
  return;
 }
 if(wizard&&e.target.matches('[data-wizard-period]')){
  wizard.periods[Number(e.target.dataset.wizardPeriod)][Number(e.target.dataset.col)]=e.target.value;
  const hint=document.querySelector('[data-period-hint]');
  if(hint){const err=validatePeriods(wizard.periods);hint.className='setup-period-status '+(err?'bad':'ok');hint.textContent=err||`${wizard.periods.length} ders saati hazır (${wizard.periods[0][0]} – ${wizard.periods[wizard.periods.length-1][1]})`;}
  return;
 }
 if(e.target.id==='settings-accent-input'){
  const color=e.target.value;
  applyThemeColor(color);
  const hex=document.querySelector('[data-settings-accent-hex]');if(hex)hex.textContent=color.toUpperCase();
  document.querySelectorAll('[data-action="settings-accent"]').forEach(btn=>{
   const on=btn.dataset.color===color.toLowerCase();btn.classList.toggle('active',on);btn.setAttribute('aria-pressed',String(on));
  });
  return;
 }
 if(e.target.matches('[data-row-field]')){
  const el=e.target,w=state.widgets.find(w=>w.id===selected),r=w&&findWidgetType(w.type)?.renderer;
  if(!w||!STRUCTURED_RENDERERS.includes(r))return;
  const idx=Number(el.dataset.index),fieldName=el.dataset.rowField;
  if(!itemDraft||itemDraft.id!==w.id||itemDraft.renderer!==r)itemDraft={id:w.id,renderer:r,rows:clone(parseStructuredItems(r,w.items))};
  if(!itemDraft.rows[idx])return;
  const nextRows=clone(itemDraft.rows);
  nextRows[idx][fieldName]=el.value;
  const serialized=serializeStructuredItems(r,nextRows);
  if(serialized.length>10000){toast('İçerik en fazla 10.000 karakter olabilir.',true);el.value=itemDraft.rows[idx][fieldName];return;}
  if(el.dataset.editing!=='true'&&serialized!==w.items){snapshot();el.dataset.editing='true';}
  itemDraft.rows[idx][fieldName]=el.value;
  if(serialized!==w.items){
   w.items=serialized;changed({render:false});
   document.querySelector('[data-action="undo"]')?.removeAttribute('disabled');
   refreshWidgetPreview(w);
  }
  if(r==='menu'){
   const total=calcMenuKcalTotal(itemDraft.rows),meta=document.querySelector('[data-menu-kcal-total]');
   if(meta){meta.hidden=!total;meta.textContent=`Toplam: ${total} kcal`;}
  }
  return;
 }
 if(e.target.matches('[data-prop]')&&(e.target.tagName==='TEXTAREA'||e.target.type==='text')){
  const el=e.target,w=state.widgets.find(w=>w.id===selected);if(!w)return;
  if(el.dataset.editing!=='true'){snapshot();el.dataset.editing='true';}
  w[el.name]=el.value;changed({render:false});
  document.querySelector('[data-action="undo"]')?.removeAttribute('disabled');
  refreshWidgetPreview(w);
  return;
 }
 if(!['widget-search','table-search'].includes(e.target.id))return;const id=e.target.id,pos=e.target.selectionStart;query=e.target.value;
 if(id==='widget-search'&&modalRoot.innerHTML){modal('Widget ekle',library(true),'',true);}else renderApp();const input=document.getElementById(id);input?.focus();input?.setSelectionRange(pos,pos);
});
async function uploadFiles(files){for(const file of files){try{toast(file.name+' yükleniyor…');const m=await api.upload(file);snapshot();state.media.push(m);changed();toast('Medya kütüphanesine eklendi.');}catch(e){toast(e.message,true);}}}
document.addEventListener('dragover',e=>{
 const drop=e.target.closest('#media-drop,#wizard-logo-drop');
 if(drop){e.preventDefault();drop.classList.add('over');}
});
document.addEventListener('dragleave',e=>{
 const drop=e.target.closest('#media-drop,#wizard-logo-drop');
 if(drop&&!drop.contains(e.relatedTarget))drop.classList.remove('over');
});
document.addEventListener('drop',async e=>{
 const mediaDrop=e.target.closest('#media-drop');
 if(mediaDrop){e.preventDefault();mediaDrop.classList.remove('over');await uploadFiles(e.dataTransfer.files);return;}
 const logoDrop=e.target.closest('#wizard-logo-drop');
 if(logoDrop&&wizard){e.preventDefault();logoDrop.classList.remove('over');if(e.dataTransfer.files[0])handleWizardLogoFile(e.dataTransfer.files[0]);}
});
document.addEventListener('submit',async e=>{
 e.preventDefault();const form=e.target,data=Object.fromEntries(new FormData(form));
 try{
  if(form.id==='wizard-form'&&wizard){
   if(wizard.step<wizard.steps.length-1){document.querySelector('[data-action="wizard-next"]')?.click();}
   else{await finishWizard();}
   return;
  }else if(form.id==='page-form'){
   const title=data.title.trim();
   if(!title)throw new Error('Sayfa adı boş bırakılamaz.');
   if(form.dataset.rename==='true'){
    const targetPage=state.pages.find(p=>p.id===form.dataset.pageId)||activePage();
    snapshot();targetPage.title=title;
   }else{
    if(state.pages.length>=MAX_PAGES)throw new Error('En fazla 12 sayfa ekleyebilirsiniz.');
    snapshot();pageId=uid();state.pages.push({id:pageId,title});selected=null;clearItemDraft();
   }
   closeModal();changed();
  }else if(form.id==='row-form'){
   const {kind,id}=modalData;
   const r={...Object.fromEntries(Object.entries(data).map(([k,v])=>[k,typeof v==='string'?v.trim():v])),id:id||uid()};
   if(r.tarih)r.gun='';
   if(kind==='classrooms'){
    if(!r.sinif||!r.derslik)throw new Error('Sınıf ve derslik alanları boş bırakılamaz.');
    r.ders=Number(r.ders);
   }else if(!r.ad||!r.yer){
    throw new Error('Öğretmen adı ve görev yeri boş bırakılamaz.');
   }
   const rows=id?state[kind].map(v=>v.id===id?r:v):[...state[kind],r],check=dataValidation(rows,kind);
   if(check.errors.length)throw new Error(check.errors[0].message);
   snapshot();state[kind]=rows;closeModal();changed();toast('Kayıt taslağa kaydedildi.');
  }else if(form.id==='announcement-form'){
   const title=data.title.trim(),text=data.text.trim(),tag=data.tag.trim()||'DUYURU';
   if(!title||!text)throw new Error('Duyuru başlığı ve metni boş bırakılamaz.');
   if(data.date&&data.end&&data.date>data.end)throw new Error('Bitiş tarihi başlangıçtan önce olamaz.');
   snapshot();const id=modalData.id||uid(),existing=state.announcements.find(a=>a.id===id);
   const entry={...data,title,text,tag,id,featured:existing?.featured??false};
   state.announcements=existing?state.announcements.map(a=>a.id===id?entry:a):[entry,...state.announcements];
   closeModal();changed();
  }else if(form.id==='settings-form'){
   const school=data.school.trim(),subtitle=(data.subtitle||'').trim();
   if(!school)throw new Error('Okul adı boş bırakılamaz.');
   const periods=state.settings.periods.map((_,i)=>[data['start-'+i],data['end-'+i]]);
   const periodErr=validatePeriods(periods);if(periodErr)throw new Error(periodErr);
   snapshot();
   const prevAccent=state.settings.accent;
   state.settings.school=school;state.settings.subtitle=subtitle;
   for(const key of ['ticker','ratio','theme','accent'])state.settings[key]=data[key];
   if(String(prevAccent||'').toLowerCase()!==String(data.accent||'').toLowerCase()){
    harmonizeThemeWidgets(state.widgets,data.accent,prevAccent);
   }
   state.settings.periods=periods;
   for(const w of state.widgets)if(Number(w.period)>periods.length)w.period=0;
   changed();toast('Pano ayarları taslağa kaydedildi.');
  }else if(form.id==='update-config-form'){
   const btn=form.querySelector('button[type="submit"]');if(btn)btn.disabled=true;
   updateInfo=await api.updateConfig(data.repo,data.branch);
   updateBannerDismissed=false;
   refreshUpdateUI();
   toast('Güncelleme kaynağı kaydedildi. Güncellemeleri denetleyebilirsiniz.');
  }else if(form.id==='password-form'){
   if(data.password!==data.confirm)throw new Error('Yeni şifreler eşleşmiyor.');
   await api.request('password',{current:data.current,password:data.password});closeModal();toast('Şifre güncellendi. Diğer oturumlar kapatıldı.');
  }
  else if(form.id==='auth-form'){
   const btn=form.querySelector('button[type="submit"]');btn.disabled=true;await api.request(form.dataset.setup==='true'?'setup':'login',data);location.reload();
  }
 }catch(err){toast(err.message,true);const btn=form.querySelector('button[type="submit"]');if(btn)btn.disabled=false;}
});
document.addEventListener('keydown',e=>{
 if(e.key==='Tab'&&modalRoot.innerHTML){const focusable=Array.from(modalRoot.querySelectorAll('button:not(:disabled),input:not([hidden]),select,textarea,a')).filter(x=>x.offsetParent),first=focusable[0],last=focusable.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}return;}
 if(wizard)return;
 if(e.key==='Escape'){if(modalRoot.innerHTML)closeModal();else if(selected){clearItemDraft();selected=null;renderApp();}return;}
 if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
 if(e.target.matches('[role="tab"]')&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();propertyTab=propertyTab==='content'?'appearance':'content';renderApp();document.querySelector(`[role="tab"][data-tab="${propertyTab}"]`)?.focus();return;}
 if(view==='designer'&&selected&&['Delete','Backspace'].includes(e.key)&&!modalRoot.innerHTML){e.preventDefault();document.querySelector('[data-action="delete-widget"]')?.click();return;}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!modalRoot.innerHTML){e.preventDefault();document.querySelector(`[data-action="${e.shiftKey?'redo':'undo'}"]`)?.click();}
 if(view==='designer'&&selected&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
  e.preventDefault();const w=state.widgets.find(w=>w.id===selected);if(!w)return;const candidate={...w,x:w.x+(e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0),y:w.y+(e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0)};if(canPlace(candidate,w.id)){snapshot();Object.assign(w,candidate);changed();}
 }
});
window.addEventListener('beforeunload',e=>{if(dirty||saveError){e.preventDefault();e.returnValue='';}});
window.addEventListener('storage',e=>{if(e.key==='okulpano-demo-v1'&&displayMode)refreshDisplay();});
function authScreen(status){app.innerHTML=`<div class="auth-page"><div class="auth-brand"><img src="/mark.svg" alt=""><b>okulpano</b></div><section class="auth-card"><span class="eyebrow">OKULUNUZUN YAŞAYAN PANOSU</span><h1>${status.configured?'Yeniden hoş geldiniz.':'Güzel bir başlangıç yapalım.'}</h1><p>${status.configured?'Panonuzu yönetmek için şifrenizi girin.':'İlk yönetici şifrenizi belirleyin.'}</p><form id="auth-form" data-setup="${!status.configured}">${field('Yönetici şifresi',`<div class="pass-field">${input('password','','password',`required minlength="${status.configured?1:6}" autocomplete="${status.configured?'current-password':'new-password'}"`)}<button type="button" class="pass-toggle" data-action="auth-toggle-pass" aria-label="Şifreyi göster">${icon(showAuthPass?'eyeOff':'eye',18)}</button></div>`)}<button class="btn btn-primary full" type="submit">${status.configured?'Giriş yap':'Panomu oluştur'} ${icon('arrow',18)}</button></form><a class="auth-display" href="/display">${icon('monitor',18)} TV ekranına git</a></section><small>Yerel ağınızda. Okulunuz için.</small></div>`;}
function mountDisplay(){
 if(app.querySelector('.display-surface'))return;
 app.innerHTML=`<div class="display-surface"><div class="board-host" data-board-host>
  <div class="rotation-bar" aria-hidden="true"><div class="rotation-fill"></div><i></i><i></i><i></i></div>
 </div></div>`;
}

function paintProgress(frame,force=false){
 if(!force&&frame.turn===progressTurn)return;
 const bar=app.querySelector('.rotation-bar');if(!bar)return;
 const fill=bar.querySelector('.rotation-fill');
 const count=ROTATION_COLORS.length;
 bar.style.backgroundColor=frame.turn===0?themePalette(displayState?.settings?.accent).deepSoft:ROTATION_COLORS[(frame.turn-1)%count];
 fill.style.backgroundColor=ROTATION_COLORS[frame.turn%count];
 progressAnimation?.cancel();
 progressAnimation=fill.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:TURN_MS,fill:'both'});
 progressAnimation.currentTime=frame.elapsedInTurn;
 progressTurn=frame.turn;
}

function paintPage(frame){
 const page=displayState.pages[frame.pageIndex];
 displayPage=boardPage(displayState,page.id);
 const host=app.querySelector('[data-board-host]');
 const bar=host.querySelector('.rotation-bar');
 bar?.remove();
 host.querySelector('.board')?.remove();
 host.insertAdjacentHTML('beforeend',boardHTML(displayPage,null,false,frame));
 if(bar)host.querySelector('.board-header').after(bar);
 const indicator=document.createElement('span');
 indicator.className='rotation-caption';
 host.querySelector('.board-footer').prepend(indicator);
 fitBoards();
}

function refreshWidgets(){
 for(const widget of displayPage.widgets){
  if(widget.type==='video')continue;
  const article=app.querySelector(`[data-widget="${CSS.escape(widget.id)}"]`);
  const body=article?.querySelector('.widget-body');
  if(!body)continue;
  const template=document.createElement('template');
  template.innerHTML=widgetContent(widget,displayPage,{width:body.clientWidth,height:body.clientHeight},cycleFrame);
  const next=template.content.querySelector('.widget-body');
  if(next&&body.innerHTML!==next.innerHTML)body.replaceWith(next);
 }
}

function tickDisplay(force=false){
 if(!displayState||displayUnconfigured)return;
 const frame=rotationFrame(Math.max(0,performance.now()-cycleStart),displayState.pages.length);
 const pageChanged=force||cycleFrame?.turn!==frame.turn;
 const quarterChanged=cycleFrame?.quarter!==frame.quarter;
 cycleFrame=frame;
 if(pageChanged)paintPage(frame);
 paintProgress(frame,pageChanged);
 if(pageChanged||quarterChanged){
  refreshWidgets();
  const page=displayState.pages[frame.pageIndex];
  const caption=app.querySelector('.rotation-caption');
  caption.textContent=displayState.pages.length>1?`${frame.pageIndex+1}/${displayState.pages.length} · ${page.title}`:page.title;
 }
}

async function refreshDisplay(){
 try{
  const response=await api.board();
  if(!api.demo&&response.configured===false){
   const key=JSON.stringify([response.addresses||[],response.port||'']);
   if(!displayUnconfigured||app.dataset.waitKey!==key){
    displayUnconfigured=true;displayState=null;displayPage=null;displayRevision=-1;progressTurn=-1;progressAnimation?.cancel();
    document.body.className='display-waiting';
    app.dataset.waitKey=key;
    app.innerHTML=waitingDisplayHTML(response.addresses||[],response.port||location.port);
   }
   document.body.classList.remove('disconnected');
   return;
  }
  if(displayUnconfigured){
   displayUnconfigured=false;delete app.dataset.waitKey;
   document.body.className='display-mode';app.innerHTML='';
  }
  if(response.bootId){
   if(displayBootId&&response.bootId!==displayBootId){location.reload();return;}
   displayBootId=response.bootId;
  }
  if(response.state&&(!displayState||response.revision!==displayRevision||response.state.publishedAt!==displayState.publishedAt||displayDay!==dateKey())){
   displayState=withPages(response.state);
   applyThemeColor(displayState.settings.accent);
   displayRevision=response.revision;
   displayDay=dateKey();
   cycleStart??=performance.now();
   mountDisplay();
   tickDisplay(true);
  }
  document.body.classList.remove('disconnected');
 }catch{
  document.body.classList.add('disconnected');
  if(!displayState&&!displayUnconfigured)app.innerHTML='<div class="boot"><h2>Pano bağlantısı bekleniyor…</h2><p>Sunucuya bağlanıldığında ekran otomatik açılacak.</p></div>';
 }
}

setInterval(()=>{
 const time=timeText();
 document.querySelectorAll('[data-live-clock]').forEach(el=>el.textContent=time);
 if(!displayPage||displayUnconfigured)return;
 if(time===lastClockMinute){
  if(displayPage.widgets.some(w=>w.scroll==='page'&&(Number(w.interval)||10)!==10))refreshWidgets();
  return;
 }
 lastClockMinute=time;
 refreshWidgets();
 const capsule=app.querySelector('.board-status'),dateLabel=app.querySelector('.board-date>span');
 if(capsule||dateLabel){
  const template=document.createElement('template');
  template.innerHTML=boardHTML({...displayPage,widgets:[]});
  const nextCapsule=template.content.querySelector('.board-status');
  const nextDate=template.content.querySelector('.board-date>span');
  if(capsule&&nextCapsule)capsule.replaceWith(nextCapsule);
  if(dateLabel&&nextDate&&dateLabel.textContent!==nextDate.textContent)dateLabel.textContent=nextDate.textContent;
 }
},1000);
async function boot(){
 try{
  const status=await api.init();serverStatus=status;
  if(status.accent)applyThemeColor(status.accent);
  if(displayMode){document.body.className='display-mode';await refreshDisplay();setInterval(refreshDisplay,5000);setInterval(()=>tickDisplay(),100);return;}
  if(!status.configured){
   if(status.can_setup!==false){wizard=createWizardState({addresses:status.addresses||[],port:status.port||location.port});renderWizard(true);return;}
   authScreen(status);return;
  }
  if(!status.authenticated){authScreen(status);return;}
  if(/^\/setup\/?$/.test(location.pathname))history.replaceState(null,'','/admin');
  state=withPages(await api.load());lastPublished=state.publishedAt;renderApp();loadUpdateStatus();
 }catch(e){app.innerHTML=`<div class="boot"><h2>Sunucuya ulaşılamadı.</h2><p>${esc(e.message)}</p><a class="btn btn-primary" href="/">Tekrar dene</a></div>`;}
}
boot();
