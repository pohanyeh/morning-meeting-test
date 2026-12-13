import {displayType} from './hospital-report.mjs?v=51206';
let hospitalPolicy={};
import {presentationCall,presentationConfigured} from './presentation-client.mjs?v=51206';
import {jobData,newJobId,activeJob} from './background-model.mjs?v=51206';
import {promptBinding,subscribeJobs} from './background-client.mjs?v=51206';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getAuth,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {getFirestore,doc,collection,query,where,getDocFromServer,getDocsFromServer,setDoc,deleteDoc,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {firebaseConfig,googleClientId} from './firebase-config.js';
import {setNavUser,getSharedMonth,setSharedMonth} from './site-nav.js?v=51206';
import {DEFAULT_CHIEF_TYPES} from './minutes-model.mjs?v=51206';
import {DEFAULT_POLICY,SHARED_EMAIL,manager,scanAllowed,formal,mayPair,mayChange,driveId,driveLinks,meetCode,localDateTime,policyFrom,due,expiresOn,suggestedName,recordData,updateData,validId} from './recordings-model.mjs?v=51206';
import {discover,discoverySummary,MEET_SCOPE,DRIVE_SCOPE} from './meet-recordings.mjs?v=51206';
const $=id=>document.getElementById(id),db=getFirestore(initializeApp(firebaseConfig)),auth=getAuth();
const ref=(name,id)=>doc(db,name,id),text=(id,s)=>$(id).textContent=s;
const el=(tag,s,parent,cls)=>{const n=document.createElement(tag);n.textContent=s;if(cls)n.className=cls;parent.append(n);return n;};
const button=(parent,s,fn)=>{const b=el('button',s,parent);b.type='button';b.onclick=fn;return b;};
const link=(parent,s,href)=>{const a=el('a',s,parent,'inline-link');a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;};
let discoveryCache=null,bgDefaults=null,editOriginal=null,bgSourceSequence=0,bgAttachmentLoading=false,bgAttachmentError='';
function renderBGConsent(){const id=$('meeting').value,m=selectedMeeting(id),panel=$('bgConsentPanel'),c=$('bgConsent');panel.hidden=!(editOriginal?.source==='meet'&&id&&$('sharedConfirmed').checked&&canPair(m));c.checked=!panel.hidden&&!editOriginal?.published&&(bgDefaults?.aiTypes??['科事務會議','RRC會議','VS research meeting','影像討論','綜合大會','Case & Clinical pearls','Video','TransPRK教學','專題演講']).includes(m?.type);$('bgOtherFiles').replaceChildren();if(!panel.hidden)for(const r of records.filter(r=>r.meetingId===id&&r.fileId!==editId&&r.published&&r.source==='meet')){const l=el('label','',$('bgOtherFiles')),x=document.createElement('input');x.type='checkbox';x.checked=true;x.value=r.fileId;x.dataset.revision=String(r.revision);l.append(x,document.createTextNode(r.originalName||r.fileId));}const seq=++bgSourceSequence;bgAttachmentLoading=false;bgAttachmentError='';if(!panel.hidden&&presentationConfigured()){bgAttachmentLoading=true;const status=el('small','讀取簡報來源…',$('bgOtherFiles'));presentationCall(auth,{action:'list',meetingId:id}).then(result=>{if(seq!==bgSourceSequence||$('meeting').value!==id)return;status.remove();for(const f of result.files.filter(f=>!f.hidden)){const l=el('label','',$('bgOtherFiles')),x=document.createElement('input');x.type='checkbox';x.checked=true;x.value=f.id;x.dataset.revision=String(f.revision);x.dataset.source='presentation';l.append(x,document.createTextNode(`${f.name} · 附件 V${f.revision}`));}}).catch(err=>{if(seq===bgSourceSequence){bgAttachmentError=err.message;status.textContent='附件來源讀取失敗；可取消 AI 核准後只儲存錄影。';}}).finally(()=>{if(seq===bgSourceSequence)bgAttachmentLoading=false;});}}
$('sharedConfirmed').addEventListener('change',renderBGConsent);
let epoch=0,user=null,meetings=[],records=[],types=DEFAULT_CHIEF_TYPES,policy={...DEFAULT_POLICY},meetUrl='',editId='',editRevision=0,editInitialMeeting='',busy=false,ready=false,playingId='',gisLoaded=false,requestedMeeting='';
try{requestedMeeting=new URLSearchParams(location.search).get('meeting')||'';}catch{}
const current=(e,uid)=>e===epoch&&auth.currentUser?.uid===uid&&!!user;
function ensure(e,uid){if(!current(e,uid))throw Error('登入狀態已變更，停止作業');}
const today=()=>localDateTime(new Date().toISOString()).slice(0,10);
function notice(s,error=false){text('status',s);$('status').classList.toggle('warning',error);}
function setBusy(v){busy=v;for(const id of ['add','scan','savePolicy','saveRecording','closeEdit','month','filter','search','scanDrive','scanPreview','importScanned'])$(id).disabled=v;for(const b of document.querySelectorAll('#records button,#pendingRows button'))b.disabled=v;}
function clearPlayer(){playingId='';$('playerPanel').hidden=true;$('playerFrame').removeAttribute('src');$('openDrive').removeAttribute('href');$('downloadDrive').removeAttribute('href');text('playerTitle','');}
function clearEditor(){bgSourceSequence++;bgAttachmentLoading=false;bgAttachmentError='';editOriginal=null;editId='';editRevision=0;editInitialMeeting='';$('editPanel').hidden=true;$('recordForm').reset();$('file').readOnly=false;$('original').readOnly=false;}
function reset(){clearActions();document.getElementById('returnToMinutes')?.remove();discoveryCache=null;$('discoveryPanel').hidden=$('pendingPanel').hidden=true;$('discoveryRows').replaceChildren();$('pendingRows').replaceChildren();text('diagnostics','');$('diagnosticsPanel').open=$('manageSettings').open=false;$('driveFolder').removeAttribute('href');$('folder').value='';$('scanDrive').checked=true;ready=false;setBusy(false);user=null;meetings=[];records=[];types=DEFAULT_CHIEF_TYPES;policy={...DEFAULT_POLICY};meetUrl='';clearEditor();clearPlayer();setNavUser();$('identity').textContent='';$('logout').hidden=true;$('loginHome').hidden=false;for(const id of ['controlsPanel','listPanel','managementButtons','add','scanPanel','scan','scanOptions','diagnosticsPanel','manageSettings','driveFolder'])$(id).hidden=true;$('records').replaceChildren();$('month').replaceChildren();$('search').value='';$('filter').value='all';$('scanPreview').checked=true;}
function displaySize(bytes){return bytes<0?'大小未記錄':bytes>=1024**3?`${(bytes/1024**3).toFixed(2)} GB`:`${(bytes/1024**2).toFixed(1)} MB`;}
const selectedMeeting=id=>meetings.find(m=>m.id===id);
const canPair=m=>mayPair(user,m,types);
const canChange=r=>mayChange(user,r,meetings,types);
function hasEdit(){return manager(user)||meetings.some(canPair);}
function setupControls(){
 const p=policy, edit=hasEdit(), canScan=scanAllowed(user,auth.currentUser?.email);
 $('managementButtons').hidden=$('add').hidden=!edit;
 $('driveFolder').hidden=!(edit&&p.folderId);
 if(edit&&p.folderId)$('driveFolder').href='https://drive.google.com/drive/folders/'+p.folderId;
 else $('driveFolder').removeAttribute('href');
 for(const id of ['scanPanel','scan','scanOptions','diagnosticsPanel'])$(id).hidden=!canScan;
 $('manageSettings').hidden=!user.admin;
 if(user.admin){
  $('retention').value=String(p.retentionMonths);
  $('uploadLimit').value=String(p.maxUploadMB);
  $('folder').value=p.folderId?'https://drive.google.com/drive/folders/'+p.folderId:'';
 }
}
async function load(e,uid){
 const isMgr=manager(user),col=collection(db,'recordings');
 const lists=isMgr?[getDocsFromServer(col)]:[getDocsFromServer(query(col,where('published','==',true))),getDocsFromServer(query(col,where('createdBy','==',uid)))];
 const [ms,ch,pol,meet,defaults,hp,...rs]=await Promise.all([getDocsFromServer(collection(db,'meetings')),getDocFromServer(ref('settings','chiefPermissions')),getDocFromServer(ref('settings','recordingPolicy')),scanAllowed(user,auth.currentUser?.email)?getDocFromServer(ref('settings','meetPrivate')):Promise.resolve(null),getDocFromServer(ref('settings','backgroundDefaults')),getDocFromServer(ref('settings','hospitalReport')),...lists]);ensure(e,uid);bgDefaults=defaults.data()||null;hospitalPolicy=hp.data()||{};
 meetings=ms.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.time).localeCompare(String(b.time)));types=ch.exists()?ch.data().allowedTypes:DEFAULT_CHIEF_TYPES;if(!Array.isArray(types))throw Error('總醫師權限格式錯誤');policy=policyFrom(pol.data());meetUrl=meet?.data()?.url||'';
 if(!isMgr){const own=meetings.filter(m=>canPair(m));const extra=await Promise.all(own.map(m=>getDocsFromServer(query(col,where('meetingId','==',m.id)))));ensure(e,uid);rs.push(...extra);}
 const rows=new Map();for(const r of rs)for(const d of r.docs){if(validId(d.id))rows.set(d.id,{...d.data(),fileId:d.id});}records=[...rows.values()].sort((a,b)=>String(a.startTime||'9999').localeCompare(String(b.startTime||'9999'))||a.fileId.localeCompare(b.fileId));
 const prior=$('month').value,months=[...new Set([...meetings.filter(formal).map(m=>m.date.slice(0,7)),...records.filter(r=>r.date).map(r=>r.date.slice(0,7))])].sort();$('month').replaceChildren();for(const m of months)$('month').add(new Option(m,m));
 const requested=selectedMeeting(requestedMeeting)?.date?.slice(0,7)||'';for(const m of [requested,prior,getSharedMonth(),today().slice(0,7)])if(months.includes(m)){$('month').value=m;break;}
 const focus=selectedMeeting(requestedMeeting);if(requestedMeeting){const m=focus;if(m){$('search').value=m.date;document.getElementById('returnToMinutes')?.remove();const a=document.createElement('a');a.id='returnToMinutes';a.href='./minutes.html?aiMeeting='+encodeURIComponent(m.id);a.textContent='返回此場晨會紀錄';a.style.cssText='display:inline-block;padding:10px;margin:8px 0';$('records').before(a);}requestedMeeting='';}
 setupControls();$('controlsPanel').hidden=$('listPanel').hidden=false;ready=true;render();if(focus){const card=[...$('records').querySelectorAll('[data-meeting-id]')].find(x=>x.dataset.meetingId===focus.id);if(card){card.style.outline='2px solid #93c5fd';card.scrollIntoView({block:'center',behavior:'auto'});}}if(playingId&&!records.some(r=>r.fileId===playingId))clearPlayer();
}
function matching(r,m,q){return !q||[r?.originalName,r?.fileId,r?.date,r?.type,displayType(r?.type,hospitalPolicy),r?.doctorName,m?.date,m?.type,displayType(m?.type,hospitalPolicy),m?.doctorName,m?.topic].some(v=>String(v||'').toLowerCase().includes(q));}
// One AI action per meeting. Following a link never queues a billable job.
const cleanups=[];
function clearActions(){while(cleanups.length)cleanups.pop()()}
function meetingAI(parent,m,files){
 if(!m||!canPair(m)||!files.some(r=>r.sharingConfirmed&&['manual','meet'].includes(r.source)))return;
 const id=encodeURIComponent(m.id),base='./minutes.html?aiMeeting='+id+
  (files.length===1?'&aiFile='+encodeURIComponent(files[0].fileId):'');
 const action=link(parent,'AI 撰寫晨會紀錄',base);
 action.classList.add('record-ai');
 const e=epoch;
 let jobs=[],approved=false;
 function paint(){
  if(epoch!==e||!action.isConnected)return;
  const latest=jobs.find(activeJob)||jobs[0];
  let label='AI 撰寫晨會紀錄',url=base;
  if(latest&&activeJob(latest)){label='查看撰寫進度';url+='&view=tasks'}
  else if(latest&&['failed','uncertain','expired','revoked'].includes(latest.status)){
   label='AI 重新撰寫';url+='&view=tasks';
  }else if(approved){label='查看晨會紀錄';url='./minutes.html?record='+id}
  else if(latest?.status==='completed'){label='查看晨會紀錄';url+='&view=draft'}
  action.textContent=label;action.href=url;
 }
 // Subscribe only while this card is near the viewport. Release on filter, month or login change.
 let unsubscribe=null;
 function stop(){unsubscribe?.();unsubscribe=null}
 function start(){
  if(unsubscribe||epoch!==e||!action.isConnected)return;
  getDocFromServer(ref('minutesApproved',m.id)).then(d=>{approved=d.exists();paint()}).catch(()=>{});
  unsubscribe=subscribeJobs(db,m.id,rows=>{jobs=rows.filter(j=>j.kind==='ai'&&j.status!=='duplicate');paint()},
    ()=>{if(epoch===e&&action.isConnected){action.textContent='AI 任務紀錄';action.href=base+'&view=tasks'}});
 }
 if(window.IntersectionObserver){
  const observer=new IntersectionObserver(entries=>{
   if(entries[entries.length-1].isIntersecting)start();else stop()
  },{rootMargin:'220px'});
  observer.observe(action);cleanups.push(()=>{observer.disconnect();stop()});
 }else{start();cleanups.push(stop)}
}
let extraIndex=0;
function renderFile(r,root,group=null){
 const row=el('div','',root,'file-row');row.dataset.fileId=r.fileId;
 const info=el('div','',row),multi=group&&group.files.length>1;
 const name=el('div',multi?'錄影 '+(group.files.indexOf(r)+1):suggestedName(r,records),info,'file-title');
 if(multi&&r.startTime)name.textContent+=' · '+localDateTime(r.startTime).slice(-5)+(r.endTime?'–'+localDateTime(r.endTime).slice(-5):'');
 name.title='建議歸檔名稱，尚未改動 Google Drive 原始檔';
 const state=el('small',r.published?'已配對':r.meetingId?'已配對 · 待確認分享':'待配對',info,r.published?'success':'warning');
 if(due(r,policy,today()))state.textContent+=' · 待清理';
 if(!r.published)el('small','尚未提供全科查閱；請先確認配對及 Drive 限制分享。',info,'warning');
 const acts=el('div','',row,'actions');button(acts,'播放',()=>play(r));
 const l=driveLinks(r.fileId);link(acts,'下載',l.download);
 if(!r.published&&canChange(r))button(acts,'配對／確認',()=>openEditor(r));
 if(r.published&&!multi)meetingAI(acts,selectedMeeting(r.meetingId),[r]);
 const more=el('details','',acts,'record-more'),summary=el('summary','⋯ 更多',more);
 summary.setAttribute('aria-label','更多操作：'+suggestedName(r,records));
 // Keep the disclosure in the toolbar. Its panel occupies a separate full-width grid row.
 const extra=el('div','',row,'record-extra');
 extra.id='record-extra-'+(++extraIndex);extra.hidden=true;
 summary.setAttribute('aria-controls',extra.id);
 more.addEventListener('toggle',()=>{extra.hidden=!more.open});
 const meta=el('div','',extra,'record-detail');
 if(multi)el('small',suggestedName(r,records),meta);
 el('small',`${r.source==='meet'?'Google Meet':'人工補登'}${r.originalName?' · 原始檔名：'+r.originalName:''} · ${displaySize(r.sizeBytes??-1)}`,meta);
 if(r.startTime)el('small',`錄影時間（台灣）：${localDateTime(r.startTime)}${r.endTime?' ～ '+localDateTime(r.endTime):''}`,meta);
 const expiration=expiresOn(r,policy);el('small',r.keepForever?'重要錄影 · 永久保留':!r.meetingId?'未配對 · 暫不計保存期限':!policy.retentionMonths?'依保存政策永久保留':expiration?'保存至 '+expiration:'日期不明 · 暫無法計算期限',meta);
 const menu=el('div','',extra,'actions');link(menu,'Drive 播放',l.view);
 if(group&&!multi&&canPair(group.m))button(menu,'＋ 新增錄影',()=>openEditor(null,group.m.id));
 if(canChange(r)&&r.published)button(menu,'編輯錄影',()=>openEditor(r));
 if(r.source==='manual'&&r.published&&r.sharingConfirmed&&canPair(selectedMeeting(r.meetingId))){
  const status=el('small','讀取 AI 核准狀態…',meta);
  more.addEventListener('toggle',()=>{if(more.open)showApproval(r,status)});
  button(menu,'核准 AI（24 小時）',()=>manualApproval(r,'approve',status));
  button(menu,'撤銷核准',()=>manualApproval(r,'revoke',status));
 }
 if(user.admin)button(menu,'移除索引',()=>removeRecord(r)).className='remove-index';
}
async function manualApproval(r,action,status){
 if(!canPair(selectedMeeting(r.meetingId))||busy||!r.published||!r.sharingConfirmed||r.source!=='manual')return;
 const e=epoch,uid=auth.currentUser.uid;
 if(action==='approve'&&!confirm('僅核准此 TEST 錄影 24 小時。請確認整段音訊不含病患或其他敏感識別資料，且院方允許送至 Gemini API。確定核准？'))return;
 if(action==='revoke'&&!confirm('撤銷此錄影的 AI 核准？'))return;
 setBusy(true);
 try{if(action==='approve')await setDoc(ref('manualAIApprovals',r.fileId),{meetingId:r.meetingId,revision:r.revision,approvedAt:serverTimestamp(),approvedBy:uid});else await deleteDoc(ref('manualAIApprovals',r.fileId));if(current(e,uid)){notice(action==='approve'?'已核准此錄影 24 小時；可使用本人 Google 授權撰寫晨會紀錄。':'已撤銷核准。');await showApproval(r,status);}}
 catch(err){if(current(e,uid))notice('核准操作失敗：'+err.message,true);}finally{if(current(e,uid))setBusy(false);}
}
async function showApproval(r,status){
 try{const d=await getDocFromServer(ref('manualAIApprovals',r.fileId)),a=d.data(),at=a?.approvedAt?.toMillis?.(),updated=r.updatedAt?.toMillis?.();const expiry=at+86400000;
 status.textContent=d.exists()&&a.meetingId===r.meetingId&&a.revision===r.revision&&Number.isFinite(at)&&Number.isFinite(updated)&&updated<=at&&Date.now()>=at&&Date.now()<expiry?'AI 已核准 · 至 '+new Date(expiry).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):'AI 人工核准未生效（亦可使用原 TEST Meet 驗證）';}
 catch{status.textContent='無法讀取 AI 核准狀態';}
}
function render(){if(!ready||!user)return;clearActions();const root=$('records');root.replaceChildren();const month=$('month').value,filter=$('filter').value,q=$('search').value.trim().toLowerCase(),mrows=meetings.filter(m=>formal(m)&&String(m.date).startsWith(month));const paired=records.filter(r=>r.published&&mrows.some(m=>m.id===r.meetingId)),count=new Set(paired.map(r=>r.meetingId)).size;const pending=records.filter(r=>!r.published),expired=records.filter(r=>due(r,policy,today()));text('counts',`${month||'尚無排程'} · ${count}/${mrows.length} 場已有錄影 · ${paired.length} 段 · 可見待確認 ${pending.length} 段 · 待清理 ${expired.length} 段`);
 const pendRoot=$('pendingRows');pendRoot.replaceChildren();const monthPending=pending.filter(r=>!r.meetingId||String(r.date).startsWith(month));const visiblePending=monthPending.filter(r=>matching(r,selectedMeeting(r.meetingId),q));$('pendingPanel').hidden=filter!=='all';text('pendingTitle',`待處理錄影（${visiblePending.length}）`);if(filter==='all'){for(const r of visiblePending)renderFile(r,pendRoot);if(!visiblePending.length)el('p','目前沒有待處理錄影。',pendRoot,'muted');}
 if(!meetings.some(formal))el('p','尚無 Firestore 正式晨會排程，請先由管理員同步完整 Python 排程。',root,'warning');
 if(filter==='pending'||filter==='due'){const rows=(filter==='pending'?pending:expired).filter(r=>matching(r,selectedMeeting(r.meetingId),q));for(const r of rows){const parent=el('div','',root,'meeting-card');el('h3',r.meetingId?`${r.date} · ${displayType(r.type,hospitalPolicy)} · ${r.doctorName}`:'尚未配對場次',parent);renderFile(r,parent);}if(!rows.length)el('p',filter==='pending'?'目前沒有可見的待配對／待確認錄影。':'目前沒有符合條件的待清理錄影。',root,'muted');setBusy(busy);return;}
 let shown=0;for(const m of mrows){const files=records.filter(r=>r.meetingId===m.id),has=files.some(r=>r.published);if((filter==='linked'&&!has)||(filter==='missing'&&has)||(!matching(null,m,q)&&!files.some(r=>matching(r,m,q))))continue;shown++;const box=el('div','',root,'meeting-card');box.dataset.meetingId=m.id;const heading=el('div','',box,'meeting-head');el('strong',`${m.date} · ${m.time} · ${displayType(m.type,hospitalPolicy)} · ${m.doctorName}`,heading);const actions=el('div','',heading,'actions');el('span',has?`${files.filter(r=>r.published).length} 段錄影`:'尚無正式錄影',actions,has?'success':'muted');const published=files.filter(r=>r.published);
 if(!has&&canPair(m))button(actions,'＋ 新增錄影',()=>openEditor(null,m.id));
 for(const r of files)if(r.published||filter==='missing')renderFile(r,box,r.published?{m,files:published}:null);
 if(published.length>1&&canPair(m)){
  const footer=el('div','',box,'actions record-group-actions');
  meetingAI(footer,m,published);button(footer,'＋ 新增錄影',()=>openEditor(null,m.id));
 }
 }
 const orphan=records.filter(r=>r.meetingId&&r.date?.startsWith(month)&&!mrows.some(m=>m.id===r.meetingId)&&matching(r,null,q)&&filter!=='missing'&&r.published);for(const r of orphan){shown++;const b=el('div','',root,'meeting-card');el('h3',`${r.date} · ${displayType(r.type,hospitalPolicy)} · ${r.doctorName}（歷史場次）`,b);renderFile(r,b);}
 if(!shown)el('p','本月沒有符合篩選條件的場次。',root,'muted');setBusy(busy);
}
function play(r){if(!ready||!user||!records.some(x=>x.fileId===r.fileId))return;const l=driveLinks(r.fileId);playingId=r.fileId;text('playerTitle',suggestedName(r,records));$('playerPanel').hidden=false;$('openDrive').href=l.view;$('downloadDrive').href=l.download;$('playerFrame').src=l.preview;$('playerPanel').scrollIntoView({block:'start',behavior:'smooth'});}
function optionsForEdit(selected,existing){const s=$('meeting');s.replaceChildren();if(manager(user))s.add(new Option('尚未配對（待處理）',''));for(const m of meetings.filter(canPair))s.add(new Option(`${m.date} · ${m.time} · ${displayType(m.type,hospitalPolicy)} · ${m.doctorName}`,m.id));if(existing?.meetingId&&!Array.from(s.options).some(o=>o.value===existing.meetingId))s.add(new Option(`${existing.date} · ${displayType(existing.type,hospitalPolicy)} · 原歷史場次`,existing.meetingId));if(Array.from(s.options).some(o=>o.value===selected))s.value=selected;else if(!manager(user)&&s.options.length)s.selectedIndex=0;s.required=!manager(user);}
function openEditor(existing=null,meetingId=''){if(busy||!ready||!user||(existing&&!canChange(existing))||(!existing&&!hasEdit()))return;clearEditor();editOriginal=existing;editId=existing?.fileId||'';editRevision=existing?.revision||0;editInitialMeeting=existing?.meetingId||'';text('editTitle',existing?'修正錄影配對及補登':'人工補登錄影');$('file').value=editId;$('file').readOnly=!!existing;$('original').value=existing?.originalName||'';$('original').readOnly=!!existing?.originalName;$('size').value=existing&&existing.sizeBytes>=0?String(Math.round(existing.sizeBytes/1024**2*10)/10):'';$('size').disabled=!!existing;$('sizeLabel').hidden=!!existing&&existing.sizeBytes<0;optionsForEdit(existing?.meetingId??meetingId,existing);$('sharedConfirmed').checked=!!existing?.sharingConfirmed&&!!existing?.meetingId;$('keepForever').checked=!!existing?.keepForever;text('editHint',`人工上傳預設上限 ${policy.maxUploadMB>=1024?policy.maxUploadMB/1024+' GB':policy.maxUploadMB+' MB'}。支援 MP4／MOV／WebM。請先在限制存取的 Drive 資料夾上傳影片，或選取既有錄影，再貼入連結。`);renderBGConsent();$('editPanel').hidden=false;$('editPanel').scrollIntoView({block:'start',behavior:'smooth'});}
async function saveRecording(ev){ev.preventDefault();if(!ready||!user||busy)return;const e=epoch,uid=auth.currentUser.uid;let saved;try{const fileId=driveId($('file').value),id=$('meeting').value,selected=selectedMeeting(id),previous=records.find(r=>r.fileId===editId);if(editId&&!previous)throw Error('錄影資料已變更，請重新載入');if(id&&id!==previous?.meetingId&&!canPair(selected))throw Error('無此場次補登權限');if(!id&&!manager(user))throw Error('請選擇有權限的正式晨會');const acl=$('sharedConfirmed').checked;if(acl&&!id)throw Error('未配對錄影不可提供全科查閱');const name=$('original').value,keepForever=$('keepForever').checked,stamp=serverTimestamp();
 if(!editId&&records.some(r=>r.fileId===fileId))throw Error('此 File ID 已有錄影資料，請修正原紀錄，不可重複補登');
 let data;if(!editId){const size=$('size').value===''?-1:Number($('size').value);if(!Number.isFinite(size)||size<-1||size>policy.maxUploadMB)throw Error('已知人工上傳檔案大小超過設定或格式不符');if(name&&!/\.(mp4|mov|webm)$/i.test(name.trim()))throw Error('原始檔名須為 MP4／MOV／WebM，或留空待確認');data=recordData({fileId,meeting:selected||null,originalName:name,sizeBytes:size<0?-1:Math.round(size*1024**2),sharingConfirmed:acl,keepForever,uid,stamp});}
 const bg=!$('bgConsentPanel').hidden&&$('bgConsent').checked;let bgId='',bgData=null;if(bg){if(bgAttachmentLoading||bgAttachmentError)throw Error(bgAttachmentLoading?'請先完成附件來源讀取':bgAttachmentError);if(!confirm('確認所選 TEST 錄影及附件均無病患識別資訊，院方允許 Gemini API 分析且可能產生費用？此核准限24小時。'))return;const selectedInputs=[...$('bgOtherFiles').querySelectorAll('input:checked')];const attachments=selectedInputs.filter(x=>x.dataset.source==='presentation').map(x=>({id:x.value,revision:Number(x.dataset.revision)}));const other=selectedInputs.filter(x=>x.dataset.source!=='presentation').map(x=>({fileId:x.value,revision:Number(x.dataset.revision)}));if(other.length>3)throw Error('合計最多4段錄影');const binding=await promptBinding(db,id);ensure(e,uid);bgId=newJobId();bgData=jobData({kind:'ai',meetingId:id,user:auth.currentUser,stamp:serverTimestamp(),files:[{fileId,revision:editRevision+1},...other],binding,attachments});}
 setBusy(true);ensure(e,uid);if(editId){const originalId=editId,revision=editRevision;await runTransaction(db,async tx=>{ensure(e,uid);const old=await tx.get(ref('recordings',originalId));ensure(e,uid);if(!old.exists()||old.data().revision!==revision)throw Error('錄影版本已變更，請重新讀取');const before=old.data();if(!canChange({...before,fileId:originalId}))throw Error('無修正權限');const newMeeting=id===before.meetingId?undefined:selected||null;const next=updateData(before,{meeting:newMeeting,originalName:name,sharingConfirmed:acl,keepForever,uid,stamp:serverTimestamp()});tx.set(ref('recordings',originalId),next);if(bgData){if(!next.published||next.meetingId!==bgData.meetingId||next.revision!==bgData.revisions[0])throw Error('核准來源版本不符');tx.set(ref('backgroundJobs',bgId),bgData);}});}else{await setDoc(ref('recordings',fileId),data);}ensure(e,uid);saved=acl?'錄影已配對並列入全科清單；實際播放仍受 Drive 權限限制。':'錄影資料已儲存，等待配對或分享確認。';if(bgData)saved+=' 已提交背景 AI 任務。';clearEditor();await load(e,uid);notice(saved);if(bgData){const a=el('a','查看此場背景任務',$('status'));a.href='./minutes.html?aiMeeting='+encodeURIComponent(id);a.style.marginLeft='8px';}}catch(err){if(current(e,uid))notice((saved?'資料已儲存，但重新讀取失敗：':'儲存失敗：')+err.message,true);}finally{if(current(e,uid))setBusy(false);}}
async function removeRecord(r){if(!user?.admin||busy||!confirm('移除「'+suggestedName(r,records)+'」的錄影索引？')||!confirm('僅移除網站錄影索引，不會刪除 Google Drive 檔案。確定移除？'))return;const e=epoch,uid=auth.currentUser.uid;setBusy(true);try{await runTransaction(db,async tx=>{ensure(e,uid);const old=await tx.get(ref('recordings',r.fileId));ensure(e,uid);if(!old.exists()||old.data().revision!==r.revision)throw Error('錄影已被修改，請重新讀取');tx.delete(ref('recordings',r.fileId));});ensure(e,uid);if(playingId===r.fileId)clearPlayer();await load(e,uid);notice('已移除網站索引，Drive 檔案保留。若仍需永久刪除，由管理員於 Drive 確認。');}catch(err){if(current(e,uid))notice('移除失敗：'+err.message,true);}finally{if(current(e,uid))setBusy(false);}}
async function savePolicy(){if(!user?.admin||busy)return;const e=epoch,uid=auth.currentUser.uid;try{const folder=$('folder').value.trim(),next=policyFrom({retentionMonths:Number($('retention').value),maxUploadMB:Number($('uploadLimit').value),folderId:folder?driveId(folder,true):''});setBusy(true);await setDoc(ref('settings','recordingPolicy'),{...next,updatedAt:serverTimestamp(),updatedBy:uid});ensure(e,uid);policy=next;setupControls();render();notice('錄影設定已儲存。到期只提示，未自動刪除任何檔案。');}catch(err){if(current(e,uid))notice('設定儲存失敗：'+err.message,true);}finally{if(current(e,uid))setBusy(false);}}
function loadGIS(){if(gisLoaded||document.getElementById('recordingGIS'))return;const script=document.createElement('script');script.id='recordingGIS';script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=()=>{gisLoaded=true;};script.onerror=()=>{script.remove();gisLoaded=false;};document.head.append(script);}
function showDiscovery(result,deniedDrive){
 const root=$('discoveryRows');root.replaceChildren();for(const r of result.candidates){const row=el('div','',root,'meeting-card');el('strong',r.originalName||'檔名未取得',row);el('small',`${localDateTime(r.startTime)} ～ ${localDateTime(r.endTime)} · ${displaySize(r.sizeBytes)}`,row);el('p',records.some(x=>x.fileId===r.fileId)?'已存在，不重複匯入':!r.originalName?.startsWith('土城眼科晨會 TEST -')?'非 TEST 檔名或 metadata 未取得，不會匯入':r.meeting?`建議配對：${r.meeting.date} ${r.meeting.time} ${r.meeting.doctorName}`:`待人工配對：${r.reason}`,row);if(r.sharing)el('small',r.sharing,row);}
 if(!result.candidates.length)el('p','目前沒有可匯入錄影。',root);text('diagnostics',discoverySummary(result)+deniedDrive+(result.warnings.length?'\n'+result.warnings.slice(0,20).join('\n'):''));$('discoveryPanel').hidden=false;$('importScanned').hidden=!result.candidates.some(r=>r.originalName?.startsWith('土城眼科晨會 TEST -')&&!records.some(x=>x.fileId===r.fileId));
}
async function importDiscovery(){const cached=discoveryCache;if(!cached||busy||!current(cached.e,cached.uid)||cached.month!==$('month').value)return;if(!confirm('請確認候選均為不含病患識別資料的 TEST 影片。匯入只建立待確認索引，確定？'))return;const {e,uid,result}=cached;setBusy(true);let inserted=0,matched=0,existing=0;const problems=[];try{for(const r of result.candidates){ensure(e,uid);if(records.some(x=>x.fileId===r.fileId)){existing++;continue;}if(!r.originalName?.startsWith('土城眼科晨會 TEST -')){problems.push((r.originalName||'未取得檔名')+'：非已核對 TEST 檔名，未匯入');continue;}try{const added=await runTransaction(db,async tx=>{ensure(e,uid);const target=ref('recordings',r.fileId),old=await tx.get(target);ensure(e,uid);if(old.exists())return false;tx.set(target,recordData({fileId:r.fileId,meeting:r.meeting,source:'meet',originalName:r.originalName,startTime:r.startTime,endTime:r.endTime,sizeBytes:r.sizeBytes,uid,stamp:serverTimestamp()}));return true;});if(added){inserted++;if(r.meeting)matched++;}else existing++;}catch(err){if(!current(e,uid))throw err;problems.push((r.originalName||'錄影')+'：匯入失敗 '+err.message);}}
 ensure(e,uid);await load(e,uid);$('filter').value='all';render();showDiscovery(result,'');$('importScanned').hidden=true;discoveryCache=null;notice(`新增 ${inserted} 段（自動配對 ${matched}，待人工配對 ${inserted-matched}），略過既有 ${existing} 段。${problems.length?' 有 '+problems.length+' 項需檢查。':''}`,problems.length>0);if(problems.length)text('diagnostics',$('diagnostics').textContent+'\n'+problems.join('\n'));
 }catch(err){if(current(e,uid))notice('匯入未完成：'+err.message,true);}finally{if(current(e,uid))setBusy(false);}}
function scan(){if(busy||!ready||!scanAllowed(user,auth.currentUser?.email))return;const e=epoch,uid=auth.currentUser.uid,month=$('month').value,readDrive=$('scanDrive').checked,previewOnly=$('scanPreview').checked;discoveryCache=null;$('discoveryPanel').hidden=true;try{meetCode(meetUrl);if(!month)throw Error('請先同步晨會排程');if(!window.google?.accounts?.oauth2){loadGIS();throw Error('Google 授權元件尚未載入，請再次點擊偵測');}setBusy(true);notice('請以公用帳號授權讀取 Google Meet 錄影資訊。');const client=google.accounts.oauth2.initTokenClient({client_id:googleClientId,scope:['openid','email',MEET_SCOPE,...(readDrive?[DRIVE_SCOPE]:[])].join(' '),include_granted_scopes:false,login_hint:SHARED_EMAIL,prompt:'',callback:async response=>{if(!current(e,uid))return;let auto=false;try{if(response.error||!response.access_token)throw Error('Google 授權未完成：'+(response.error||'無存取權杖'));const scopes=String(response.scope||'').split(' ');if(!scopes.includes(MEET_SCOPE))throw Error('尚未授予 Meet 唯讀權限');notice('正在偵測新錄影…');const result=await discover({token:response.access_token,meetUrl,month,meetings,driveMetadata:readDrive&&scopes.includes(DRIVE_SCOPE)});ensure(e,uid);const denied=readDrive&&!scopes.includes(DRIVE_SCOPE)?'\n未授予 Drive 唯讀權限。':'';discoveryCache={e,uid,month,result};showDiscovery(result,denied);const existing=result.candidates.filter(r=>records.some(x=>x.fileId===r.fileId)).length;notice(`偵測完成（尚未寫入 Firestore）：新錄影 ${result.candidates.length-existing} 段、既有 ${existing} 段、處理中 ${result.processing} 段。`,result.warnings.length>0);auto=!previewOnly;}catch(err){if(current(e,uid))notice('Meet 偵測未完成：'+err.message,true);}finally{if(current(e,uid))setBusy(false);}if(auto&&current(e,uid))await importDiscovery();},error_callback:err=>{if(current(e,uid)){notice('Google 授權未完成：'+(err.type||'未知錯誤'),true);setBusy(false);}}});client.requestAccessToken();}catch(err){if(current(e,uid)){notice(err.message,true);setBusy(false);}}}
$('importScanned').onclick=importDiscovery;$('closeDiscovery').onclick=()=>{$('discoveryPanel').hidden=true;};
$('month').onchange=()=>{discoveryCache=null;$('discoveryPanel').hidden=true;setSharedMonth($('month').value);render();};$('filter').onchange=render;$('search').oninput=render;$('add').onclick=()=>openEditor();$('closeEdit').onclick=clearEditor;$('closePlayer').onclick=clearPlayer;$('recordForm').onsubmit=saveRecording;$('savePolicy').onclick=savePolicy;$('scan').onclick=scan;$('meeting').onchange=()=>{if($('meeting').value!==editInitialMeeting)$('sharedConfirmed').checked=false;renderBGConsent();};$('logout').onclick=async()=>{try{await signOut(auth);}catch(e){notice('登出失敗：'+e.message,true);}};
onAuthStateChanged(auth,async u=>{const e=++epoch;reset();notice('請由晨會首頁登入');if(!u?.email)return;try{let d=await getDocFromServer(ref('users',u.uid));if(!d.exists()||d.data().role!=='admin')d=await getDocFromServer(ref('users','invite:'+u.email.toLowerCase()));if(e!==epoch)return;const x=d.data(),admin=d.id===u.uid&&x?.role==='admin',token=await u.getIdTokenResult();if(e!==epoch)return;const verified=token.claims.email_verified===true&&token.signInProvider==='google.com';if(!x?.enabled||(!admin&&(!verified||(x.role==='shared'?!!x.doctorId:!/^[A-H]$/.test(x.doctorId||''))))){notice('帳號未授權');return;}user={...x,admin};setNavUser(x,admin);$('identity').textContent=x.name||'已登入';$('logout').hidden=false;$('loginHome').hidden=true;notice('正在讀取錄影資料…');await load(e,u.uid);if(scanAllowed(user,u.email))loadGIS();notice('錄影清單已載入。');}catch(err){if(e===epoch){$('controlsPanel').hidden=$('listPanel').hidden=true;notice('無法載入錄影：'+err.message,true);}}});
window.addEventListener('pagehide',clearPlayer);window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
