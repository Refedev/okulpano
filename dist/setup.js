import {PERIOD_PRESETS,THEME_COLORS,periodTimes,clone,themeStyle} from './defaults.js';
import {esc,icon} from './widgets.js';

const TIME_RE=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const COLOR_RE=/^#[0-9a-fA-F]{6}$/;

const toMinutes=hhmm=>{
 const [h,m]=String(hhmm).split(':').map(Number);
 return h*60+m;
};
const fromMinutes=mins=>{
 const clamped=Math.max(0,Math.min(23*60+59,mins));
 return `${String(Math.floor(clamped/60)).padStart(2,'0')}:${String(clamped%60).padStart(2,'0')}`;
};

export function validatePeriods(periods){
 if(!Array.isArray(periods)||periods.length<1||periods.length>12){
  return 'En az 1, en fazla 12 ders saati tanımlanmalıdır.';
 }
 let prevEnd='';
 for(let i=0;i<periods.length;i++){
  const p=periods[i];
  if(!Array.isArray(p)||p.length!==2||!TIME_RE.test(String(p[0]||''))||!TIME_RE.test(String(p[1]||''))){
   return `${i+1}. ders için geçerli başlangıç ve bitiş saati girin.`;
  }
  if(p[0]>=p[1]){
   return `${i+1}. dersin bitiş saati başlangıcından sonra olmalıdır.`;
  }
  if(prevEnd&&p[0]<prevEnd){
   return `${i+1}. ders (${p[0]}) önceki ders bitişiyle (${prevEnd}) çakışıyor.`;
  }
  prevEnd=p[1];
 }
 return '';
}

export function nextPeriodSlot(periods){
 if(!Array.isArray(periods)||!periods.length)return ['08:30','09:10'];
 const lastEnd=periods[periods.length-1]?.[1];
 if(!TIME_RE.test(String(lastEnd||'')))return ['',''];
 const startMin=toMinutes(lastEnd)+10;
 if(startMin>=23*60+58)return ['',''];
 const endMin=Math.min(23*60+59,startMin+40);
 if(endMin<=startMin)return ['',''];
 return [fromMinutes(startMin),fromMinutes(endMin)];
}

export function createWizardState(options={}){
 const {existingState=null,addresses=[],port=''}=options;
 const mode=existingState?'reconfigure':'initial';
 const steps=mode==='initial'?[
  {id:'welcome',title:'Başlangıç ve şifre',short:'Şifre',icon:'lock'},
  {id:'school',title:'Okul bilgileri',short:'Okul',icon:'book'},
  {id:'display',title:'Ekran ve görünüm',short:'Görünüm',icon:'monitor'},
  {id:'periods',title:'Ders ve zil saatleri',short:'Zil saatleri',icon:'bell'},
  {id:'data',title:'Okul verileri',short:'Veriler',icon:'table',optional:true},
  {id:'summary',title:'Özet ve kurulum',short:'Tamamla',icon:'check'}
 ]:[
  {id:'school',title:'Okul bilgileri',short:'Okul',icon:'book'},
  {id:'display',title:'Ekran ve görünüm',short:'Görünüm',icon:'monitor'},
  {id:'periods',title:'Ders ve zil saatleri',short:'Zil saatleri',icon:'bell'},
  {id:'data',title:'Okul verileri',short:'Veriler',icon:'table',optional:true},
  {id:'summary',title:'Özet ve güncelleme',short:'Tamamla',icon:'check'}
 ];
 const s=existingState?.settings||{};
 return {
  mode,
  steps,
  step:0,
  maxStep:mode==='reconfigure'?steps.length-1:0,
  busy:false,
  error:'',
  showPassword:false,
  addresses:Array.isArray(addresses)?addresses:[],
  port:port?String(port):'',
  password:'',
  passwordConfirm:'',
  school:mode==='reconfigure'?(s.school||''):'',
  subtitle:s.subtitle||'',
  ticker:mode==='reconfigure'?(s.ticker||''):'Okulumuza hoş geldiniz. • İyi dersler ve verimli bir hafta dileriz.',
  existingLogo:mode==='reconfigure'?(s.logo||''):'',
  removeLogo:false,
  logoFile:null,
  logoPreviewUrl:'',
  ratio:s.ratio||'16:9',
  theme:s.theme||'light',
  accent:COLOR_RE.test(String(s.accent||''))?s.accent:'#247b64',
  layout:mode==='reconfigure'?'keep':'classic',
  periods:Array.isArray(s.periods)&&s.periods.length?clone(s.periods):clone(periodTimes),
  dataMode:mode==='reconfigure'?'keep':'clean',
  classrooms:null,
  duty:null,
  importMode:'replace',
  announcement:{title:'',tag:'DUYURU',text:''},
  publish:true
 };
}

export function validateWizardStep(w,stepId){
 if(stepId==='welcome'){
  if(!w.password||w.password.length<6||w.password.length>256)return 'Yönetici şifresi 6 ile 256 karakter arasında olmalıdır.';
  if(w.password!==w.passwordConfirm)return 'Girdiğiniz şifreler birbiriyle eşleşmiyor.';
  return '';
 }
 if(stepId==='school'){
  const school=String(w.school||'').trim();
  if(!school)return 'Okul adını yazın. Bu ad TV panosunun üst kısmında görünecektir.';
  if(school.length>100)return 'Okul adı en fazla 100 karakter olabilir.';
  if(String(w.subtitle||'').trim().length>160)return 'Alt başlık en fazla 160 karakter olabilir.';
  if(String(w.ticker||'').length>1000)return 'Alt bilgi bandı en fazla 1000 karakter olabilir.';
  return '';
 }
 if(stepId==='display'){
  if(!['16:9','9:16','4:3'].includes(w.ratio))return 'Geçerli bir ekran oranı seçin.';
  if(!['light','dark'].includes(w.theme))return 'Geçerli bir tema seçin.';
  if(!COLOR_RE.test(String(w.accent||'')))return 'Geçerli bir vurgu rengi seçin.';
  const allowedLayouts=w.mode==='reconfigure'?['keep','classic','schedule','empty']:['classic','schedule','empty'];
  if(!allowedLayouts.includes(w.layout))return 'Geçerli bir başlangıç yerleşimi seçin.';
  return '';
 }
 if(stepId==='periods'){
  return validatePeriods(w.periods);
 }
 if(stepId==='data'){
  if(w.classrooms?.errors?.length)return 'Derslik dosyasında hatalar var. Dosyayı düzeltip yeniden yükleyin veya temizleyin.';
  if(w.duty?.errors?.length)return 'Nöbet dosyasında hatalar var. Dosyayı düzeltip yeniden yükleyin veya temizleyin.';
  const title=String(w.announcement?.title||'').trim();
  const text=String(w.announcement?.text||'').trim();
  const tag=String(w.announcement?.tag||'').trim();
  if((title||text)&&!(title&&text))return 'İlk duyuru eklemek için hem başlık hem duyuru metni girin.';
  if(title.length>160)return 'Duyuru başlığı en fazla 160 karakter olabilir.';
  if(text.length>1500)return 'Duyuru metni en fazla 1500 karakter olabilir.';
  if(tag.length>40)return 'Duyuru etiketi en fazla 40 karakter olabilir.';
  return '';
 }
 return '';
}

export function validateWizardAll(w){
 for(let i=0;i<w.steps.length;i++){
  const error=validateWizardStep(w,w.steps[i].id);
  if(error)return {stepIndex:i,error};
 }
 return null;
}

export function formatAdminUrls(addresses=[],port='',route='/admin'){
 const p=String(port||'').trim();
 const suffix=p&&p!=='80'&&p!=='443'?`:${p}`:'';
 const clean=(Array.isArray(addresses)?addresses:[]).map(a=>String(a||'').trim()).filter(Boolean);
 const urls=clean.map(ip=>`http://${ip}${suffix}${route}`);
 if(!urls.length)urls.push(`http://localhost${suffix}${route}`);
 return urls;
}

function logoSrc(w){
 if(w.logoPreviewUrl)return w.logoPreviewUrl;
 if(!w.removeLogo&&w.existingLogo)return w.existingLogo;
 return '/mark.svg';
}

function stepWelcome(w){
 const passLen=w.password.length;
 const matched=passLen>=6&&w.password===w.passwordConfirm;
 const hint=passLen===0?'En az 6 karakter girin.':passLen<6?`En az ${6-passLen} karakter daha girin.`:!w.passwordConfirm?'Şifreyi tekrar alanına da yazın.':matched?'Şifreler eşleşti, devam etmeye hazır.': 'Şifreler henüz eşleşmiyor.';
 return `
  <div class="setup-welcome-hero">
   <p class="setup-lead">Raspberry Pi HDMI TV ekranınız ve yerel ağdaki yönetim bilgisayarınız için panoyu birkaç adımda hazırlayalım. İnternet bağlantısı gerekmez.</p>
   <div class="setup-highlights">
    <div>${icon('monitor',20)}<span><b>HDMI TV ekranı</b><small>Derslikler, nöbet ve duyurular otomatik döner</small></span></div>
    <div>${icon('wifi',20)}<span><b>Yerel ağdan yönetim</b><small>Aynı ağdaki diğer bilgisayardan kolay düzenleme</small></span></div>
    <div>${icon('clock',20)}<span><b>Zil saatine uyumlu</b><small>Ders ve teneffüs geçişlerini otomatik takip eder</small></span></div>
   </div>
  </div>
  <div class="setup-form-card">
   <label class="field">
    <span>Yönetici şifresi</span>
    <div class="pass-field">
     <input name="password" type="${w.showPassword?'text':'password'}" value="${esc(w.password)}" data-wizard-field="password" minlength="6" maxlength="256" autocomplete="new-password" placeholder="En az 6 karakter">
     <button type="button" class="pass-toggle" data-action="wizard-toggle-pass" aria-label="${w.showPassword?'Şifreyi gizle':'Şifreyi göster'}" title="${w.showPassword?'Şifreyi gizle':'Şifreyi göster'}">${icon(w.showPassword?'eyeOff':'eye',18)}</button>
    </div>
   </label>
   <label class="field">
    <span>Yönetici şifresi (tekrar)</span>
    <div class="pass-field">
     <input name="passwordConfirm" type="${w.showPassword?'text':'password'}" value="${esc(w.passwordConfirm)}" data-wizard-field="passwordConfirm" minlength="6" maxlength="256" autocomplete="new-password" placeholder="Şifreyi yeniden yazın">
    </div>
   </label>
   <p class="setup-pass-hint ${matched?'ok':''}" data-pass-hint>${icon(matched?'check':'lock',15)} <span>${esc(hint)}</span></p>
  </div>
 `;
}

function stepSchool(w){
 const src=logoSrc(w);
 const hasCustomLogo=Boolean(w.logoPreviewUrl||(!w.removeLogo&&w.existingLogo));
 return `
  <div class="setup-header-preview" style="${themeStyle(w.accent)}">
   <div class="setup-header-preview-inner">
    <img src="${esc(src)}" alt="" data-preview-logo>
    <div>
     <b data-preview-school>${esc(w.school.trim()||'Okulunuzun adı burada görünecek')}</b>
     <small data-preview-subtitle ${w.subtitle.trim()?'':'hidden'}>${esc(w.subtitle.trim())}</small>
    </div>
   </div>
   <span class="setup-preview-badge">TV Üst Başlık Önizlemesi</span>
  </div>
  <div class="field-row">
   <label class="field">
    <span>Okul adı *</span>
    <input name="school" type="text" value="${esc(w.school)}" data-wizard-field="school" maxlength="100" required placeholder="Örn. Atatürk Anadolu Lisesi">
   </label>
   <label class="field">
    <span>Alt başlık / ilçe (isteğe bağlı)</span>
    <input name="subtitle" type="text" value="${esc(w.subtitle)}" data-wizard-field="subtitle" maxlength="160" placeholder="Örn. Yenişehir / Mersin">
   </label>
  </div>
  <div class="field">
   <span>Okul logosu (isteğe bağlı)</span>
   <div class="setup-logo-box" id="wizard-logo-drop">
    <img src="${esc(src)}" alt="Okul logosu">
    <div>
     <b>${hasCustomLogo?esc(w.logoFile?.name||'Mevcut okul logosu'):'Varsayılan OkulPano simgesi kullanılıyor'}</b>
     <small>PNG, JPG, WebP veya GIF · Sürükleyip bırakabilir veya seçebilirsiniz</small>
    </div>
    <div class="setup-logo-actions">
     <label class="btn btn-white small">${icon('upload',15)} Logo seç<input id="wizard-logo-upload" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden></label>
     ${hasCustomLogo?`<button type="button" class="btn btn-white small" data-action="wizard-remove-logo">${icon('trash',15)} Kaldır</button>`:''}
    </div>
   </div>
  </div>
  <label class="field">
   <span>Alt bilgi bandı (kayan yazı)</span>
   <textarea name="ticker" rows="2" maxlength="1000" data-wizard-field="ticker" placeholder="TV ekranının en altında akacak kısa mesajlar">${esc(w.ticker)}</textarea>
   <small>Ayırıcı olarak <code>•</code> kullanabilirsiniz. Daha sonra Pano ayarlarından değiştirilebilir.</small>
  </label>
 `;
}

function stepDisplay(w){
 const ratios=[
  ['16:9','Yatay TV (16:9)','Standart HDMI okul televizyonları'],
  ['4:3','Klasik ekran (4:3)','Eski monitör veya projeksiyonlar'],
  ['9:16','Dikey ekran (9:16)','Koridor dikey totem panoları']
 ];
 const themes=[
  ['light','Aydınlık tema','Ferah, yüksek okunaklı gündüz görünümü'],
  ['dark','Gece teması','Koyu zemin, düşük göz yorgunluğu']
 ];
 const layouts=[
  ...(w.mode==='reconfigure'?[['keep','Mevcut yerleşimi koru','Tasarımdaki widget ve sayfalara dokunma']]:[]),
  ['classic','Klasik okul panosu','Derslikler, duyurular, nöbet, geri sayım ve söz'],
  ['schedule','Geniş derslik & nöbet','Büyük sınıf–derslik tablosu, nöbet ve saat'],
  ['empty','Boş tuval','Sıfırdan kendi widget’larınızı yerleştirin']
 ];
 return `
  <div class="setup-board-preview ratio-${w.ratio.replace(':','-')}" data-theme="${esc(w.theme)}" style="${themeStyle(w.accent)}">
   <div class="mini-board-head">
    <span>${esc(w.school.trim()||'Okul Adı')}</span>
    <small>${esc(w.ratio)}</small>
   </div>
   <div class="mini-board-grid layout-${esc(w.layout)}">
    ${w.layout==='empty'
     ?'<div class="mini-empty">Boş başlangıç tuvali</div>'
     :w.layout==='schedule'
      ?'<div class="mini-block wide">Derslik planı</div><div class="mini-block">Nöbet &amp; Saat</div>'
      :'<div class="mini-block tall">Derslik</div><div class="mini-block">Duyurular</div><div class="mini-block">Nöbet</div><div class="mini-block accent">Geri sayım</div><div class="mini-block">Söz</div>'}
   </div>
  </div>
  <div class="setup-section-label">Ekran oranı</div>
  <div class="choice-grid cols-3">
   ${ratios.map(([val,title,desc])=>`<button type="button" class="choice-card ${w.ratio===val?'active':''}" data-action="wizard-choice" data-field="ratio" data-value="${val}"><b>${title}</b><small>${desc}</small></button>`).join('')}
  </div>
  <div class="setup-two-col">
   <div>
    <div class="setup-section-label">Tema</div>
    <div class="choice-grid cols-2">
     ${themes.map(([val,title,desc])=>`<button type="button" class="choice-card ${w.theme===val?'active':''}" data-action="wizard-choice" data-field="theme" data-value="${val}"><span class="theme-chip ${val}"></span><b>${title}</b><small>${desc}</small></button>`).join('')}
    </div>
   </div>
   <div>
    <div class="setup-section-label">Tema rengi</div>
    <div class="setup-accent-box">
     <div class="theme-color-picker">
      <div class="swatches">
       ${THEME_COLORS.map(([hex,name])=>`<button type="button" class="swatch ${w.accent.toLowerCase()===hex?'active':''}" style="background:${hex}" data-action="wizard-accent" data-color="${hex}" title="${name}" aria-label="${name}" aria-pressed="${w.accent.toLowerCase()===hex}"></button>`).join('')}
       <input type="color" value="${esc(w.accent)}" data-wizard-field="accent" title="Özel tema rengi" aria-label="Özel tema rengi">
      </div>
      <code class="accent-hex" data-wizard-accent-hex>${esc(w.accent.toUpperCase())}</code>
     </div>
     <small>TV panosu başlığı, alt bandı ve yönetim paneli bu renge uyarlanır.</small>
    </div>
   </div>
  </div>
  <div class="setup-section-label">Başlangıç pano yerleşimi</div>
  <div class="choice-grid cols-${layouts.length>3?2:3}">
   ${layouts.map(([val,title,desc])=>`<button type="button" class="choice-card ${w.layout===val?'active':''}" data-action="wizard-choice" data-field="layout" data-value="${val}"><b>${title}</b><small>${desc}</small></button>`).join('')}
  </div>
 `;
}

function stepPeriods(w){
 const err=validatePeriods(w.periods);
 return `
  <p class="setup-lead">Ders ve teneffüs kartı TV ekranında bu saatlere göre otomatik güncellenir.</p>
  <div class="period-presets">
   <span>Hazır şablon:</span>
   ${PERIOD_PRESETS.map(p=>`<button type="button" class="preset-pill ${w.periods.length===p.count?'active':''}" data-action="wizard-period-preset" data-count="${p.count}" title="${esc(p.note)}">${esc(p.label)}</button>`).join('')}
  </div>
  <div class="setup-period-list">
   ${w.periods.map(([start,end],i)=>`
    <div class="period-row-admin">
     <span>${i+1}. ders</span>
     <input type="time" value="${esc(start)}" data-wizard-period="${i}" data-col="0" aria-label="${i+1}. ders başlangıç">
     ${icon('arrow',15)}
     <input type="time" value="${esc(end)}" data-wizard-period="${i}" data-col="1" aria-label="${i+1}. ders bitiş">
     <button type="button" class="icon-btn delete" data-action="wizard-remove-period" data-index="${i}" title="Bu dersi sil" ${w.periods.length<=1?'disabled':''}>${icon('trash',16)}</button>
    </div>
   `).join('')}
  </div>
  <div class="setup-period-foot">
   <button type="button" class="btn btn-white small" data-action="wizard-add-period" ${w.periods.length>=12?'disabled':''}>${icon('plus',15)} Ders saati ekle (${w.periods.length}/12)</button>
   <span class="setup-period-status ${err?'bad':'ok'}" data-period-hint>${err?esc(err):`${w.periods.length} ders saati hazır (${w.periods[0][0]} – ${w.periods[w.periods.length-1][1]})`}</span>
  </div>
 `;
}

function uploadStatusHTML(result,kind){
 if(!result)return '';
 const hasErrors=result.errors?.length>0;
 return `
  <div class="setup-upload-status ${hasErrors?'warn':'ok'}">
   <div>
    <b>${esc(result.fileName)}</b>
    <small>${result.rows.length} geçerli kayıt · ${result.errors.length} hata</small>
   </div>
   <button type="button" class="icon-btn" data-action="wizard-clear-import" data-kind="${kind}" title="Dosyayı kaldır">${icon('close',15)}</button>
  </div>
  ${hasErrors?`<div class="setup-upload-errors">${result.errors.slice(0,4).map(er=>`<p>Satır ${er.row}: ${esc(er.message)}</p>`).join('')}${result.errors.length>4?`<p>…ve ${result.errors.length-4} hata daha.</p>`:''}</div>`:''}
 `;
}

function stepData(w){
 const modes=[
  ...(w.mode==='reconfigure'?[['keep','Mevcut kayıtları koru','Sadece aşağıdan yüklediğiniz tabloları uygula']]:[]),
  ['clean','Temiz başlangıç (önerilen)','Örnek kayıtlar olmadan boş tablolarla başla'],
  ['sample','Örnek verilerle başla','Sistemi denemek için örnek sınıf ve nöbet verisi yükle']
 ];
 return `
  <p class="setup-lead">İsterseniz okulunuzun derslik ve nöbet Excel/CSV dosyalarını şimdi yükleyebilir, isterseniz bu adımı atlayıp sonra yönetim panelinden ekleyebilirsiniz.</p>
  <div class="choice-grid cols-${modes.length}">
   ${modes.map(([val,title,desc])=>`<button type="button" class="choice-card ${w.dataMode===val?'active':''}" data-action="wizard-choice" data-field="dataMode" data-value="${val}"><b>${title}</b><small>${desc}</small></button>`).join('')}
  </div>
  <div class="setup-upload-grid">
   <section class="setup-upload-card">
    <div class="setup-upload-head">${icon('table',20)}<div><b>Derslik planı (.xlsx / .csv)</b><small>Haftalık okul matrisi veya satır şablonu</small></div></div>
    <div class="setup-upload-actions">
     <label class="btn btn-white small">${icon('upload',15)} Dosya seç<input type="file" accept=".xlsx,.csv" data-wizard-import="classrooms" hidden></label>
     <button type="button" class="btn btn-white small" data-action="wizard-template" data-kind="classrooms">${icon('download',15)} Şablon</button>
    </div>
    ${uploadStatusHTML(w.classrooms,'classrooms')}
   </section>
   <section class="setup-upload-card">
    <div class="setup-upload-head">${icon('users',20)}<div><b>Nöbet çizelgesi (.xlsx / .csv)</b><small>Aylık nöbet matrisi veya satır şablonu</small></div></div>
    <div class="setup-upload-actions">
     <label class="btn btn-white small">${icon('upload',15)} Dosya seç<input type="file" accept=".xlsx,.csv" data-wizard-import="duty" hidden></label>
     <button type="button" class="btn btn-white small" data-action="wizard-template" data-kind="duty">${icon('download',15)} Şablon</button>
    </div>
    ${uploadStatusHTML(w.duty,'duty')}
   </section>
  </div>
  ${w.mode==='reconfigure'&&w.dataMode==='keep'&&(w.classrooms||w.duty)?`
   <label class="field">
    <span>Yüklenen dosyalar mevcut tablolara nasıl uygulansın?</span>
    <select data-wizard-field="importMode">
     <option value="replace" ${w.importMode==='replace'?'selected':''}>Mevcut tablonun yerine koy</option>
     <option value="append" ${w.importMode==='append'?'selected':''}>Var olan kayıtların üzerine ekle</option>
    </select>
   </label>
  `:''}
  <div class="setup-announcement-box">
   <div class="setup-section-label">İlk duyuru (isteğe bağlı)</div>
   <div class="field-row">
    <label class="field"><span>Başlık</span><input type="text" value="${esc(w.announcement.title)}" data-wizard-field="ann.title" maxlength="160" placeholder="Örn. Yeni eğitim öğretim yılına hoş geldiniz"></label>
    <label class="field"><span>Etiket</span><input type="text" value="${esc(w.announcement.tag)}" data-wizard-field="ann.tag" maxlength="40" placeholder="DUYURU"></label>
   </div>
   <label class="field"><span>Duyuru metni</span><textarea rows="2" maxlength="1500" data-wizard-field="ann.text" placeholder="Boş bırakırsanız ilk duyuru eklenmez.">${esc(w.announcement.text)}</textarea></label>
  </div>
 `;
}

function stepSummary(w){
 const layoutNames={keep:'Mevcut yerleşim korunacak',classic:'Klasik okul panosu',schedule:'Geniş derslik & nöbet',empty:'Boş tuval'};
 const dataModeNames={keep:'Mevcut kayıtlar korunacak',clean:'Temiz başlangıç',sample:'Örnek verilerle başlangıç'};
 const adminUrls=formatAdminUrls(w.addresses,w.port,'/admin');
 const displayUrls=formatAdminUrls(w.addresses,w.port,'/display');
 const classroomsInfo=w.classrooms?.rows?.length?`${w.classrooms.rows.length} kayıt yüklenecek`:dataModeNames[w.dataMode];
 const dutyInfo=w.duty?.rows?.length?`${w.duty.rows.length} kayıt yüklenecek`:dataModeNames[w.dataMode];
 return `
  <p class="setup-lead">Tüm ayarlarınız hazır. Onayladığınızda bilgiler kaydedilecek ve yönetim paneline geçeceksiniz.</p>
  <div class="setup-summary-grid">
   <div class="setup-summary-item"><span>Okul adı</span><b>${esc(w.school.trim())}</b>${w.subtitle.trim()?`<small>${esc(w.subtitle.trim())}</small>`:''}</div>
   <div class="setup-summary-item"><span>Ekran ve tema</span><b>${esc(w.ratio)} · ${w.theme==='dark'?'Gece teması':'Aydınlık tema'}</b><small><i class="summary-color-dot" style="background:${esc(w.accent)}"></i>${esc(THEME_COLORS.find(([hex])=>hex===w.accent.toLowerCase())?.[1]||w.accent.toUpperCase())} · ${esc(layoutNames[w.layout])}</small></div>
   <div class="setup-summary-item"><span>Zil saatleri</span><b>${w.periods.length} ders saati</b><small>${esc(w.periods[0][0])} – ${esc(w.periods[w.periods.length-1][1])}</small></div>
   <div class="setup-summary-item"><span>Okul verileri</span><b>Derslik: ${esc(classroomsInfo)}</b><small>Nöbet: ${esc(dutyInfo)}${w.announcement.title.trim()?' · +1 duyuru':''}</small></div>
  </div>
  <label class="setup-check">
   <input type="checkbox" ${w.publish?'checked':''} data-wizard-field="publish">
   <span><b>Kurulum tamamlanınca panoyu hemen TV’de yayınla</b><small>İşaretli olduğunda HDMI TV ekranı birkaç saniye içinde yeni okul bilgilerinizle açılır.</small></span>
  </label>
  <div class="setup-urls">
   <div><span>Yönetim paneli adresi (diğer bilgisayardan):</span>${adminUrls.map(u=>`<code>${esc(u)}</code>`).join('')}</div>
   <div><span>HDMI TV adresi (Raspberry Pi):</span>${displayUrls.map(u=>`<code>${esc(u)}</code>`).join('')}</div>
  </div>
 `;
}

export function setupWizardHTML(w){
 const current=w.steps[w.step];
 const isFirst=w.step===0;
 const isLast=w.step===w.steps.length-1;
 let body='';
 if(current.id==='welcome')body=stepWelcome(w);
 else if(current.id==='school')body=stepSchool(w);
 else if(current.id==='display')body=stepDisplay(w);
 else if(current.id==='periods')body=stepPeriods(w);
 else if(current.id==='data')body=stepData(w);
 else body=stepSummary(w);
 return `
  <div class="setup-shell">
   <div class="setup-window">
    <aside class="setup-rail">
     <div class="setup-brand">
      <img src="/mark.svg" alt="">
      <div><b>okulpano</b><small>${w.mode==='reconfigure'?'Kurulumu güncelle':'İlk kurulum sihirbazı'}</small></div>
     </div>
     <ol class="setup-steps">
      ${w.steps.map((s,i)=>{
       const done=i<w.step;
       const active=i===w.step;
       const unlocked=i<=w.maxStep;
       return `<li><button type="button" class="setup-step-btn ${active?'active':''} ${done?'done':''}" data-action="wizard-goto" data-step="${i}" ${unlocked?'':'disabled'}>
        <span class="setup-step-num">${done?icon('check',14):i+1}</span>
        <span><b>${esc(s.short)}</b><small>${esc(s.title)}</small></span>
       </button></li>`;
      }).join('')}
     </ol>
     <div class="setup-rail-foot">
      <a href="/display" target="_blank" rel="noopener">${icon('monitor',16)} TV ekranını aç</a>
      ${w.mode==='reconfigure'?`<button type="button" data-action="wizard-cancel">${icon('close',16)} Panele dön</button>`:''}
     </div>
    </aside>
    <section class="setup-stage">
     <div class="setup-mobile-bar">
      <span>Adım ${w.step+1} / ${w.steps.length}</span>
      <b>${esc(current.title)}</b>
     </div>
     <header class="setup-head">
      <span class="eyebrow">ADIM ${w.step+1} / ${w.steps.length}${current.optional?' · İSTEĞE BAĞLI':''}</span>
      <h1>${esc(current.title)}</h1>
     </header>
     <form id="wizard-form" class="setup-body" novalidate>
      ${w.error?`<div class="setup-error" role="alert">${icon('alert',18)}<span>${esc(w.error)}</span></div>`:''}
      ${body}
     </form>
     <footer class="setup-foot">
      <div>${isFirst?(w.mode==='reconfigure'?`<button type="button" class="btn btn-white" data-action="wizard-cancel">Vazgeç</button>`:''):`<button type="button" class="btn btn-white" data-action="wizard-prev" ${w.busy?'disabled':''}>Geri</button>`}</div>
      <div class="setup-foot-actions">
       ${current.optional?`<button type="button" class="btn btn-white" data-action="wizard-skip" ${w.busy?'disabled':''}>Bu adımı atla</button>`:''}
       ${isLast
        ?`<button type="button" class="btn btn-primary" data-action="wizard-finish" ${w.busy?'disabled':''}>${w.busy?'Kurulum kaydediliyor…':(w.mode==='reconfigure'?'Değişiklikleri uygula':'Kurulumu tamamla')} ${icon('check',17)}</button>`
        :`<button type="button" class="btn btn-primary" data-action="wizard-next">Devam et ${icon('arrow',17)}</button>`}
      </div>
     </footer>
    </section>
   </div>
  </div>
 `;
}

export function waitingDisplayHTML(addresses=[],port=''){
 const urls=formatAdminUrls(addresses,port,'/admin');
 return `
  <div class="setup-wait">
   <div class="setup-wait-card">
    <div class="setup-wait-brand">
     <img src="/mark.svg" alt="">
     <span>okul<b>pano</b></span>
    </div>
    <span class="setup-wait-pill"><i></i> İlk kurulum bekleniyor</span>
    <h1>Okul panonuzu hazırlamak için kurulum sihirbazını açın.</h1>
    <p>Aynı yerel ağdaki bilgisayarınızın tarayıcısından aşağıdaki adreslerden birine girerek yönetici şifresini, okul adını ve pano ayarlarını tamamlayın.</p>
    <div class="setup-wait-urls">
     ${urls.map(u=>`<code>${esc(u)}</code>`).join('')}
    </div>
    <div class="setup-wait-foot">
     <span class="setup-wait-pulse"><i class="live-dot"></i> Kurulum tamamlandığında bu TV ekranı otomatik olarak açılacak…</span>
     <a class="setup-wait-link" href="/admin">${icon('settings',18)} Bu cihazda kurulumu başlat</a>
    </div>
   </div>
  </div>
 `;
}
