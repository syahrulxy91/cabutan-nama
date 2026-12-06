'use strict';
const appPerfStart = typeof performance === 'undefined' ? null : performance.now();
let authPerfMeasured = false;
if (appPerfStart !== null) performance.mark('cabut-app-start');
const firebase = window.cabutFirebase;
const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const switchAccount = document.querySelector('#switch-account');
const switchMode = document.querySelector('#switch-mode');
const brandLink = document.querySelector('.brand');
const participantLink = document.querySelector('#participant-link');
const adminLink = document.querySelector('#admin-link');
const seatingLink = document.querySelector('#seating-link');
let seating;
const awardsLink = document.querySelector('#awards-link');
let awards, awardSelection;
const path = {
gift:'<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8C5 9 5 3 8 3c2 0 4 5 4 5Z M12 8c7 1 7-5 4-5-2 0-4 5-4 5Z"/>',
user:'<circle cx="12" cy="8" r="3.25"/><path d="M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2"/>',
dashboard:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 9v12"/>',
spark:'<path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2Z"/>',
shield:'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
check:'<path d="m4 12 5 5L20 6"/>',
clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6l4 2"/>',
arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
back:'<path d="M20 12H5m6 6-6-6 6-6"/>',
close:'<path d="m6 6 12 12M18 6 6 18"/>',
plus:'<path d="M12 5v14M5 12h14"/>',
link:'<path d="M10 13a4 4 0 0 0 6 .5l4-4A4 4 0 0 0 14 4l-2 2m2 5a4 4 0 0 0-6-.5l-4 4A4 4 0 0 0 10 20l2-2"/>',
file:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6m-6 4h6"/>',
download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
google:'<path fill="#4285F4" stroke="none" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.4a4.7 4.7 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.2 3-7.4Z"/><path fill="#34A853" stroke="none" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5a6 6 0 0 1-9-3.2H3v2.6A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" stroke="none" d="M6.4 13.9a6 6 0 0 1 0-3.8V7.5H3a10 10 0 0 0 0 9l3.4-2.6Z"/><path fill="#EA4335" stroke="none" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A9.6 9.6 0 0 0 12 2a10 10 0 0 0-9 5.5l3.4 2.6A6 6 0 0 1 12 6Z"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path[name]+'</svg>';
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML=icon(el.dataset.icon));
const esc = value => String(value??'').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const clean = value => String(value).normalize('NFKC').trim().replace(/\s+/g,' ');
const norm = value => clean(value).toLocaleLowerCase('ms-MY');
const confirmed = p => p.confirmed;
const selected = p => p.own;
const confirmationDuration = 10000;
const drawDuration = 2000;
const serverNow = p => Date.now()+p.clockOffset;
const programIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const entrySessionKey = 'cabut-nama-entry';
let account;
let mode;
let participantId;
let loginInProgress = false;
let authenticated = false;
let authProblem = '';
let loading = false;
let loadProblem = '';
let requestVersion = 0;
let catalog = [];
let catalogLoaded = false;
let program;
let adminId = '';
let adminHintTrusted = false;
let nameChoice;
let editedName;
let claimProblem = '';
let focusNewView = false;
let qrScript;
let query = '';
let messageTimer;
let revealTimer;
let countdownTimer;
let retentionTimer;
let drawNeedsCheck = false;
let drawReadRetries = 0;
let confirmPolls = 0;
const drawRetryDelays = [750, 1500, 3000];
const temporaryFailure = error => ['functions/unavailable','functions/deadline-exceeded','functions/internal'].includes(error.code);
const retentionNotice='Nama, e-mel dan keputusan cabutan disimpan selama 30 hari dari tarikh program dicipta. Akses tamat selepas tempoh ini dan data dijadualkan untuk dipadam.';
const retentionDate=new Intl.DateTimeFormat('ms-MY',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Kuala_Lumpur'});

function request(action,p,extra={}){
  return firebase.call(action,{id:p.id,revision:p.revision,responseVersion:2,...extra});
}
function adopt(data){
  const previous=program?.id===data.id&&program.revision===data.revision?program:null;
  program={...previous,...data,clockOffset:data.now-Date.now()};
  if(data.own?.status!=='pending') confirmPolls=0;
}
async function refresh({reloadCatalog=false}={}){
  if(route().awards) return refreshAwards({reloadCatalog});
  awards=awardSelection=undefined;
  if(route().seating) return refreshSeating({reloadCatalog});
  seating=undefined;
  const version=++requestVersion;
  const metricStart='cabut-names-start-'+version;
  if(typeof performance!=='undefined') performance.mark(metricStart);
  const {isAdmin=false,id,invalid}=route();
  const previous=(!isAdmin&&program?.id===id)?program:undefined;
  if(!isAdmin&&!previous){
    drawNeedsCheck=false;
    drawReadRetries=0;
    program=undefined;
  }
  loadProblem='';
  loading=Boolean(account&&mode&&!invalid&&(isAdmin?mode==='coordinator':id));
  render();
  if(!loading){
    focusView();
    if(typeof performance!=='undefined') performance.clearMarks(metricStart);
    return;
  }
  let namesReady=false;
  try {
    let target=id;
    let owned=catalog;
    let data=null;
    if(isAdmin){
      if(reloadCatalog||!catalogLoaded){
        const entry=await firebase.call('coordinator-entry',adminHintTrusted&&adminId?{id:adminId}:{preferredId:adminId||undefined});
        if(version!==requestVersion) return;
        owned=entry.catalog;
        data=entry.program;
        if(data) target=data.id;
      }
      if(version!==requestVersion) return;
      if(!data) target=owned.some(p=>p.id===adminId)?adminId:owned[0]?.id;
    }
    if(!data&&target) data=await firebase.call('get',{id:target,ownerView:isAdmin});
    if(version!==requestVersion||isAdmin!==Boolean(route().isAdmin)||id!==route().id) return;
    if(isAdmin){
      catalog=owned;
      catalogLoaded=true;
      adminId=target??'';
      adminHintTrusted=Boolean(target);
      saveEntrySession();
    }
    if(data){
      if(program?.id!==data.id||program.revision!==data.revision){nameChoice=editedName=undefined;}
      else if(data.taken?.includes(nameChoice)){nameChoice=editedName=undefined;}
      adopt(data);
      drawNeedsCheck=false;
      drawReadRetries=0;
      namesReady=Boolean(Array.isArray(data.names)&&data.names.length&&
        (isAdmin||!data.restricted||(Number.isInteger(data.eligibleRow)&&Boolean(data.names[data.eligibleRow]))));
    }else program=undefined;
  }catch(error){
    if(version!==requestVersion) return;
    if(previous?.own&&(drawNeedsCheck||previous.own.revealAt)&&temporaryFailure(error)){
      program=previous;
      drawNeedsCheck=true;
      loadProblem='Sambungan terganggu. Cuba semak keputusan semula.';
    }else{
      program=undefined;
      drawNeedsCheck=false;
      loadProblem=error.message||'Program tidak dapat dimuatkan.';
    }
  }finally{
    if(version!==requestVersion&&typeof performance!=='undefined') performance.clearMarks(metricStart);
    if(version===requestVersion){
      loading=false;
      render();
      focusView();
      if(typeof performance!=='undefined'){
        if(namesReady){
          const endMark=metricStart+'-ready';
          performance.mark(endMark);
          performance.measure('timeToNamesReady',metricStart,endMark);
          performance.clearMarks(metricStart);
          performance.clearMarks(endMark);
        }else performance.clearMarks(metricStart);
      }
    }
  }
}
function statusPanel(title,detail,actions=''){
  return '<section class="card"><h2>'+esc(title)+'</h2><p>'+esc(detail)+'</p>'+actions+'</section>';
}
function loginPanel(detail,action=''){
  return '<section class="card login-card"><div class="login-mark">'+icon('gift')+'</div>'+
    '<h1>Cabut <span>Nama</span></h1><p>'+esc(detail)+'</p>'+action+'</section>';
}
const refreshButton=()=>'<div class="actions">'+button('Muat semula','refresh',{symbol:'clock'})+'</div>';

function toast(text){
  document.querySelector('#toast').textContent=text;
  clearTimeout(messageTimer);
  messageTimer=setTimeout(()=>document.querySelector('#toast').textContent='',4300);
}
function openDialog(title,body){
  const wasOpen=dialog.open;
  dialog.innerHTML='<div class="dialog-head"><h2 id="dialog-title">'+esc(title)+'</h2><button class="icon-button" data-act="close" aria-label="Tutup">'+icon('close')+'</button></div>'+body;
  dialog.setAttribute('aria-labelledby','dialog-title');
  if(!wasOpen) dialog.showModal();
  else dialog.querySelector('form input:not([type=hidden]), form textarea, form select, form button')?.focus?.();
}
function login(){
  if(loginInProgress) return;
  openDialog('Pilih cara masuk','<div class="demo-options">'+
    button('Pengguna','login-user',{symbol:'user'})+
    button('Penyelaras','login-coordinator',{symbol:'dashboard',cls:'secondary'})+
    '</div><p class="form-error" role="alert"></p>');
}
function saveEntrySession(){
  try {
    if(account&&mode){
      sessionStorage.setItem(entrySessionKey,JSON.stringify({uid:account.uid,mode,participantId,adminId}));
    }else sessionStorage.removeItem(entrySessionKey);
  } catch { /* Log masuk masih boleh digunakan jika storan sesi disekat. */ }
}
function restoreEntrySession(user){
  try {
    const saved=JSON.parse(sessionStorage.getItem(entrySessionKey));
    if(saved?.uid===user?.uid&&(saved?.mode==='user'||saved?.mode==='coordinator')) return saved;
  } catch { /* Pilih semula mod apabila sesi tidak tersedia. */ }
  return {};
}
function setAccount(user){
  if(user&&appPerfStart!==null&&!authPerfMeasured){
    performance.mark('cabut-auth-ready');
    performance.measure('timeToAuthenticated','cabut-app-start','cabut-auth-ready');
    performance.clearMarks('cabut-app-start');
    performance.clearMarks('cabut-auth-ready');
    authPerfMeasured=true;
  }
  const saved=restoreEntrySession(user);
  account=user;
  mode=saved.mode;
  participantId=programIdPattern.test(saved.participantId??'')?saved.participantId:undefined;
  authenticated=true;
  program=seating=awards=awardSelection=undefined;
  adminId=programIdPattern.test(saved.adminId??'')?saved.adminId:'';
  adminHintTrusted=Boolean(adminId);
  catalog=[];
  catalogLoaded=false;
  nameChoice=editedName=undefined;
  claimProblem='';
  query='';
  if(!mode) saveEntrySession();
}
async function enterMode(nextMode,entryButton){
  if(loginInProgress) return;
  const from=route();
  loginInProgress=true;
  const entrySurface=entryButton?app:dialog;
  const choices=entryButton?'.entry-actions button':'.demo-options button';
  const feedbackSelector=entryButton?'.entry-error':'.form-error';
  const feedback=entrySurface.querySelector(feedbackSelector);
  entrySurface.querySelectorAll(choices).forEach(btn=>btn.disabled=true);
  if(feedback) feedback.textContent='';
  try {
    const user=account??(await firebase.signIn()).user;
    if(user.uid!==account?.uid) setAccount(user);
    mode=nextMode;
    if(from.id) participantId=from.id;
    if(nextMode==='coordinator'&&from.id){adminId=from.id;adminHintTrusted=false;}
    saveEntrySession();
    let destination='#/urus';
    if(nextMode==='user') destination=from.invalid?location.hash:participantHash(from.id??participantId,from.step,from.token);
    if(dialog.open) dialog.close();
    requestVersion++;
    program=undefined;
    nameChoice=editedName=undefined;
    claimProblem=query='';
    drawNeedsCheck=false;
    drawReadRetries=0;
    focusNewView=true;
    if(location.hash!==destination) location.hash=destination;
    else refresh();
  } catch(error){
    const message=error.code==='auth/popup-closed-by-user'?'Tetingkap log masuk ditutup. Cuba lagi.':
      error.code==='auth/popup-blocked'?'Benarkan tetingkap timbul untuk log masuk dengan Google.':
        (error.message||'Log masuk gagal. Cuba lagi.');
    const activeFeedback=entryButton?app.querySelector(feedbackSelector):
      (dialog.open&&feedback?.isConnected!==false?feedback:null);
    if(activeFeedback) activeFeedback.textContent=message;
    else toast(message);
  } finally {
    loginInProgress=false;
    entrySurface.querySelectorAll(choices).forEach(btn=>btn.disabled=false);
  }
}
async function logout(){
  if(!firebase) return;
  try{await firebase.signOut();}
  catch(error){toast(error.message);}
}

function tag(text,tone='',symbol=''){
  return '<span class="tag '+tone+'">'+(symbol?icon(symbol):'')+text+'</span>';
}
function button(text,action,options={}){
  return '<button type="'+(options.type||'button')+'" class="btn '+(options.cls||'')+'"'+(action?' data-act="'+action+'"':'')+(options.disabled?' disabled':'')+'>'+(options.symbol?icon(options.symbol):'')+esc(text)+'</button>';
}
function note(text,tone='',symbol='shield'){
  return '<div class="note '+tone+'">'+icon(symbol)+'<span>'+esc(text)+'</span></div>';
}
function retentionInfo(p){
  if(!p.expiresAt) return 'Polisi simpanan ialah 30 hari. Tarikh tamat simpanan bagi program terdahulu akan dipaparkan selepas peralihan polisi.';
  const policy=p.retentionMigrated?'Nama, e-mel dan keputusan cabutan disimpan selama 30 hari dari tarikh polisi berkuat kuasa untuk program ini. Akses tamat selepas tempoh ini dan data dijadualkan untuk dipadam.':retentionNotice;
  return policy+' Akses tamat pada '+retentionDate.format(p.expiresAt)+' (waktu Malaysia).';
}
function nameField(label,value='',help=''){
  return '<label class="field">'+label+'<input name="name" type="text" autocomplete="name" placeholder="Contoh: Aina Sofea Binti Azman" required maxlength="130" value="'+esc(value)+'">'+(help?'<small>'+esc(help)+'</small>':'')+'</label>';
}

const art='<div class="hero-art" aria-hidden="true"><div class="orbit"></div><span class="star s1">✦</span><span class="star s2">✧</span><span class="star s3">✦</span><div class="gift-art"><span class="ribbon"></span><span class="bow"></span></div></div>';
const programsOptions = id => catalog.map(p=>'<option value="'+p.id+'"'+(p.id===id?' selected':'')+'>'+esc(p.title)+'</option>').join('');
function statusFor(p){
  if(!p.names.length) return tag('Menunggu senarai nama','gray','clock');
  if(confirmed(p)===p.names.length) return tag('Sesi selesai','gray','check');
  return tag('Cabutan dibuka','','spark');
}
function participantProgress(p){
  return '<aside class="card session-card"><div class="progress"><div class="progress-head"><h2>Kemajuan sesi</h2><strong>'+confirmed(p)+' / '+p.names.length+' disahkan</strong></div><progress aria-label="Cabutan disahkan" value="'+confirmed(p)+'" max="'+p.names.length+'"></progress></div><details class="instructions"><summary>Cara cabutan</summary><ol class="steps">'+[['user','Log masuk dengan Google'],['gift','Cabut satu nama'],['check','Sahkan nama penerima']].map(([i,t])=>'<li><span class="step-icon" data-icon>'+icon(i)+'</span>'+t+'</li>').join('')+'</ol></details></aside>';
}
function nameDraft(p){
  const e=selected(p);
  if(e) return {name:e.name,row:e.row};
  const row=p.eligibleRow??nameChoice;
  return {name:editedName??p.names[row],row};
}
function reviewName(p){
  const e=selected(p);
  const draft=nameDraft(p);
  if(confirmed(p)===p.names.length&&!e) return '<h2>Sesi telah selesai</h2><p>Semua nama telah dicabut dan disahkan.</p>';
  const options=e
    ? '<option value="'+e.row+'">'+esc(e.name)+'</option>'
    : (p.restricted?'':'<option value="">Pilih daripada senarai</option>')+p.names.map((name,row)=>
      !name||p.taken.includes(row)?'':'<option value="'+row+'"'+(row===draft.row?' selected':'')+'>'+esc(row===draft.row?draft.name:name)+'</option>').join('');
  if(e&&e.status!=='named'){
    return '<h2>Keputusan anda</h2><p>Undian untuk '+esc(e.name)+' telah direkodkan.</p>'+
      '<div class="actions"><a class="btn" href="'+drawLink(p)+'">'+icon('arrow')+'Lihat keputusan</a>'+button('Betulkan nama dalam senarai','edit-name',{cls:'secondary'})+'</div>';
  }
  return '<h2>Semak nama anda</h2><p>Pilih nama anda yang didaftarkan oleh urusetia.</p>'+
    '<label class="field">Pilih nama anda<select id="participant-name" aria-describedby="claim-problem">'+options+'</select></label>'+
    '<p id="claim-problem" class="form-error" role="alert">'+esc(claimProblem)+'</p>'+
    '<div class="actions">'+button('Sahkan nama anda betul','accept-name',{symbol:'check',disabled:!draft.name})+'</div>'+
    (draft.row===undefined?'':'<div class="name-correction"><p>Anda yakin nama anda salah?</p>'+button('EDIT','edit-name',{cls:'secondary'})+'</div>');
}

const participantHash=(id,step,token)=>!id&&step==='anugerah'?'#/anugerah':step==='kerusi'&&!id?'#/kerusi':'#/peserta'+(id?'/'+encodeURIComponent(id)+(step==='undian'?'/undian':step==='kerusi'?'/kerusi'+(token?'/'+token:''):step==='anugerah'?'/anugerah':''):'');
const reviewLink=p=>participantHash(p.id);
const drawLink=p=>participantHash(p.id,'undian');
function showResult(p,e){
  const isFinal=e.status==='confirmed';
  const seconds=confirmationSeconds(p,e);
  const download=button('Muat turun keputusan','download',{symbol:'download',cls:'secondary'});
  const confirmButton='<button type="button" class="btn" data-act="confirm">'+icon('check')+'Sahkan nama'+
    ' <span class="confirm-countdown" aria-hidden="true">('+seconds+'s)</span>'+'</button>';
  return '<div class="result draw-result" role="status"><small>Nama penerima hadiah</small><strong>'+esc(e.recipientName??p.names[e.recipient])+'</strong><span>'+esc(e.giverName??e.name)+'</span></div>'+
    (isFinal
      ? '<div class="actions">'+download+'</div>'
      : '<div class="actions">'+confirmButton+download+'</div>'+
        '<p>Nama ini akan disahkan secara automatik selepas 10 saat.</p>');
}
function confirmationSeconds(p,e){
  return Math.max(0,Math.ceil((e.confirmBy-serverNow(p))/1000));
}
function drawAnimation(remaining){
  return '<div class="draw-reveal" role="status" style="--elapsed:'+Math.max(0,drawDuration-remaining)+'ms">'+
    '<div class="draw-prop" aria-hidden="true"><div class="draw-jar"><span></span><span></span></div>'+
    '<div class="draw-slip"><span></span><span></span><span></span></div><div class="draw-rim"></div></div>'+
    '<h2>Sedang mencabut nama…</h2></div>';
}
function drawBody(p){
  const e=selected(p);
  if(drawNeedsCheck){
    if(loading) return '<div class="draw-reveal" role="status"><h2>Memuatkan keputusan…</h2></div>';
    const retryDelay=drawRetryDelays[drawReadRetries];
    if(retryDelay!==undefined){
      revealTimer=setTimeout(()=>{
        drawReadRetries++;
        return refresh();
      },retryDelay);
    }
    return '<h2>Semak keputusan</h2><p role="status">'+esc(loadProblem)+'</p>'+
      '<div class="actions">'+button('Cuba lagi','refresh',{symbol:'clock'})+'</div>';
  }
  if(e.revealAt&&e.recipient===null){
    const remaining=e.revealAt-serverNow(p);
    if(!loading) revealTimer=setTimeout(refresh,remaining>0?remaining+50:500);
    if(remaining>0) return drawAnimation(remaining);
    return '<div class="draw-reveal" role="status"><h2>Memuatkan keputusan…</h2></div>';
  }
  if(e.recipient!==undefined&&e.recipient!==null){
    return '<h2>'+(e.status==='confirmed'?'Cabutan disahkan':'Keputusan cabutan')+'</h2>'+showResult(p,e);
  }
  return '<h2>Syarat undian</h2><ol class="draw-rules">'+
    '<li>Setiap peserta hanya boleh mencabut sekali.</li>'+
    '<li>Padanan dijana secara rawak. Nama sendiri dikecualikan.</li>'+
    '<li>Setiap nama dalam senarai menerima satu hadiah.</li></ol>'+
    note(retentionInfo(p))+
    '<label class="draw-consent"><input id="draw-consent" type="checkbox"><span>Saya bersetuju dengan syarat undian.</span></label>'+
    '<label class="draw-consent"><input id="draw-name-confirmed" type="checkbox"><span>Saya sahkan nama saya <strong>“'+esc(e.name)+'”</strong> adalah betul.</span></label>'+
    '<div class="actions">'+button('Cabut Nama','draw',{symbol:'gift',disabled:true})+'</div>';
}

function programLinkForm(){
  return '<form class="program-join" data-form="join-program">'+
    '<label class="field">Pautan program<input name="link" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>'+
    '<div class="actions">'+button('Buka program','',{type:'submit',symbol:'arrow'})+'</div>'+
    '<p class="form-error" role="alert"></p></form>';
}
function participant(p,showDraw){
  if(!p) return statusPanel('Cabut Nama','Tampal pautan program daripada urusetia atau imbas kod QR.',programLinkForm());
  if(p.names.length<2) return '<section class="card"><h2>'+esc(p.title)+'</h2><p>Cabutan hadiah memerlukan sekurang-kurangnya dua peserta hadir. Anda masih boleh mengakses modul lain melalui navigasi.</p></section>';
  if(showDraw) return '<section class="card participant-card draw-card"><div class="draw-top"><p class="draw-program">'+esc(p.title)+'</p>'+button('Tukar akaun','logout',{cls:'secondary switch-account'})+'</div>'+drawBody(p)+
    '<a class="btn quiet draw-back" href="'+reviewLink(p)+'">'+icon('back')+'Kembali</a></section>';
  const own=selected(p);
  const hasVoted=own&&own.status!=='named';
  return '<section class="hero"><div class="hero-copy"><div class="kicker">'+icon('spark')+'Cabutan hadiah</div><h1>'+esc(p.title)+'</h1><p>'+(hasVoted?'Undian anda telah direkodkan.':'Cabut satu nama untuk mengetahui siapa penerima hadiah anda.')+'</p></div>'+art+'</section>'+
    '<div class="grid participant-grid"><section class="card participant-card"><div class="card-head"><div class="main-icon" data-icon>'+icon('gift')+'</div>'+(hasVoted?tag('Sudah mengundi','','check'):statusFor(p))+'</div>'+
    '<div class="acct"><span>'+esc(account.email||account.displayName||'Akaun Google')+'</span></div>'+
    reviewName(p)+'</section>'+participantProgress(p)+'</div>';
}
const importFormats='.pdf,.csv,.docx,.xlsx';
const programField=p=>'<input type="hidden" name="program" value="'+esc(p.id)+'"><input type="hidden" name="revision" value="'+esc(p.revision)+'">';
const titleField=(title='')=>'<label class="field">Nama program<input name="title" maxlength="90" required placeholder="Contoh: Majlis Akhir Tahun" value="'+esc(title)+'"></label>';
function importModal(p){
  openDialog(p?'Muat naik senarai nama':'Cipta program','<form data-form="read-list">'+(p?programField(p):titleField())+
    '<fieldset class="import-method"><legend>Cara masukkan nama</legend>'+
    '<label><input type="radio" name="source" value="file" checked>Muat naik fail</label>'+
    '<label><input type="radio" name="source" value="paste">Tampal manual</label></fieldset>'+
    '<div data-import-file><label class="field">Fail senarai nama<input name="file" type="file" accept="'+importFormats+'" required>'+
    '<small>PDF bertulis atau Word (.docx): satu nama setiap baris atau jadual dengan lajur Nama. CSV atau Excel (.xlsx): letakkan tajuk Nama pada baris pertama. Had 4 MB.</small></label></div>'+
    '<div data-import-paste hidden><label class="field">Tampal senarai nama<textarea name="names" rows="6" placeholder="Aina Sofea&#10;Farid Hakim" required disabled></textarea><small>Masukkan satu nama setiap baris.</small></label></div>'+
    button('Semak senarai','',{type:'submit',cls:'wide',symbol:'arrow'})+'<p class="form-error" role="alert"></p></form>');
}
function importPreview(p,title,names,previousEmails=new Map(p?.masterRoster?.map(m=>[m.name,m.email])??[]),previousParticipation=new Map(p?.masterRoster?.map(m=>[m.name,m.attending])??[])){
  openDialog('Semak senarai nama','<p>'+names.length+' baris dikesan. Betulkan ejaan atau padam baris yang tidak diperlukan.</p>'+
    '<form data-form="review-list">'+(p?programField(p):'<input type="hidden" name="title" value="'+esc(title)+'">')+
    '<label class="field">Satu nama setiap baris<textarea name="names" rows="7" required>'+esc(names.join('\n'))+'</textarea></label>'+
    button('Teruskan ke akses peserta','',{type:'submit',cls:'wide',symbol:'arrow'})+'<p class="form-error" role="alert"></p></form>');
  dialog.querySelector('form').rosterEmails=previousEmails;
  dialog.querySelector('form').rosterParticipation=previousParticipation;
}
function accessPreview(p,title,names,previousEmails=new Map(p?.masterRoster?.map(m=>[m.name,m.email])??[]),previousParticipation=new Map(p?.masterRoster?.map(m=>[m.name,m.attending])??[])){
  openDialog('Senarai Induk Ahli Organisasi','<form data-form="save-list">'+(p?programField(p):'<input type="hidden" name="title" value="'+esc(title)+'">')+
    (p?'<p class="list-warning">Perubahan ahli tidak hadir tidak mereset cabutan hadiah. Jika senarai peserta hadiah berubah, cabutan mungkin perlu direset. Sesi Kerusi & Meja aktif mengunci keahlian peserta hadir; kategori terbuka mengekalkan snapshot asal.</p>':'')+
    '<p>Daftar semua ahli organisasi dengan e-mel Google unik. Tandakan Hadir program bagi ahli yang menyertai cabutan hadiah dan tempat duduk. Semua ahli layak mengundi anugerah.</p>'+
    '<div class="actions">'+button('Tanda semua hadir','roster-all',{cls:'secondary'})+button('Tanda semua tidak hadir','roster-none',{cls:'secondary'})+'</div>'+
    '<details><summary>Tampal e-mel secara pukal</summary><label class="field">Satu e-mel setiap baris<textarea data-email-list rows="4"></textarea></label>'+button('Isikan pada baris nama','fill-roster-emails',{cls:'secondary'})+'</details><ol class="access-roster">'+
    names.map((name,index)=>'<li><input type="hidden" name="rosterName" value="'+esc(name)+'"><label class="field"><span>'+esc(name)+'</span><input name="rosterEmail" type="email" inputmode="email" maxlength="254" required aria-label="E-mel Google untuk '+esc(name)+'" value="'+esc(previousEmails.get(name))+'"><small id="email-error-'+index+'" class="form-error"></small></label><label class="roster-tag"><input type="checkbox" name="rosterPresent" value="'+index+'"'+((previousParticipation.get(name)??true)?' checked':'')+'> Hadir program</label><small>Jika tidak ditanda: Tidak hadir program</small></li>').join('')+'</ol>'+
    '<label class="roster-tag"><input type="checkbox" name="rosterAcknowledged" required> Saya telah menyemak status penyertaan semua ahli.</label><div class="actions">'+button('Kembali ke senarai','review-roster',{cls:'secondary'})+button(p?'Simpan senarai':'Cipta program','',{type:'submit',symbol:'check'})+'</div><p class="form-error" role="alert"></p></form>');
}

function rosterEmails(form,data,names){
  const inputs=Array.from(form.querySelectorAll('[name=rosterEmail]'));
  const emails=data.getAll('rosterEmail').map(value=>value.trim().toLowerCase());
  const mailbox=email=>{
    const at=email.lastIndexOf('@'),domain=email.slice(at+1);
    return at>0&&(domain==='gmail.com'||domain==='googlemail.com')?email.slice(0,at).split('+')[0].replaceAll('.','')+'@gmail.com':email;
  };
  const counts=new Map();
  for(const email of emails) counts.set(mailbox(email),(counts.get(mailbox(email))??0)+1);
  let firstError;
  inputs.forEach((input,index)=>{
    const email=emails[index]??'';
    const message=!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)?'Masukkan e-mel Google yang sah.':
      counts.get(mailbox(email))>1?'E-mel ini digunakan pada lebih daripada satu baris.':'';
    form.querySelector('#email-error-'+index).textContent=message;
    input.setAttribute('aria-describedby','email-error-'+index);
    if(message){input.setAttribute('aria-invalid','true');firstError??=input;}
    else input.removeAttribute('aria-invalid');
  });
  if(firstError||emails.length!==names.length){
    firstError?.focus();
    throw new Error('Semak e-mel pada baris yang ditandakan.');
  }
  return emails;
}
function renameModal(p){
  openDialog('Edit nama program','<form data-form="rename">'+programField(p)+titleField(p.title)+
    button('Simpan nama program','',{type:'submit',cls:'wide',symbol:'check'})+'<p class="form-error" role="alert"></p></form>');
}
function records(p,search){
  const rows=p.records.filter(e=>norm([e.giverName??e.name,e.email,e.recipient===null?'':e.recipientName??p.names[e.recipient]].join(' ')).includes(norm(search)));
  if(!rows.length) return '<div class="empty">'+(search?'Tiada rekod sepadan dengan carian.':'Rekod akan dipaparkan apabila peserta membuat cabutan.')+'</div>';
  return '<div class="table-wrap" tabindex="0" aria-label="Jadual rekod cabutan"><table role="table"><thead role="rowgroup"><tr role="row"><th role="columnheader">Peserta</th><th role="columnheader">Penerima</th><th role="columnheader">Status</th></tr></thead><tbody role="rowgroup">'+
    rows.map(e=>'<tr role="row"><td role="cell" class="record-person"><div>'+esc(e.giverName??e.name)+'</div><small>'+esc(e.email)+'</small></td><td role="cell" class="record-recipient"><span class="record-label" aria-hidden="true">Penerima hadiah</span><div>'+(e.recipient===null?'—':esc(e.recipientName??p.names[e.recipient]))+'</div></td><td role="cell" class="record-status">'+
      (e.status==='confirmed'?tag('Disahkan','','check'):tag('Belum disahkan','gold','clock'))+'</td></tr>').join('')+
    '</tbody></table></div>';
}
function programLink(p){
  const url=new URL(reviewLink(p),location.origin+location.pathname);
  url.searchParams.set('program',p.id);
  return url.href;
}
function qrGraphic(url){
  if(!window.drawQrModules) return '<span>Memuatkan kod QR…</span>';
  try {
    const modules=window.drawQrModules(url);
    const d=modules.flatMap((row,y)=>row.map((on,x)=>on?'M'+(x+4)+' '+(y+4)+'h1v1h-1z':'')).join('');
    const size=modules.length+8;
    return '<svg viewBox="0 0 '+size+' '+size+'" aria-label="Kod QR program" role="img" shape-rendering="crispEdges"><path fill="currentColor" d="'+d+'"/></svg>';
  } catch {return '<span>QR tidak tersedia</span>';}
}
function mountQr(p){
  if(!p||window.drawQrModules) return;
  const target=app.querySelector('.share-card .qr');
  if(!target) return;
  qrScript??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='qr.js';
    script.onload=resolve;
    script.onerror=()=>{script.remove();reject(new Error('Kod QR tidak dapat dimuatkan.'));};
    document.head.append(script);
  }).catch(error=>{qrScript=undefined;throw error;});
  qrScript.then(()=>{if(target.isConnected)target.innerHTML=qrGraphic(programLink(p));},()=>{
    if(target.isConnected)target.textContent='Kod QR tidak tersedia. Gunakan pautan program.';
  });
}
function admin(p){
  const header='<div class="admin-title"><h1>Panel urusetia</h1><p>Urus program, kongsi pautan penyertaan dan semak rekod cabutan.</p></div>';
  if(!p) return header+statusPanel('Program anda','Cipta program pertama dan masukkan senarai nama.','<div class="actions">'+button('Cipta program','create',{symbol:'plus'})+button('Muat semula program','refresh-programs',{cls:'secondary',symbol:'clock'})+'</div>');
  const count=confirmed(p), url=programLink(p);
  return header+'<div class="program-choice"><label class="field">Program<select id="admin-program">'+programsOptions(p.id)+'</select></label><div class="program-actions">'+button('Cipta program','create',{symbol:'plus'})+button('Edit nama program','rename',{cls:'secondary'})+button('Reset undian','reset',{cls:'danger-outline',disabled:!p.names.length})+'</div></div>'+
    '<div class="stats"><div class="stat"><strong>'+p.names.length+'</strong><span>Jumlah penerima</span></div><div class="stat"><strong>'+count+'</strong><span>Disahkan</span></div><div class="stat"><strong>'+(p.names.length-count)+'</strong><span>Belum selesai</span></div></div>'+
    note(retentionInfo(p))+
    '<div class="grid admin-grid"><div class="admin-tools"><section class="card share-card"><h2>Kongsi penyertaan</h2><p>'+(p.restricted?'Penyertaan terhad kepada e-mel yang didaftarkan.':'Pemegang pautan dengan akaun Google yang disahkan boleh melihat senarai dan memilih nama.')+'</p><div class="qr">'+qrGraphic(url)+'</div><label class="field">Pautan program<input type="url" value="'+esc(url)+'" readonly></label><div class="actions">'+button('Salin pautan','copy',{symbol:'link',cls:'secondary'})+'<a class="btn quiet" href="'+esc(url)+'">Buka paparan peserta</a></div></section>'+
    '<section class="card"><details class="advanced-tools"><summary>Pengurusan lanjutan</summary><div class="actions">'+button('Reset senarai nama','reset-list',{cls:'danger-outline',disabled:!p.names.length||Boolean(p.masterRoster)})+'</div><div class="actions">'+button('Ujian padanan','acceptance-test',{cls:'secondary',symbol:'check',disabled:p.names.length<2})+'</div></details></section></div>'+
    '<div class="admin-records"><section class="card"><h2>Senarai Induk Ahli Organisasi</h2><div class="actions">'+button('Muat naik senarai nama','import-list',{symbol:'file'})+(p.masterRoster?button('Edit senarai & status hadir','edit-master',{cls:'secondary'}):'')+'</div>'+(p.masterRoster?masterRosterSummary(p.masterRoster):'<p>Program legasi: muat naik semula senarai penuh untuk mengaktifkan Anugerah Bintang Popular.</p>')+'<h3>Peserta cabutan hadiah</h3>'+
    (p.names.length?'<details class="admin-name-list"><summary>Lihat '+p.names.length+' nama</summary><ul>'+p.names.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ul></details>':'<p>Belum ada nama. Muat naik fail untuk membuka cabutan.</p>')+'</section>'+
    '<section class="card"><div class="card-head"><h2>Rekod cabutan</h2>'+statusFor(p)+'</div><label class="field">Cari rekod<input id="record-search" type="search" placeholder="Nama peserta, e-mel atau penerima" value="'+esc(query)+'"></label><div id="records">'+records(p,query)+'</div><div class="actions">'+button('Muat semula rekod','refresh',{cls:'secondary',symbol:'clock'})+'</div></section></div></div>';
}
function resetModal(p,resetList=false){
  const detail=resetList
    ? 'Semua nama dan rekod cabutan untuk <strong>'+esc(p.title)+'</strong> akan dikosongkan. Muat naik senarai baharu untuk membuka semula cabutan.'
    : 'Semua cabutan untuk <strong>'+esc(p.title)+'</strong>, termasuk yang belum disahkan, akan dikosongkan. Peserta boleh mencabut semula menggunakan pautan yang sama.';
  openDialog(resetList?'Reset senarai nama?':'Reset undian?','<p>'+detail+'</p><p>Pusingan lama akan diarkibkan sehingga tamat tempoh simpanan program.</p><form data-form="'+(resetList?'reset-list':'reset')+'">'+programField(p)+'<div class="actions reset-actions">'+button('Batal','close',{cls:'secondary'})+button(resetList?'Ya, reset senarai nama':'Ya, reset undian','',{type:'submit',cls:'danger'})+'</div><p class="form-error" role="alert"></p></form>');
  dialog.querySelector('form [data-act="close"]').focus();
}
function route(url=location){
  const hash=url.hash;
  if(hash==='#/urus/anugerah') return {isAdmin:true,awards:true};
  if(hash==='#/anugerah') return {awards:true,step:'anugerah'};
  const awardMatch=/^#\/peserta\/([^/]+)\/anugerah\/?$/.exec(hash);
  if(awardMatch) return programIdPattern.test(awardMatch[1])?{id:awardMatch[1],awards:true,step:'anugerah'}:{invalid:true};
  if(hash==='#/urus/kerusi') return {isAdmin:true,seating:true};
  if(hash==='#/kerusi') return {seating:true,step:'kerusi'};
  const seatMatch=/^#\/peserta\/([^/]+)\/kerusi(?:\/([A-Za-z0-9_-]{32}))?$/.exec(hash);
  if(seatMatch) return programIdPattern.test(seatMatch[1])?{id:seatMatch[1],step:'kerusi',seating:true,token:seatMatch[2]}:{invalid:true};
  if(hash==='#/urus'||hash==='#/urus/') return {isAdmin:true};
  const match=/^#\/?peserta(?:\/([^/]+)(?:\/(undian))?)?\/?$/.exec(hash);
  if(hash&&!match) return {invalid:true};
  const id=match?.[1]??new URLSearchParams(url.search).get('program')??undefined;
  if(id!==undefined&&!programIdPattern.test(id)) return {invalid:true};
  return {id,step:match?.[2]};
}
function rememberParticipantRoute(){
  const {id,step,token}=route();
  if(!id) return;
  participantId=id;
  const url=new URL(location.href);
  url.searchParams.set('program',id);
  url.hash=participantHash(id,step,token);
  if(location.href!==url.href) history.replaceState(null,'',url);
  if(account&&mode) saveEntrySession();
}
function focusView(){
  if(!focusNewView) return;
  focusNewView=false;
  const heading=app.querySelector('h1, h2');
  heading?.setAttribute('tabindex','-1');
  heading?.focus?.({preventScroll:true});
}
function render(){
  clearTimeout(revealTimer);
  clearInterval(countdownTimer);
  clearTimeout(retentionTimer);
  const {isAdmin,step,invalid,seating:seatPage,awards:awardPage}=route();
  const p=program;
  const coordinator=Boolean(account&&mode==='coordinator');
  const showDraw=Boolean(account&&mode&&!isAdmin&&!invalid&&step==='undian'&&p?.own);
  document.body.classList.toggle('login-view',!account||!mode);
  document.body.classList.toggle('draw-view',showDraw);
  document.body.classList.toggle('coordinator-mode',coordinator);
  document.body.classList.toggle('admin-view',coordinator&&isAdmin);
  switchAccount.hidden=!account;
  switchMode.hidden=!account||!mode||showDraw;
  adminLink.hidden=!coordinator;
  if(seatingLink){
    seatingLink.hidden=!account||!mode||showDraw;
    seatingLink.href=coordinator&&isAdmin?'#/urus/kerusi':participantHash(route().id||participantId,'kerusi',seatPage?route().token:undefined);
    if(seatPage) seatingLink.setAttribute('aria-current','page'); else seatingLink.removeAttribute('aria-current');
  }
  if(awardsLink){
    awardsLink.hidden=!account||!mode||showDraw;
    awardsLink.href=coordinator&&isAdmin?'#/urus/anugerah':participantHash(route().id||participantId,'anugerah');
    if(awardPage) awardsLink.setAttribute('aria-current','page');else awardsLink.removeAttribute('aria-current');
  }
  const participantTarget=participantHash(isAdmin&&coordinator?adminId||participantId:participantId);
  participantLink.href=brandLink.href=participantTarget;
  if(coordinator&&isAdmin&&!seatPage&&!awardPage) adminLink.setAttribute('aria-current','page');
  else adminLink.removeAttribute('aria-current');
  if(!isAdmin&&!seatPage&&!awardPage) participantLink.setAttribute('aria-current','page');
  else participantLink.removeAttribute('aria-current');
  if(authProblem){
    app.innerHTML=loginPanel(authProblem);
    return;
  }
  if(!authenticated||loading&&!p&&!(seatPage&&seating)){
    app.innerHTML=!account||!mode?loginPanel('Sedang memuatkan…'):statusPanel('Cabut Nama','Sedang memuatkan…');
    return;
  }
  const entryButton='<div class="actions">'+button(account?'Pilih cara masuk':'Log masuk','login',{symbol:'google'})+'</div>';
  if(!account||!mode){
    const direct=Boolean(!isAdmin&&!invalid&&route().id);
    const action=direct?'<div class="actions entry-actions">'+
      button(account?'Teruskan ke program':'Log masuk dengan Google','login-participant',{symbol:'google',disabled:loginInProgress})+
      button('Masuk sebagai Penyelaras','login-coordinator',{cls:'secondary',disabled:loginInProgress})+
      '</div><p class="entry-error form-error" role="alert"></p>':entryButton;
    app.innerHTML=loginPanel(isAdmin?'Pilih Penyelaras untuk membuka panel urusetia.':'Gunakan akaun Google untuk menyertai cabutan hadiah.',action);
    return;
  }
  if(isAdmin&&!coordinator){
    app.innerHTML=statusPanel('Panel urusetia','Anda sedang menggunakan mod Pengguna. Pilih Penyelaras untuk membuka panel urusetia.',
      entryButton+'<a class="btn quiet" href="'+esc(participantTarget)+'">Kembali ke Peserta</a>');
    return;
  }
  if(invalid||(loadProblem&&(!showDraw||!drawNeedsCheck))){
    app.innerHTML=statusPanel('Cabut Nama',invalid?'Pautan program tidak sah. Semak pautan atau minta QR baharu daripada urusetia.':loadProblem,
      (invalid?'':refreshButton())+(isAdmin?'':programLinkForm()));
    return;
  }
  if(awardPage){
    app.innerHTML=renderAwards(awards,isAdmin);
    if(awards?.expiresAt)retentionTimer=setTimeout(refresh,Math.max(0,Math.min(awards.expiresAt-Date.now()-awards.clockOffset,2147483647)));
    return;
  }
  if(seatPage){
    app.innerHTML=renderSeating(seating,isAdmin);
    mountSeatingQr();
    if(seating?.result?.status==='pending'&&!loading){
      const result=seating.result;
      const remaining=(result.seat?result.confirmBy:result.revealAt)-Date.now()-seating.clockOffset;
      revealTimer=setTimeout(()=>refreshSeating({keep:true}),Math.max(250,remaining+50));
    }
    if(seating?.expiresAt) retentionTimer=setTimeout(refresh,Math.max(0,Math.min(seating.expiresAt-Date.now()-seating.clockOffset,2147483647)));
    return;
  }
  const active=document.activeElement;
  const recoverFocus=!focusNewView&&app.contains?.(active)&&active.id;
  app.innerHTML=isAdmin?admin(p):participant(p,showDraw);
  if(p?.expiresAt) retentionTimer=setTimeout(()=>{
    if(program!==p) return;
    if(p.expiresAt>serverNow(p)) return render();
    if(dialog.open) dialog.close();
    requestVersion++;
    loading=false;
    program=undefined;
    catalog=catalog.filter(entry=>entry.id!==p.id);
    if(isAdmin) refresh({reloadCatalog:true});
    else{
      loadProblem='Tempoh simpanan 30 hari untuk program ini telah tamat.';
      render();
    }
  },Math.max(0,Math.min(p.expiresAt-serverNow(p),2_147_483_647)));
  if(recoverFocus) document.getElementById(recoverFocus)?.focus({preventScroll:true});
  if(isAdmin) mountQr(p);
  const seconds=app.querySelector('.confirm-countdown');
  if(seconds&&p?.own&&!loading){
    countdownTimer=setInterval(()=>{
      const remaining=confirmationSeconds(p,p.own);
      seconds.textContent='('+remaining+'s)';
      if(!remaining){
        clearInterval(countdownTimer);
        // Back off if the server still reports the draw as pending, so the read quota is not used up.
        const delay=confirmPolls?Math.min(8000,500*2**(confirmPolls-1)):0;
        confirmPolls++;
        revealTimer=setTimeout(refresh,delay);
      }
    },150);
  }
}

function downloadResult(p,e){
  if(!e||!['pending','confirmed'].includes(e.status)) return;
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('2d');
  const width=880, pad=62;
  function lines(text,weight,size){
    context.font=weight+' '+size+'px system-ui, sans-serif';
    const result=[''];
    for(const word of text.split(' ')){
      const last=result.length-1;
      const joined=result[last]?result[last]+' '+word:word;
      if(context.measureText(joined).width<=width-pad*2){result[last]=joined;continue;}
      if(result[last]) result.push('');
      for(const char of word){
        const j=result.length-1;
        if(context.measureText(result[j]+char).width>width-pad*2) result.push(char);
        else result[j]+=char;
      }
    }
    return result;
  }
  const fields=[
    ['CABUT NAMA','700',24,'#30644e',34,10],
    [p.title,'650',40,'#17382e',51,48],
    ['PENERIMA HADIAH','700',23,'#30644e',32,9],
    [e.recipientName??p.names[e.recipient],'750',53,'#17382e',63,36],
    ['Dicabut oleh '+(e.giverName??e.name),'500',27,'#50665a',38,21],
    [e.status==='confirmed'?'Cabutan disahkan':'Cabutan belum disahkan','650',24,'#30644e',34,0]
  ].map(([value,weight,size,color,lineHeight,gap])=>({text:lines(value,weight,size),weight,size,color,lineHeight,gap}));
  canvas.width=width;
  canvas.height=pad*2+fields.reduce((sum,f)=>sum+f.text.length*f.lineHeight+f.gap,0);
  context.fillStyle='#eaf3e7';
  context.fillRect(0,0,canvas.width,canvas.height);
  context.fillStyle='#174937';
  context.fillRect(0,0,canvas.width,14);
  let y=pad;
  context.textBaseline='top';
  for(const field of fields){
    context.font=field.weight+' '+field.size+'px system-ui, sans-serif';
    context.fillStyle=field.color;
    for(const line of field.text){
      context.fillText(line,pad,y);
      y+=field.lineHeight;
    }
    y+=field.gap;
  }
  const image=canvas.toDataURL('image/png');
  openDialog('Simpan keputusan','<img class="download-preview" alt="Imej keputusan cabutan" src="'+image+'"><div class="actions"><a class="btn" href="'+image+'" download="keputusan-cabutan.png">'+icon('download')+'Simpan PNG</a></div>');
}
async function acceptanceTest(p){
  const result=await request('acceptance',p);
  openDialog('Ujian penerimaan','<div class="result acceptance-result"><strong>'+result.passed+' / 12 simulasi lulus</strong><p>'+result.count+' penerima unik. Padanan tersimpan turut disemak.</p></div>');
}
function canDraw(){
  return app.querySelector('#draw-consent')?.checked&&app.querySelector('#draw-name-confirmed')?.checked;
}
switchAccount.addEventListener('click',logout);
switchMode.addEventListener('click',login);

app.addEventListener('click',async ev=>{
  const btn=ev.target.closest('[data-act]');
  if(!btn||btn.disabled) return;
  const action=btn.dataset.act;
  const p=program;
  const version=requestVersion;
  try {
    if(action==='login') return login();
    if(action==='login-participant') return enterMode('user',btn);
    if(action==='login-coordinator') return enterMode('coordinator',btn);
    if(action==='logout') return await logout();
    if(action.startsWith('seat-')) return await seatingAction(action,btn);
    if(action.startsWith('award-')) return await awardAction(action,btn);
    if((action==='refresh'||action==='refresh-programs')&&!loading){
      drawReadRetries=0;
      return await refresh({reloadCatalog:action==='refresh-programs'});
    }
    if(route().isAdmin&&account&&mode==='coordinator'){
      if(action==='create') return importModal();
      if(!p) return;
      if(action==='import-list') return importModal(p);
      if(action==='edit-master'&&p.masterRoster)return importPreview(p,p.title,p.masterRoster.map(m=>m.name));
      if(action==='rename') return renameModal(p);
      if(action==='acceptance-test'){
        btn.disabled=true;
        return await acceptanceTest(p);
      }
      if(action==='reset'||action==='reset-list') return resetModal(p,action==='reset-list');
      if(action==='copy'){
        try{
          await navigator.clipboard.writeText(programLink(p));
          toast('Pautan program disalin.');
        }catch{
          openDialog('Pautan program','<label class="field">Salin pautan ini<input readonly value="'+esc(programLink(p))+'"></label>');
          dialog.querySelector('input').select();
        }
        return;
      }
    }
    if(!p||!account||loading) return;
    if(action==='accept-name'){
      const draft=nameDraft(p);
      if(!draft.name) return;
      btn.disabled=true;
      if(!p.own){
        const claim={row:draft.row,expectedName:p.names[draft.row]};
        if(editedName!==undefined) claim.name=editedName;
        const data=await request('claim',p,claim);
        if(version!==requestVersion) return;
        adopt(data);
      }
      claimProblem='';
      nameChoice=editedName=undefined;
      if(location.hash===drawLink(p)) render();
      else location.hash=drawLink(p);
    }
    if(action==='edit-name'){
      const draft=nameDraft(p);
      if(draft.row===undefined) return;
      const help=(p.own?.revealAt?'Nama pada rekod cabutan asal kekal. Pembetulan ini digunakan pada senarai semasa. ':'')+'Hanya pembetulan ejaan dibenarkan. Minta urusetia mengemas kini nama yang berbeza.';
      return openDialog('Edit nama anda','<form data-form="edit-name">'+nameField('Nama penuh',draft.name,help)+button('Simpan nama','',{type:'submit',cls:'wide',symbol:'check'})+'<p class="form-error" role="alert"></p></form>');
    }
    if(action==='download') return downloadResult(p,selected(p));
    if(action==='draw'||action==='confirm'){
      if(action==='draw'&&!canDraw()) return;
      btn.disabled=true;
      if(route().step!=='undian') return;
      const data=await request(action,p,action==='draw'?{agreed:true,confirmedName:p.own.name}:{});
      if(version===requestVersion&&program?.id===data.id&&program.revision===data.revision){
        adopt(data);
        if(action==='confirm') await refresh();
        else render();
      }
    }
  }catch(error){
    if(action==='accept-name'&&version===requestVersion&&['functions/already-exists','functions/failed-precondition'].includes(error.code)){
      claimProblem=error.code==='functions/already-exists'?'Nama sudah dipilih. Pilih semula daripada senarai terkini.':'Senarai telah berubah. Semak nama anda semula.';
      nameChoice=editedName=undefined;
      await refresh();
      app.querySelector('#participant-name')?.focus?.();
    }else if(action==='draw'&&version===requestVersion&&temporaryFailure(error)){
      drawNeedsCheck=true;
      await refresh();
    }else if(version===requestVersion) toast(error.message);
  }finally{
    if(btn.isConnected&&action!=='draw') btn.disabled=false;
    if(btn.isConnected&&action==='draw') btn.disabled=!canDraw();
  }
});
dialog.addEventListener('click',ev=>{
  const action=ev.target.closest('[data-act]')?.dataset.act;
  if(action==='close') dialog.close();
  if(action==='fill-roster-emails'){
    const form=ev.target.closest('form');
    const emails=form.querySelector('[data-email-list]').value.trim().split(/\r\n|\n|\r/).map(email=>email.trim());
    const inputs=Array.from(form.querySelectorAll('[name=rosterEmail]'));
    const feedback=form.querySelector('p.form-error');
    if(emails.length!==inputs.length||emails.some(email=>!email)){
      feedback.textContent='Tampal satu e-mel bagi setiap nama, tanpa baris kosong.';
      return;
    }
    inputs.forEach((input,index)=>{
      input.value=emails[index];
      input.removeAttribute('aria-invalid');
      form.querySelector('#email-error-'+index).textContent='';
    });
    feedback.textContent='';
    inputs[0]?.focus();
  }
  if(action==='roster-all'||action==='roster-none'){
    for(const field of ev.target.closest('form').querySelectorAll('[name=rosterPresent]'))field.checked=action==='roster-all';
  }
  if(action==='review-roster'){
    const form=ev.target.closest('form');
    const data=new FormData(form);
    const hasTarget=data.get('program');
    if(!hasTarget||program?.id===hasTarget&&program.revision===data.get('revision')){
      const names=data.getAll('rosterName');
      const emails=Array.from(form.querySelectorAll('[name=rosterEmail]'),input=>input.value);
      const present=new Set(data.getAll('rosterPresent').map(Number));
      importPreview(hasTarget?program:null,data.get('title'),names,new Map(names.map((name,index)=>[name,emails[index]])),new Map(names.map((name,index)=>[name,present.has(index)])));
    }
  }
  if(action==='login-user'||action==='login-coordinator'){
    enterMode(action==='login-user'?'user':'coordinator');
  }
});

dialog.addEventListener('change',ev=>{
  if(ev.target.name!=='source') return;
  const form=ev.target.form;
  const paste=ev.target.value==='paste';
  form.querySelector('[data-import-file]').hidden=paste;
  form.querySelector('[data-import-paste]').hidden=!paste;
  form.elements.file.disabled=paste;
  form.elements.names.disabled=!paste;
  form.querySelector('.form-error').textContent='';
});
app.addEventListener('change',ev=>{
  if(ev.target.name==='seat-mode'){
    const fields=ev.target.form?.querySelector('[data-seat-assignments]');
    if(fields){fields.hidden=ev.target.value!=='PRE_ASSIGNED'; for(const input of fields.querySelectorAll('input')) input.disabled=fields.hidden;}
    return;
  }
  if((route().seating||route().awards)&&ev.target.id!=='admin-program')return;
  if(ev.target.matches('.draw-consent input')){
    app.querySelector('[data-act="draw"]').disabled=!canDraw();
    return;
  }
  if(ev.target.id==='participant-name'){
    nameChoice=ev.target.value===''?undefined:Number(ev.target.value);
    editedName=undefined;
    claimProblem='';
    render();
    document.querySelector('#participant-name')?.focus?.();
    return;
  }
  if(ev.target.id!=='admin-program') return;
  adminId=ev.target.value;
  adminHintTrusted=true;
  program=undefined;
  query='';
  refresh();
});
app.addEventListener('input',ev=>{
  if(ev.target.id!=='record-search') return;
  query=ev.target.value;
  document.querySelector('#records').innerHTML=records(program,query);
});
async function submit(ev){
  const form=ev.target.closest('[data-form]');
  if(!form) return;
  ev.preventDefault();
  const btn=form.querySelector('[type="submit"]');
  if(btn.disabled||!account) return;
  const data=new FormData(form);
  const action=form.dataset.form;
  const p=program;
  const version=requestVersion;
  const target=data.get('program');
  btn.disabled=true;
  try {
    if(target&&(p?.id!==target||p.revision!==data.get('revision'))) throw new Error('Program telah berubah. Buka dialog semula.');
    if(action==='edit-name'&&p&&!route().isAdmin){
      const name=clean(data.get('name'));
      if(!name) throw new Error('Masukkan nama penuh anda.');
      if(p.own){
        const updated=await request('edit',p,{name});
        if(version!==requestVersion) return;
        adopt(updated);
      }else editedName=name;
      dialog.close();render();return;
    }
    if(!route().isAdmin||mode!=='coordinator') return;
    if(action==='read-list'){
      const title=target?p.title:clean(data.get('title')??'');
      if(!title) throw new Error('Masukkan nama program.');
      const names=data.get('source')==='paste'?splitNames(data.get('names')):await (await import('./roster-import.mjs')).readNames(data.get('file'));
      if(names.length<2) throw new Error('Masukkan sekurang-kurangnya dua nama penerima.');
      if(dialog.open&&form.isConnected) importPreview(target?p:null,title,names);
      return;
    }
    if(action==='review-list'){
      accessPreview(target?p:null,data.get('title'),validateNames(splitNames(data.get('names'))),form.rosterEmails,form.rosterParticipation);
      return;
    }
    if(action==='save-list'){
      const names=validateNames(data.getAll('rosterName'));
      if(data.get('rosterAcknowledged')!=='on')throw Error('Sahkan status penyertaan semua ahli.');
      const emails=rosterEmails(form,data,names);
      const present=new Set(data.getAll('rosterPresent').map(Number));
      const participation=names.map((_,i)=>present.has(i));
      if(target){
        const payload={names,emails,participation,masterRevision:p.masterRevision};
        try{await request('replace-master',p,payload);}
        catch(error){
          if(error.code!=='functions/failed-precondition'||!error.message.includes('Sahkan reset secara jelas'))throw error;
          if(!window.confirm('Perubahan peserta hadiah akan mengarkibkan pusingan semasa dan membolehkan cabutan semula. Teruskan reset?'))return;
          if(version!==requestVersion)return;
          await request('replace-master',p,{...payload,confirmGiftReset:true});
        }
      }
      else{
        const details=JSON.stringify([data.get('title'),names,emails,participation]);
        if(form.dataset.submission!==details){
          form.dataset.submission=details;
          form.dataset.operationId=crypto.randomUUID();
        }
        const created=await firebase.call('create-master',{title:data.get('title'),names,emails,participation,operationId:form.dataset.operationId});
        if(version!==requestVersion) return;
        adminId=created.id;
      }
    }else if(action==='rename'&&target) await request('rename',p,{title:data.get('title')});
    else if((action==='reset'||action==='reset-list')&&target) await request(action,p);
    else return;
    if(version!==requestVersion) return;
    query='';
    dialog.close();
    await refresh({reloadCatalog:action==='rename'||action==='save-list'&&!target});
    toast('Perubahan disimpan.');
  }catch(error){
    form.querySelector('p.form-error').textContent=error.message;
  }finally{btn.disabled=false;}
}
dialog.addEventListener('submit',submit);
app.addEventListener('submit',ev=>{
  const awardForm=route().awards?ev.target.closest('[data-award-form]'):null;
  if(awardForm?.dataset?.awardForm){ev.preventDefault();return submitAward(awardForm);}
  const seatForm=route().seating?ev.target.closest('[data-seat-form]'):null;
  if(seatForm?.dataset?.seatForm){ev.preventDefault();return submitSeating(seatForm);}
  const form=ev.target.closest('[data-form="join-program"]');
  if(!form) return;
  ev.preventDefault();
  let destination;
  try {
    const url=new URL(form.elements.link.value.trim(),location.href);
    if(url.protocol==='https:'||url.protocol==='http:') destination=route(url);
  } catch { /* Paparkan mesej semakan pautan di bawah. */ }
  if(!destination?.id){
    form.querySelector('.form-error').textContent='Gunakan pautan peserta yang dikongsi oleh urusetia.';
    return;
  }
  history.replaceState(null,'',destination.awards?participantHash(destination.id,'anugerah'):destination.seating?participantHash(destination.id,'kerusi',destination.token):route().awards?participantHash(destination.id,'anugerah'):route().seating?participantHash(destination.id,'kerusi'):programLink({id:destination.id}));
  rememberParticipantRoute();
  program=undefined;
  nameChoice=editedName=undefined;
  claimProblem='';
  focusNewView=true;
  refresh();
});
window.addEventListener('hashchange',()=>{
  if(dialog.open) dialog.close();
  program=undefined;
  nameChoice=editedName=undefined;
  claimProblem='';
  focusNewView=true;
  rememberParticipantRoute();
  refresh({reloadCatalog:route().isAdmin});
  window.scrollTo(0,0);
});



function adoptSeating(value){seating={...value,clockOffset:value.now-Date.now()};}
async function refreshSeating({reloadCatalog=false,keep=false}={}){
  const version=++requestVersion;
  const r=route();
  program=undefined;
  if(!keep)seating=undefined;
  loadProblem='';
  loading=Boolean(account&&mode&&(r.isAdmin?mode==='coordinator':r.id));
  render();
  if(!loading){focusView();return;}
  try{
    let id=r.id;
    if(r.isAdmin){
      const owned=reloadCatalog||!catalogLoaded?await firebase.call('list'):catalog;
      if(version!==requestVersion)return;
      catalog=owned;catalogLoaded=true;
      id=owned.some(p=>p.id===adminId)?adminId:owned[0]?.id;
      adminId=id??'';adminHintTrusted=Boolean(id);saveEntrySession();
    }
    if(id){
      const value=await firebase.call('seat-get',{id,ownerView:Boolean(r.isAdmin),token:r.token});
      if(version!==requestVersion)return;
      adoptSeating(value);
    }
  }catch(error){if(version===requestVersion)loadProblem=error.message||'Tempat duduk tidak dapat dimuatkan.';}
  finally{if(version===requestVersion){loading=false;render();focusView();}}
}
function seatNumbers(seat){
  return '<div class="seat-ticket result" role="status"><div><small>NO. MEJA</small><strong>'+esc(String(seat.table).padStart(2,'0'))+'</strong></div><div><small>NO. KERUSI</small><strong>'+esc(String(seat.chair).padStart(2,'0'))+'</strong></div></div>';
}
function renderSeating(s,owner){
  const header='<div class="admin-title"><h1>KERUSI &amp; MEJA</h1><p>Pengurusan tempat duduk program.</p></div>';
  if(owner){
    const selector='<div class="program-choice"><label class="field">Program<select id="admin-program">'+programsOptions(adminId)+'</select></label><a class="btn secondary" href="#/urus">Kembali ke Urusetia</a></div>';
    if(!s)return header+selector+statusPanel('Program anda','Cipta program dan senarai nama melalui Urusetia.');
    if(!s.mode){
      if(!s.names?.length)return header+selector+statusPanel('Senarai kosong','Muat naik senarai peserta melalui Urusetia dahulu.');
      const emailFields=s.needsEmails?'<h3>E-mel Google peserta</h3><p>Masukkan e-mel unik untuk memastikan setiap peserta hanya memilih nama sendiri.</p><ol class="access-roster">'+s.names.map(n=>'<li><label class="field">'+esc(n)+'<input name="seat-email" type="email" maxlength="254" required></label></li>').join('')+'</ol>':'';
      const rows=s.names.map((n,i)=>'<tr><td>'+esc(n)+'</td><td><input name="seat-table" type="number" min="1" max="250" required disabled aria-label="Meja '+esc(n)+'" value="'+(Math.floor(i/8)+1)+'"></td><td><input name="seat-chair" type="number" min="1" max="50" required disabled aria-label="Kerusi '+esc(n)+'" value="'+(i%8+1)+'"></td></tr>').join('');
      return header+selector+'<section class="card"><h2>Tetapkan kaedah</h2><p>Pilih satu kaedah. Senarai dan kaedah akan dikunci setelah sesi dibuka. Reset undian hadiah tidak mengubah sesi ini.</p><form data-seat-form="configure"><fieldset class="import-method"><legend>Kaedah tempat duduk</legend><label><input type="radio" name="seat-mode" value="RANDOM_DRAW" checked> Pilihan 1 — Cabutan rawak (tanpa QR)</label><label><input type="radio" name="seat-mode" value="PRE_ASSIGNED"> Pilihan 2 — Penempatan ditetapkan (QR kehadiran)</label></fieldset><div class="seat-capacity"><label class="field">Jumlah meja<input type="number" name="tables" min="1" max="250" required value="'+Math.ceil(s.names.length/8)+'"></label><label class="field">Kerusi setiap meja<input type="number" name="chairs" min="1" max="50" required value="8"></label></div>'+emailFields+'<div data-seat-assignments hidden><h3>Penempatan peserta</h3><p>Semak setiap kombinasi meja dan kerusi sebelum mengaktifkan sesi.</p><div class="table-wrap"><table class="seat-table"><thead><tr><th>Nama</th><th>Meja</th><th>Kerusi</th></tr></thead><tbody>'+rows+'</tbody></table></div></div><label class="draw-consent"><input type="checkbox" required name="locked"> Saya mengesahkan tetapan ini dan faham ia tidak boleh ditukar selepas sesi dibuka.</label><button class="btn" type="submit">Aktifkan sesi</button><p class="form-error" role="alert"></p></form></section>';
    }
    const assigned=s.mode==='PRE_ASSIGNED';
    const done=s.rows.filter(r=>assigned?r.result?.attendanceAt!=null:r.result?.status==='confirmed').length;
    const qrUrl=s.qr?new URL(participantHash(s.id,'kerusi',s.qr.token),location.origin+location.pathname).href:null;
    const qr=assigned?'<section class="card"><h2>QR kehadiran</h2><p>Peserta imbas QR, pilih nama dan sahkan kehadiran sebelum nombor tempat duduk dipaparkan. QR sah sehingga 8 jam atau tamat tempoh program.</p>'+(qrUrl?'<div class="qr seating-qr" data-url="'+esc(qrUrl)+'">'+qrGraphic(qrUrl)+'</div><label class="field">Pautan QR<input readonly value="'+esc(qrUrl)+'"></label><p>Tamat: '+esc(retentionDate.format(new Date(s.qr.expiresAt)))+'</p>':'<p>Tiada QR aktif.</p>')+'<div class="actions">'+button('JANA QR','seat-qr',{symbol:'plus'})+(qrUrl?button('Batalkan QR','seat-revoke-qr',{cls:'danger-outline'}):'')+'</div><p>Menjana QR baharu membatalkan QR terdahulu.</p></section>':'';
    return header+selector+'<section class="card"><h2>'+esc(s.title)+'</h2><p>'+ (assigned?'Penempatan ditetapkan':'Cabutan rawak — tiada QR tempat duduk')+' · '+s.tables+' meja × '+s.chairs+' kerusi</p><div class="stats"><div class="stat"><strong>'+s.rows.length+'</strong><span>Peserta</span></div><div class="stat"><strong>'+done+'</strong><span>'+(assigned?'Hadir':'Disahkan')+'</span></div><div class="stat"><strong>'+(s.rows.length-done)+'</strong><span>Belum selesai</span></div></div><a class="btn secondary" href="'+participantHash(s.id,'kerusi')+'">Paparan peserta</a></section>'+qr+'<section class="card"><h2>'+(assigned?'Rekod kehadiran':'Rekod cabutan tempat duduk')+'</h2><div class="table-wrap"><table class="seat-table"><thead><tr><th>Nama</th><th>Meja</th><th>Kerusi</th><th>Status</th>'+(assigned?'<th>Masa hadir</th>':'')+'</tr></thead><tbody>'+s.rows.map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+esc(r.seat?.table??'—')+'</td><td>'+esc(r.seat?.chair??'—')+'</td><td>'+(r.result?.status==='confirmed'?(assigned?'Hadir':'Disahkan'):r.result?'Belum disahkan':assigned?'Belum hadir':'Belum mencabut')+'</td>'+(assigned?'<td>'+ (r.result?.attendanceAt!=null?esc(retentionDate.format(new Date(r.result.attendanceAt))):'—')+'</td>':'')+'</tr>').join('')+'</tbody></table></div>'+button('Muat semula rekod','refresh',{cls:'secondary',symbol:'clock'})+'</section>';
  }
  if(!s)return header+statusPanel('Sertai program','Buka pautan program daripada urusetia. Untuk penempatan ditetapkan, imbas QR kehadiran.',programLinkForm());
  if(!s.mode)return header+statusPanel(esc(s.title),'Modul tempat duduk belum diaktifkan.',refreshButton());
  const assigned=s.mode==='PRE_ASSIGNED';
  if(s.result){
    const result=s.result;
    if(!result.seat)return header+'<section class="card participant-card">'+drawAnimation(Math.max(0,result.revealAt-Date.now()-s.clockOffset)).replace('Sedang mencabut nama…','Sedang mencabut tempat duduk…')+'</section>';
    return header+'<section class="card participant-card"><h2>'+ (assigned?'Kehadiran direkodkan':result.status==='confirmed'?'Cabutan disahkan':'Keputusan cabutan')+'</h2><p>'+esc(s.title)+' · '+esc(s.name)+'</p>'+seatNumbers(result.seat)+(assigned?'<p>Waktu hadir: '+esc(retentionDate.format(new Date(result.attendanceAt)))+'</p>':result.status==='pending'?'<p>Keputusan disahkan secara automatik selepas 10 saat.</p>'+button('Sahkan tempat duduk','seat-confirm',{symbol:'check'}):'')+'<p>Keputusan anda kekal sama apabila dibuka semula.</p></section>';
  }
  if(assigned&&!s.qrValid)return header+statusPanel(esc(s.title),'Imbas QR kehadiran yang masih sah daripada urusetia untuk mendapatkan nombor meja dan kerusi.',refreshButton());
  return header+'<section class="card participant-card"><h2>'+esc(s.title)+'</h2><p>'+ (assigned?'Pilih nama anda dan sahkan kehadiran.':'Pilih nama anda dan cabut tempat duduk secara rawak.')+'</p><form data-seat-form="'+(assigned?'checkin':'draw')+'"><label class="field">Pilih nama anda<select name="row" required><option value="">Pilih nama</option><option value="'+s.row+'">'+esc(s.name)+'</option></select></label><label class="draw-consent"><input type="checkbox" name="confirmed" required> '+(assigned?'Saya mengesahkan kehadiran saya.':'Saya sahkan nama saya dan bersetuju dengan cabutan.')+'</label><button type="submit" class="btn">'+(assigned?'SAHKAN KEHADIRAN':'CABUT NO. MEJA &amp; KERUSI')+'</button><p class="form-error" role="alert"></p></form></section>';
}
function mountSeatingQr(){
  const target=app.querySelector('.seating-qr');
  if(!target||window.drawQrModules)return;
  qrScript??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='qr.js';
    script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('QR tidak tersedia.'));};
    document.head.append(script);
  }).catch(error=>{qrScript=undefined;throw error;});
  qrScript.then(()=>{if(target.isConnected)target.innerHTML=qrGraphic(target.dataset.url);},()=>{if(target.isConnected)target.textContent='QR tidak tersedia. Cuba muat semula.';});
}
async function seatingAction(action,btn){
  if(!seating||loading||!account)return;
  if(action==='seat-revoke-qr'&&!window.confirm('Batalkan QR kehadiran semasa?'))return;
  if(action==='seat-qr'&&seating.qr&&!window.confirm('Jana QR baharu dan batalkan QR lama?'))return;
  const current=seating,version=requestVersion;
  btn.disabled=true;
  try{
    const value=await firebase.call(action,{id:current.id,token:route().token});
    if(version===requestVersion){if(action==='seat-confirm'){adoptSeating(value);render();}else await refresh();}
  }catch(error){if(version===requestVersion)toast(error.message);}
  finally{if(btn.isConnected)btn.disabled=false;}
}
async function submitSeating(form){
  if(!seating||loading||!account)return;
  const s=seating, version=requestVersion, data=new FormData(form), btn=form.querySelector('[type="submit"]');
  if(btn.disabled)return;
  btn.disabled=true;
  try{
    let action,payload;
    if(form.dataset.seatForm==='configure'){
      const mode=data.get('seat-mode');
      if(data.get('locked')!=='on')throw Error('Sahkan tetapan dahulu.');
      action='seat-configure';
      payload={revision:s.revision,mode,tables:Number(data.get('tables')),chairs:Number(data.get('chairs'))};
      if(s.needsEmails)payload.emails=data.getAll('seat-email');
      if(mode==='PRE_ASSIGNED'){
        const tables=data.getAll('seat-table'),chairs=data.getAll('seat-chair');
        payload.assignments=tables.map((t,i)=>({table:Number(t),chair:Number(chairs[i])}));
      }
    }else{
      action=form.dataset.seatForm==='checkin'?'seat-checkin':'seat-draw';
      if(data.get('row')===''||data.get('confirmed')!=='on')throw Error('Pilih nama dan sahkan dahulu.');
      payload={row:Number(data.get('row')),expectedName:s.name,confirmed:true,token:route().token};
    }
    const value=await firebase.call(action,{id:s.id,...payload});
    if(version===requestVersion){if(action==='seat-configure')await refresh();else{adoptSeating(value);render();}}
  }catch(error){if(version===requestVersion){if(temporaryFailure(error))await refresh();else form.querySelector('.form-error').textContent=error.message;}}
  finally{if(btn.isConnected)btn.disabled=false;}
}


function masterRosterSummary(members){
  const count=members.filter(m=>m.attending).length;
  return '<div class="stats"><div class="stat"><strong>'+members.length+'</strong><span>Jumlah ahli</span></div><div class="stat"><strong>'+count+'</strong><span>Hadir program</span></div><div class="stat"><strong>'+(members.length-count)+'</strong><span>Tidak hadir</span></div></div><details><summary>Lihat semua ahli</summary><div class="table-wrap"><table><thead><tr><th>Nama</th><th>Status penyertaan</th></tr></thead><tbody>'+members.map(m=>'<tr><td>'+esc(m.name)+'</td><td>'+(m.attending?'Hadir program':'Tidak hadir program')+'</td></tr>').join('')+'</tbody></table></div></details>';
}
async function refreshAwards({reloadCatalog=false}={}){
  const version=++requestVersion,r=route();
  awards=awardSelection=program=seating=undefined;loadProblem='';
  loading=Boolean(account&&mode&&(r.isAdmin?mode==='coordinator':r.id));render();
  if(!loading){focusView();return;}
  try{
    let id=r.id;
    if(r.isAdmin){
      const owned=reloadCatalog||!catalogLoaded?await firebase.call('list'):catalog;
      if(version!==requestVersion)return;
      catalog=owned;catalogLoaded=true;id=owned.some(p=>p.id===adminId)?adminId:owned[0]?.id;
      adminId=id??'';adminHintTrusted=Boolean(id);saveEntrySession();
    }
    if(id){
      const value=await firebase.call('award-get',{id,ownerView:Boolean(r.isAdmin)});
      if(version!==requestVersion)return;
      awards={...value,clockOffset:value.now-Date.now()};
    }
  }catch(error){if(version===requestVersion)loadProblem=error.message||'Anugerah tidak dapat dimuatkan.';}
  finally{if(version===requestVersion){loading=false;render();focusView();}}
}
const awardButton=(label,action,id,disabled=false,secondary=false)=>'<button type="button" class="btn '+(secondary?'secondary':'')+'" data-act="'+action+'" data-category="'+esc(id)+'"'+(disabled?' disabled':'')+'>'+esc(label)+'</button>';
function awardResults(c){
  if(!c.complete||!Array.isArray(c.results))return '<div class="award-locked" role="status">'+icon('shield')+'<strong>KEPUTUSAN DIKUNCI</strong><p>Menunggu '+(c.eligible-c.voted)+' ahli. Graf, juara dan PDF hanya tersedia selepas 100% undian.</p></div>';
  const winners=c.results.filter(r=>r.rank===1);
  return '<div class="award-winner"><small>'+(winners.length>1?'KEPUTUSAN SERI':'JUARA KATEGORI')+'</small><strong>'+winners.map(r=>esc(r.name)).join(' · ')+'</strong><span>'+winners[0].votes+' undian</span></div><div class="award-rank">'+c.results.map(r=>'<div><div class="award-rank-label"><span>'+r.rank+'. '+esc(r.name)+'</span><strong>'+r.votes+' undi ('+(r.votes/c.voted*100).toFixed(1)+'%)</strong></div><progress aria-label="'+esc(r.name)+'" value="'+r.votes+'" max="'+c.voted+'"></progress></div>').join('')+'</div>'+awardButton('MUAT TURUN PDF KATEGORI','award-report',c.id);
}
function renderAwards(s,owner){
  const header='<section class="award-hero"><div><p>UNDIAN RAHSIA AHLI ORGANISASI</p><h1>ANUGERAH BINTANG POPULAR</h1>'+(s?'<p>'+esc(s.title)+'</p>':'')+'</div></section>';
  if(owner){
    const selector='<div class="program-choice"><label class="field">Program<select id="admin-program">'+programsOptions(adminId)+'</select></label><a class="btn secondary" href="#/urus">Kembali ke Urusetia</a></div>';
    if(!s)return header+selector+statusPanel('Program anda','Cipta program melalui Urusetia dahulu.');
    if(!s.hasRoster)return header+selector+statusPanel('Senarai Induk diperlukan','Muat naik semua nama dan e-mel ahli melalui Urusetia sebelum mencipta kategori.');
    const link=new URL(participantHash(s.id,'anugerah'),location.origin+location.pathname).href;
    const form='<section class="card"><h2>Cipta kategori</h2><p>Pilih calon daripada semua ahli, termasuk yang tidak hadir program. Kelayakan pengundi dikunci apabila kategori dibuka.</p><form data-award-form="create"><label class="field">Nama kategori<input name="name" maxlength="100" required></label><label class="field">Penerangan<textarea name="description" maxlength="400" rows="2"></textarea></label><label class="roster-tag"><input type="checkbox" name="selfVote"> Benarkan undi diri sendiri</label><fieldset><legend>Senarai calon</legend><div class="actions">'+button('Pilih semua calon','award-all',{cls:'secondary'})+button('Kosongkan pilihan','award-none',{cls:'secondary'})+'</div><div class="award-nominees">'+s.members.map(m=>'<label class="roster-tag"><input type="checkbox" name="nominee" value="'+esc(m.id)+'" checked> '+esc(m.name)+(m.attending?'':' (tidak hadir program)')+'</label>').join('')+'</div></fieldset><button class="btn" type="submit">Cipta kategori draf</button><p class="form-error" role="alert"></p></form></section>';
    const allComplete=s.categories.length>0&&s.categories.every(c=>c.complete);
    return header+selector+'<section class="card"><h2>Dashboard penyelaras</h2><div class="stats"><div class="stat"><strong>'+s.members.length+'</strong><span>Ahli dalam senarai semasa</span></div><div class="stat"><strong>'+s.categories.length+'</strong><span>Kategori</span></div><div class="stat"><strong>'+s.categories.filter(c=>c.complete).length+'</strong><span>Kategori selesai</span></div></div><label class="field">Pautan undian organisasi<input readonly value="'+esc(link)+'"></label><div class="actions"><a class="btn secondary" href="'+esc(link)+'">Undi sebagai ahli</a>'+button('Muat semula progress','refresh',{cls:'secondary'})+awardButton('MUAT TURUN PDF KESELURUHAN','award-report','all',!allComplete)+'</div><p>Keputusan hanya tersedia selepas semua ahli dalam snapshot kategori mengundi.</p></section>'+form+s.categories.map(c=>{
      const draft=c.status==='DRAFT';
      const controls=draft?awardButton('Buka undian','award-open',c.id,c.rosterStale)+awardButton('Padam draf','award-delete-draft',c.id,false,true):c.complete?'':c.status==='OPEN'?awardButton('Tutup sementara','award-close',c.id,false,true):awardButton('Buka semula','award-open',c.id);
      return '<section class="card award-category"><div class="card-head"><h2>'+esc(c.name)+'</h2>'+tag(c.complete?'Selesai':draft?'Draf':c.status==='OPEN'?'Dibuka':'Ditutup')+'</div><p>'+esc(c.description)+'</p>'+(draft?'<p>'+c.nominees.length+' calon. '+(c.rosterStale?'Senarai ahli berubah; padam draf dan cipta semula.':'Buka kategori untuk mengunci senarai pengundi.')+'</p>':'<div class="award-progress"><div class="award-rank-label"><strong>'+c.voted+' / '+c.eligible+' telah mengundi</strong><span>'+Math.floor(c.voted/c.eligible*100)+'%</span></div><progress value="'+c.voted+'" max="'+c.eligible+'" aria-label="Progress undian"></progress></div>'+awardResults(c))+'<div class="actions">'+controls+'</div></section>';
    }).join('');
  }
  if(!s)return header+statusPanel('Sertai undian','Buka pautan program daripada penyelaras.',programLinkForm());
  const done=s.categories.filter(c=>c.voted).length;
  return header+'<section class="card"><h2>Undian anda</h2><p>'+done+' / '+s.categories.length+' kategori selesai. Pilihan calon adalah rahsia dan muktamad.</p><progress value="'+done+'" max="'+Math.max(1,s.categories.length)+'"></progress><div class="actions">'+button('Muat semula','refresh',{cls:'secondary'})+'</div></section>'+
    (s.categories.length?s.categories.map(c=>{
      if(c.voted)return '<section class="card award-category"><button class="award-panel" type="button" disabled><span>'+esc(c.name)+'</span><strong>TELAH MENGUNDI</strong></button></section>';
      if(c.status!=='OPEN')return '<section class="card award-category"><button class="award-panel" type="button" disabled><span>'+esc(c.name)+'</span><strong>UNDIAN DITUTUP</strong></button></section>';
      if(awardSelection!==c.id)return '<section class="card award-category">'+awardButton(c.name+' — MULA MENGUNDI','award-select',c.id)+'</section>';
      return '<section class="card award-category"><h2>'+esc(c.name)+'</h2><p>'+esc(c.description)+'</p><form data-award-form="vote"><input type="hidden" name="category" value="'+esc(c.id)+'"><fieldset><legend>Pilih seorang calon</legend><div class="award-nominees">'+c.nominees.map(n=>'<label class="roster-tag"><input type="radio" name="nominee" value="'+esc(n.id)+'" required> '+esc(n.name)+'</label>').join('')+'</div></fieldset><label class="roster-tag"><input type="checkbox" name="confirmed" required> Saya sahkan undian ini muktamad.</label><div class="actions">'+button('Kembali','award-cancel',{cls:'secondary'})+'<button class="btn" type="submit">HANTAR UNDIAN</button></div><p class="form-error" role="alert"></p></form></section>';
    }).join(''):'<section class="card"><p>Tiada kategori undian dibuka untuk akaun anda.</p></section>');
}
async function awardAction(action,btn){
  if(!awards||loading||!account)return;
  const s=awards,version=requestVersion,categoryId=btn.dataset.category,originalLabel=btn.textContent;
  if(action==='award-select'){
    if(route().isAdmin||!s.categories.some(c=>c.id===categoryId&&c.status==='OPEN'&&!c.voted))return;
    awardSelection=categoryId;render();return;
  }
  if(action==='award-cancel'){awardSelection=undefined;render();return;}
  if(action==='award-all'||action==='award-none'){for(const el of btn.closest('form').querySelectorAll('[name=nominee]'))el.checked=action==='award-all';return;}
  if(action==='award-open'&&!window.confirm('Buka kategori ini? Semua ahli dalam senarai induk mesti mengundi sebelum keputusan dan PDF tersedia. Pastikan semua e-mel boleh diakses. Senarai pengundi dan calon akan dikunci.'))return;
  if(action==='award-close'&&!window.confirm('Tutup undian sementara? Keputusan kekal dikunci sehingga 100%.'))return;
  if(action==='award-delete-draft'&&!window.confirm('Padam kategori draf ini?'))return;
  btn.disabled=true;
  try{
    const value=await firebase.call(action,{id:s.id,categoryId});
    if(version!==requestVersion)return;
    if(action==='award-report'){
      const {downloadAwardPdf}=await import('./awards-pdf.mjs');
      if(version===requestVersion&&account&&route().isAdmin)await downloadAwardPdf(value,()=>version===requestVersion&&Boolean(account)&&route().isAdmin,(pages)=>{if(btn.isConnected)btn.textContent='Menjana PDF · '+pages+' halaman';});
    }else await refresh();
  }catch(error){if(version===requestVersion)toast(error.message);}
  finally{if(btn.isConnected){btn.disabled=false;btn.textContent=originalLabel;}}
}
async function submitAward(form){
  if(!awards||loading||!account)return;
  const s=awards,version=requestVersion,data=new FormData(form),btn=form.querySelector('[type=submit]');
  if(btn.disabled)return;btn.disabled=true;
  const voting=form.dataset.awardForm==='vote';
  try{
    let action,payload;
    if(voting){
      if(data.get('confirmed')!=='on'||!data.get('nominee'))throw Error('Pilih calon dan sahkan undian.');
      action='award-vote';payload={categoryId:data.get('category'),nomineeId:data.get('nominee'),confirmed:true};
    }else{
      action='award-create';payload={name:data.get('name'),description:data.get('description'),selfVote:data.get('selfVote')==='on',nominees:data.getAll('nominee'),rosterRevision:s.rosterRevision};
    }
    await firebase.call(action,{id:s.id,...payload});
    if(version===requestVersion)await refresh();
  }catch(error){if(version===requestVersion){
    if(voting&&temporaryFailure(error)){await refresh();toast('Semak status kategori sebelum mencuba lagi.');}
    else form.querySelector('.form-error').textContent=error.message;
  }}finally{if(btn.isConnected)btn.disabled=false;}
}

const splitNames=text=>String(text??'').split(/\r\n|\n|\r/).map(clean).filter(Boolean);
function validateNames(lines){
  const names=lines.map(clean).filter(Boolean);
  if(names.length<2||names.length>250) throw new Error('Masukkan 2 hingga 250 nama penerima.');
  if(names.some(n=>n.length>130)) throw new Error('Pendekkan nama penerima yang melebihi 130 aksara.');
  if(new Set(names.map(norm)).size!==names.length) throw new Error('Ada nama penerima yang sama. Bezakan nama tersebut dalam fail dan muat naik semula.');
  return names;
}
if(firebase){
  firebase.observe(user=>{
    if(loginInProgress||(authenticated&&user?.uid===account?.uid)) return;
    setAccount(user);
    if(dialog.open) dialog.close();
    rememberParticipantRoute();
    refresh();
  });
}else{
  authProblem='Modul Firebase tidak dimuatkan. Bina aplikasi dahulu.';
  render();
}
