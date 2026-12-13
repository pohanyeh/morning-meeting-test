import {displayType,locationFor,effectiveCourse} from './hospital-report.mjs?v=51206';
let hospitalPolicy={},hospitalMeet=false;
import {publishedSchedule} from './schedule-public.mjs?v=51206';
import {presentationCall,presentationConfigured,mountPresentations,clearPresentationPreviews} from './presentation-client.mjs?v=51206';
import {prepareDocuments,downloadTargets,hasPair} from './download-preparation.mjs?v=51206';
import {submitJob,subscribeJobs,revokeJob} from './background-client.mjs?v=51206';
import {activeJob,jobText,jobStatuses} from './background-model.mjs?v=51206';
import {initialAttendance,encodeAttendance,attendanceText,rosterFromSchedule,attendanceStats,MAX_PEOPLE,MODES} from './attendance.mjs?v=51206';
import {exportFile} from './export-client.mjs?v=51206';
import {setNavUser,getSharedMonth,setSharedMonth} from './site-nav.js?v=51206';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getAuth,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {getFirestore,doc,collection,query,where,setDoc,getDocFromServer,getDocsFromServer,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {firebaseConfig,googleClientId} from './firebase-config.js';
import {AI_FIELDS,eligibleAI,mergeProposal,cleanProposal,cleanSuggestion,hasSuggestionPrefix,googleToken,analyzeAI,newRequestId,inspectAI} from './ai-client.mjs?v=51206';
import {FIELDS,TYPES,DEFAULT_MONTHS,DEFAULT_CHIEF_TYPES,canEdit,canApprove,canStart,realTopic,canDownloadMonth,inMonthScope,formalDocumentState,blank,normalize,ready,commitMinutes,overdue,matches} from './minutes-model.mjs?v=51206';
const $=id=>document.getElementById(id), db=getFirestore(initializeApp(firebaseConfig)), auth=getAuth();
$('logout').onclick=async()=>{if(!await confirmLeave())return;try{await signOut(auth);}catch(e){txt('status','登出失敗：'+e.message);}};
$('fields').addEventListener('submit',e=>e.preventDefault());
const labels={topic:'晨會主題',chair:'主持人',location:'地點',attendees:'實際出席人員',summary:'英文學術內容',q1:'問題一',a1:'回答一',q2:'問題二',a2:'回答二',comment:'主任評語'};
let documentStates=new Map(),exportStates=new Map(),currentPresentationVersions=null;
let draftContent=new Map();let colors={},draftInfo=new Map(),draftReview=new Map(),draftRequests=new Set(),epoch=0,user=null,meetings=[],approved=new Map(),openMonths=[],chiefTypes=[],expected=new Map(),doctorRoster=[],rosterError="",current=null,timer=null,busy=false,conflict=false,dirty=false,baseRevision=0,generation=0,editorRequest=0;
const txt=(id,value)=>$(id).textContent=value;
const el=(tag,value,parent)=>{const n=document.createElement(tag);n.textContent=value;parent.append(n);return n;};
const ref=(name,id)=>doc(db,name,id);
// Collapsing a panel never destroys form elements or changes the draft.
const sectionIds={panel:'toggleList',editor:'toggleEditor',official:'toggleOfficial',pdfWorkspace:'togglePdf'};
let activeSection='panel',panelReady=false,selectedRecord=null,selectedId=null,navSequence=0,listScroll=0,previewTarget=null;
const isAdminMeeting=type=>['科事務會議','RRC會議'].includes(type);
function contentDiffers(a,b){if(!a||!b)return false;return Object.keys(FIELDS).some(k=>String(a[k]??'').trim()!==String(b[k]??'').trim())||!!a.discussionSuggested!==!!b.discussionSuggested;}
const summaryLabel=type=>isAdminMeeting(type)?'中文會議紀錄':'英文學術內容';
const workspaceBar=document.createElement('div');workspaceBar.id='workspaceBar';$('sectionToggles').before(workspaceBar);workspaceBar.append($('sectionToggles'));const workspaceMeeting=el('div','',workspaceBar);workspaceMeeting.id='workspaceMeeting';workspaceMeeting.setAttribute('aria-live','polite');const aiNotice=el('div','',workspaceBar);aiNotice.id='aiCompletionNotice';aiNotice.hidden=true;aiNotice.setAttribute('role','status');workspaceBar.append($('exportStatus'));
if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>document.documentElement.style.setProperty('--workspace-top',workspaceBar.getBoundingClientRect().height+'px')).observe(workspaceBar);$('official').prepend($('record'));const workspaceAnchor=el('div','',workspaceBar.parentElement);workspaceBar.before(workspaceAnchor);const pdfWorkspace=el('section','',$('official').parentElement);pdfWorkspace.id='pdfWorkspace';pdfWorkspace.hidden=true;const pdfActions=el('div','',pdfWorkspace);pdfActions.id='pdfActions';const pdfEmpty=el('p','請先選定晨會。',pdfWorkspace);pdfEmpty.id='pdfEmpty';pdfWorkspace.append($('exportArea'));
const editorControls=$('save').parentElement;editorControls.id='editorControls';const otherControls=el('div','',$('editorBody'));otherControls.id='editorOtherControls';otherControls.className='actions';otherControls.append($('reload'),$('close'));editorControls.before(otherControls);
function workspaceInfo(){
 const m=meetings.find(x=>x.id===selectedId)||selectedRecord?.record;workspaceMeeting.replaceChildren();
 if(!m){el('span','尚未選定晨會｜請從清單選擇',workspaceMeeting).className='workspace-empty';return;}
 const info=el('div','',workspaceMeeting);info.className='workspace-main';el('small','目前選定的晨會',info);const title=el('strong',`${m.date} ｜ ${displayType(m.type,hospitalPolicy)}`,info);title.className='workspace-title';if(/^#[0-9a-f]{3,8}$/i.test(colors[m.type]||''))title.style.setProperty('--meeting-color',colors[m.type]);el('div',`${m.doctorName}　${m.time||''}`,info).className='workspace-sub';
 const state=el('div','',workspaceMeeting);state.className='workspace-state';const official=selectedRecord?.record;el('strong',official?`已審核 V${official.version}`:draftInfo.get(selectedId)>0?'草稿':'未審核',state);if(official&&approved.get(selectedId)?.version!==official.version)el('small','歷史版本',state);if(realTopic(m.topic))el('small',realTopic(m.topic),info).className='workspace-topic';
}
function syncSections(){workspaceBar.hidden=!panelReady;$('sectionToggles').hidden=!panelReady;for(const [id,b] of Object.entries(sectionIds)){const visible=panelReady&&id===activeSection;$(id).hidden=!visible;$(b).setAttribute('aria-expanded',String(visible));} $('editorBody').hidden=!current;$('editorEmpty').hidden=!!current;if(!current)txt('editorEmpty',selectedId?'請選擇可編輯的晨會或使用清單的編輯功能。':'請先選定晨會。');workspaceInfo();paintSelection();}
function setSection(id,open=true,animate=false){if(!open){if(activeSection===id)id='panel';else{syncSections();return;}}const changed=activeSection!==id;if(changed){if(activeSection==='panel')listScroll=window.scrollY;activeSection=id;navSequence++;}syncSections();if(changed){if(id==='panel')window.scrollTo({top:listScroll,behavior:'instant'});else window.scrollTo({top:Math.max(0,workspaceAnchor.getBoundingClientRect().top+window.scrollY),behavior:'instant'});}}
function navigate(id){navSequence++;setSection(id);}
function paintSelection(){for(const row of $('meetings').querySelectorAll('.minute-row')){const selected=row.dataset.meetingId===selectedId;row.classList.toggle('minute-selected',selected);const b=row.querySelector('.meeting-select');if(b){b.setAttribute('aria-pressed',String(selected));b.textContent=selected?'已選定':'選取';}}}
function selectRecord(id,record){if(selectedId!==id||selectedRecord?.record.version!==record?.version){$('record').replaceChildren();clearPreview();}selectedId=id;selectedRecord=record?{id,record}:null;if(!record){$('record').replaceChildren();if(id)el('p','此場晨會尚未有正式紀錄；請先完成撰寫及審核。',$('record'));}workspaceInfo();paintSelection();updatePdfActions();}
async function switchMeeting(id){if(current&&current.id!==id&&!await leaveEditor())return false;return true;}
async function chooseMeeting(id,record=approved.get(id)){if(!await switchMeeting(id))return false;if(selectedId!==id||selectedRecord?.record.version!==record?.version){navSequence++;selectRecord(id,record);}return true;}
function updatePdfActions(){pdfActions.replaceChildren();if(!selectedRecord){pdfEmpty.textContent=selectedId?'此場晨會尚未審核，請先完成正式紀錄。':'請先選定晨會。';return;}const {id,record}=selectedRecord;pdfEmpty.textContent='可直接預覽或下載正式文件；尚未備妥時會自動補生成。';addExports(pdfActions,{mode:'record',id,version:record.version},true);}
async function openPdfTab(){navigate('pdfWorkspace');updatePdfActions();if(!selectedRecord||previewTarget?.id===selectedRecord.id&&previewTarget.version===selectedRecord.record.version)return;const {id,record}=selectedRecord,e=epoch,nav=navSequence;try{const idx=await readDocumentIndex({id,version:record.version});if(e===epoch&&nav===navSequence&&activeSection==='pdfWorkspace'&&selectedId===id&&hasPair(idx))await runExport({mode:'record',id,version:record.version,format:'pdf'},true);}catch(err){if(e===epoch&&nav===navSequence)txt('exportStatus','文件狀態讀取失敗，可直接按 PDF 預覽重試。');}}
for(const [id,button] of Object.entries(sectionIds))$(button).onclick=()=>{if(id==='official'&&selectedRecord){showRecord(selectedRecord.id,selectedRecord.record).catch(e=>txt('status',e.message));return;}if(id==='editor'&&selectedId&&current?.id!==selectedId){const m=meetings.find(m=>m.id===selectedId);if(canEdit(user,m,chiefTypes))openEditor(selectedId).catch(e=>txt('status',e.message));else{navigate('editor');txt('editorEmpty','此場晨會沒有編輯權限。');}return;}if(id==='pdfWorkspace'){openPdfTab();return;}navigate(id);};
for(const [k,max] of Object.entries(FIELDS)){if(k==='attendees')continue;
 if(k==='location'){
  const locationLabel=el('label','地點 *',$('fields'));
  const select=el('select','',locationLabel);
  select.id='location';
  select.required=true;
  const other=el('label','其他地點 *',$('fields'));
  const input=el('input','',other);
  input.id='locationCustom';
  input.maxLength=max;
  input.placeholder='請輸入本場紀錄的地點';
  input.addEventListener('input',changed);
  select.addEventListener('change',()=>{toggleCustomLocation();changed();});
  toggleCustomLocation();
  el('small','僅適用本次紀錄，排程地點維持原設定。',locationLabel);
  continue;
 }
 const l=el('label',labels[k]+' *',$('fields')),f=el(['topic','chair','location','attendees'].includes(k)?'input':'textarea','',l);f.id=k;f.maxLength=max;f.setAttribute('aria-required','true');f.addEventListener('input',changed);}
function toggleCustomLocation(){
 const f=$('locationCustom'), custom=$('location').value==='__other__';
 f.parentElement.hidden=!custom;
 f.disabled=!custom;
 f.required=custom;
}
function fillLocation(value){
 const select=$('location'), input=$('locationCustom');
 select.replaceChildren(new Option('請選擇地點',''));
 const places=['13B 討論室','眼科門診區'];
 for(const place of places)select.add(new Option(place,place));
 select.add(new Option('其他（自訂）','__other__'));
 const custom=!!value&&!places.includes(value);
 select.value=custom?'__other__':value||'';
 input.value=custom?value:'';
 toggleCustomLocation();
}
function fieldValue(k){
 return k==='location'&&$('location').value==='__other__'?$('locationCustom').value:$(k).value;
}
let discussionState;const discussionMeta=el('div','',$('fields'));discussionMeta.className='discussion-meta';$('fields').insertBefore(discussionMeta,$('q1').parentElement);const discussionLabel=el('label','',discussionMeta);const discussionSuggested=el('input','',discussionLabel);discussionSuggested.type='checkbox';discussionSuggested.id='discussionSuggested';discussionLabel.append(document.createTextNode(' 問答及評語為教學建議（非現場發言）'));el('small','註記僅顯示於文件標題旁，不混入問答／評語正文。確認為實際發言後才能取消。',discussionMeta);const cleanOld=el('button','清理舊版 AI 標註',discussionMeta);cleanOld.type='button';cleanOld.hidden=true;cleanOld.onclick=()=>{if(isAdminMeeting(current?.type))return;for(const k of ['q1','a1','q2','a2','comment'])$(k).value=cleanSuggestion($(k).value);discussionSuggested.checked=true;discussionState=true;updateMeetingFields();cleanOld.hidden=true;changed();};discussionSuggested.onchange=()=>{if(!discussionSuggested.checked&&!confirm('確認問答與主任評語均已核實為實際發言？如未核實，請保留教學建議註記。')){discussionSuggested.checked=true;return;}discussionState=discussionSuggested.checked;changed();};
const adminDiscussionWarning=el('div','',discussionMeta);adminDiscussionWarning.id='adminDiscussionWarning';adminDiscussionWarning.hidden=true;el('p','此舊版紀錄包含教學建議。請改成實際問答及主任評語，沒有則填「不適用」，確認後才能審核。',adminDiscussionWarning);const verifyAdministrative=el('button','確認已改為實際會議內容',adminDiscussionWarning);verifyAdministrative.type='button';verifyAdministrative.onclick=()=>{if(!confirm('已逐項確認，沒有實際問答或主任評語的欄位已填不適用？'))return;for(const k of ['q1','a1','q2','a2','comment'])$(k).value=cleanSuggestion($(k).value);discussionState=false;discussionSuggested.checked=false;updateMeetingFields();changed();};
function updateMeetingFields(){const admin=isAdminMeeting(current?.type),label=$('summary').parentElement;labels.summary=summaryLabel(current?.type);label.firstChild.textContent=labels.summary+' *';$('summary').placeholder=admin?'會議摘要、主要討論事項、會議決議及後續執行事項':'英文學術摘要';for(const k of ['q1','a1','q2','a2','comment'])$(k).placeholder=admin?'僅限實際內容；無則填不適用':'';discussionLabel.hidden=admin;discussionMeta.querySelector('small').hidden=admin;adminDiscussionWarning.hidden=!admin||discussionState!==true;discussionMeta.hidden=admin&&discussionState!==true;cleanOld.hidden=admin||!['q1','a1','q2','a2','comment'].some(k=>hasSuggestionPrefix($(k).value));}
let attendanceRows=[];
const attendanceBox=document.createElement('fieldset');attendanceBox.id='attendanceBox';const legend=el('legend','實際出席人員 *',attendanceBox);$('fields').insertBefore(attendanceBox,$('summary').parentElement);
function formFingerprint(){return JSON.stringify([Object.keys(FIELDS).filter(k=>k!=='attendees').map(fieldValue),attendanceRows,discussionState??null,sourceReminder,reviewedJobId]);}
let savedFingerprint='';
function changed(){refreshValidation();dirty=formFingerprint()!==savedFingerprint;generation++;txt('editStatus',conflict?'版本衝突：未存內容保留':dirty?'尚未儲存':'未修改');clearTimeout(timer);}
function updateAttendanceStats(){const a=attendanceStats(attendanceRows);const p=$('attendanceStats');if(p) p.textContent=`實體 ${a.physical} 人 · 線上 ${a.online} 人 · 未參加 ${a.absent} 人 · 未確認 ${a.unknown} 人｜預期出席率：${a.rate===null?'待確認':a.rate+'%'}`;}
function renderAttendance(){
 attendanceBox.replaceChildren(legend);el('p','預期出席醫師預設實體參加，其餘 A–H 醫師預設線上參加（僅新紀錄）。請於審核前確認實際情形；非預期出席及額外人員不列入預期出席率。',attendanceBox);
 if(current&&!attendanceRows.some(r=>r.e)){const p=el('p','缺少預期出席名單，請先確認排程同步。',attendanceBox);p.className='attendance-warning';}
 if(attendanceRows.length>MAX_PEOPLE){const p=el('p','名單超過 10 人，無法保留兩行空白於第一頁。請確認額外人員，不會自動刪減。',attendanceBox);p.className='attendance-warning';}
 const groups=[['預期出席醫師',attendanceRows.filter(r=>r.e)],['其他醫師',attendanceRows.filter(r=>!r.e&&doctorRoster.includes(r.n))],['額外參加人員',attendanceRows.filter(r=>!r.e&&!doctorRoster.includes(r.n))]];
 for(const [label,rows] of groups){if(!rows.length)continue;const h=el('h3',label,attendanceBox);h.className='attendance-group';for(const r of rows){
  const row=el('div','',attendanceBox);row.className='attendance-row';const fixed=r.e||doctorRoster.includes(r.n);
  for(const [key,label] of [['n','姓名'],['r','職類']]){const f=el('input','',row);f.value=r[key];f.placeholder=label;f.setAttribute('aria-label',label);f.maxLength=key==='n'?30:12;f.readOnly=fixed;f.oninput=()=>{r[key]=f.value;changed();};}
  const sel=el('select','',row);sel.setAttribute('aria-label',r.n+' 出席方式');for(const v of ['',...MODES])sel.add(new Option(v||'請確認',v));sel.value=r.s;sel.onchange=()=>{r.s=sel.value;updateAttendanceStats();changed();};
  if(!fixed){const b=el('button','移除',row);b.type='button';b.onclick=()=>{attendanceRows=attendanceRows.filter(x=>x!==r);renderAttendance();changed();};}else el('small',r.e?'預期':'非預期',row);
 }}
 const b=el('button','新增額外人員',attendanceBox);b.type='button';b.disabled=attendanceRows.length>=MAX_PEOPLE;b.onclick=()=>{attendanceRows.push({n:'',r:'醫師',s:'',e:false});renderAttendance();changed();};const stats=el('p','',attendanceBox);stats.id='attendanceStats';stats.className='attendance-stats';stats.setAttribute('aria-live','polite');updateAttendanceStats();
}
function getForm(approve=false){if(isAdminMeeting(current?.type)){const v=splitSourceSummary($('summary').value);if(v.reminder){$('summary').value=v.summary;sourceReminder=true;paintSourceReminder();}}return normalize({...Object.fromEntries(Object.keys(FIELDS).map(k=>[k,k==='attendees'?encodeAttendance(attendanceRows,approve,doctorRoster):fieldValue(k)])),discussionSuggested:discussionState});}
function putForm(data,fresh=false){clearValidation();sourceReminder=false;const separated=isAdminMeeting(current?.type)?splitSourceSummary(data.summary):{summary:data.summary,reminder:false};if(separated.reminder){data={...data,summary:separated.summary};sourceReminder=true;}paintSourceReminder();for(const k of Object.keys(FIELDS))if(k==='location')fillLocation(data[k]);else if(k!=='attendees')$(k).value=data[k]||'';cleanOld.hidden=!['q1','a1','q2','a2','comment'].some(k=>hasSuggestionPrefix(data[k]));discussionState=!cleanOld.hidden?true:(data.discussionSuggested??(isAdminMeeting(current?.type)?false:undefined));discussionSuggested.checked=discussionState===true;updateMeetingFields();attendanceRows=current?initialAttendance(data.attendees,expected.get(current.id)||[],doctorRoster,fresh):[];renderAttendance();}
const validationBox=document.createElement('div');validationBox.id='approvalErrors';validationBox.setAttribute('role','alert');validationBox.hidden=true;$('fields').after(validationBox);
let showValidation=false;
function fieldNode(k){return k==='attendees'?attendanceBox:k==='location'&&$('location').value==='__other__'?$('locationCustom'):$(k);}
function validationIssues(approve=true){const issues=[];const admin=approve&&isAdminMeeting(current?.type);for(const [k,max] of Object.entries(FIELDS)){if(k==='attendees'){try{encodeAttendance(attendanceRows,approve,doctorRoster);}catch(e){issues.push([k,e.message]);}continue;}const v=fieldValue(k);if(k==='location'&&!v.trim())issues.push([k,'請選擇或輸入本次紀錄的地點']);else if(approve&&k==='topic'&&!realTopic(v))issues.push([k,'請填寫正式紀錄標題']);else if(admin&&k==='q1'&&discussionState===true)issues.push([k,'舊版教學建議須先改為實際內容並確認']);else if(admin&&['q1','q2'].includes(k)&&((v.trim()==='不適用')!==($('a'+k.slice(1)).value.trim()==='不適用')))issues.push([k,'問題及回答需同時為不適用，或同時填入實際問答']);else if(approve&&!v.trim())issues.push([k,'必填，請輸入內容']);else if(v.length>max)issues.push([k,`最多 ${max} 字元`]);else if(approve&&['q1','a1','q2','a2','comment'].includes(k)&&hasSuggestionPrefix(v))issues.push([k,'請先清理舊版 AI 標註並確認來源']);}return issues;}
function clearValidation(){showValidation=false;validationBox.hidden=true;validationBox.replaceChildren();for(const k of [...Object.keys(FIELDS),'locationCustom']){const n=k==='location'?$('location'):fieldNode(k);n.classList.remove('invalid-field');n.removeAttribute('aria-invalid');n.removeAttribute('aria-describedby');document.getElementById('fieldError-'+k)?.remove();}}
function renderValidation(issues,focus=false){clearValidation();showValidation=!!issues.length;if(!issues.length)return;validationBox.hidden=false;el('strong',`目前無法審核／儲存：${issues.length} 項內容需確認`,validationBox);for(const [k,msg] of issues){const n=fieldNode(k);n.classList.add('invalid-field');n.setAttribute('aria-invalid','true');const err=document.createElement('small');err.id='fieldError-'+k;err.className='field-error';err.textContent=msg;n.after(err);n.setAttribute('aria-describedby',err.id);const b=el('button',labels[k]+'：'+msg,validationBox);b.type='button';b.onclick=()=>goField(k);}if(focus){txt('editStatus','請修正 '+issues.length+' 項內容；已標示問題欄位。');goField(issues[0][0]);}}
function goField(k){setSection('editor',true,false);const n=fieldNode(k);for(let p=n.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;const f=k==='attendees'?n.querySelector('select,input,button'):n;f?.focus({preventScroll:true});n.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
function refreshValidation(){if(showValidation){const issues=validationIssues();renderValidation(issues);if(!issues.length)txt('editStatus','必填內容已完成，可再次審核。');}}
function buttons(){for(const k of ['save','approve'])$(k).disabled=busy||conflict;for(const k of ['reload','close'])$(k).disabled=busy;}
let aiReady=false,aiBusy=false,aiProposal=null,aiProposalCategory=null,aiProposalJob=null,aiProposalReminder=false,appliedJob=null,reviewedJobId=null,sourceReminder=false,aiRequest=0,aiAttempted=false,stopJobs=null,jobRows=[];
const SOURCE_NOTICE='（僅依簡報資料整理，實際討論與決議待人工確認）';
function splitSourceSummary(value){const text=typeof value==='string'?value:'';return text.startsWith(SOURCE_NOTICE)?{summary:text.slice(SOURCE_NOTICE.length).replace(/^\s*\n?/,''),reminder:true}:{summary:text,reminder:false};}
const sourceNotice=el('div','',$('fields'));sourceNotice.id='aiSourceNotice';sourceNotice.hidden=true;sourceNotice.textContent='AI 資料來源提醒：僅依簡報資料整理，實際討論與決議待人工確認。正式文件不包含此提醒。';$('summary').parentElement.before(sourceNotice);
function paintSourceReminder(){sourceNotice.hidden=!sourceReminder;}
const attachmentsSection=document.createElement('details');attachmentsSection.id='presentationsSection';const attachmentsTitle=el('summary','教學附件',attachmentsSection);const attachmentsRoot=el('div','',attachmentsSection);attachmentsRoot.id='presentationsEditor';$('aiPanel').after(attachmentsSection);
const jobsSection=document.createElement('details');jobsSection.id='jobsSection';const jobsTitle=el('summary','AI 任務紀錄與文件進度',jobsSection);const jobsRoot=el('div','',jobsSection);jobsRoot.id='backgroundJobs';$('aiResult').nextElementSibling.after(jobsSection);
function showComparison(draft,source='AI 撰寫版本',category='academic',job=null,scroll=true){
 aiProposalCategory=category;aiProposalJob=job?.id||null;aiProposal=cleanProposal(draft);const parts=category==='administrative'?splitSourceSummary(aiProposal.summary):{summary:aiProposal.summary,reminder:false};aiProposal.summary=parts.summary;aiProposalReminder=parts.reminder||(category==='administrative'&&!!job&&!job.fileIds?.length&&!!(job.attachments?.length||job.sourceDetails?.length));const root=$('aiResult');root.replaceChildren();root.hidden=false;
 const heading=el('div','',root);heading.className='compare-head';for(const [label,cls] of [['目前編輯版本','compare-current'],['新 AI 撰寫版本','compare-new']]){const h=el('strong',label,heading);h.className=cls;}
 el('small',source,root).className='compare-source';el('p',isAdminMeeting(current?.type)!==(category==='administrative')?'此歷史 AI 版本屬於不同類型，僅供查看，不可直接套用。':category==='administrative'?'行政紀錄依來源整理；實際發言、決議及主任身分仍須人工核實。':'問答及評語為待核實的教學建議，不代表實際發言；採用後仍須確認。',root).className='compare-notice';
 if(realTopic(current?.topic)&&realTopic(current.topic)!==aiProposal.topic)el('p','套用時會沿用排程主題「'+realTopic(current.topic)+'」。',root).className='compare-notice';
 if(aiProposalReminder)el('p','AI 資料來源提醒：僅依簡報資料整理，實際討論與決議待人工確認。',root).className='compare-notice';
 for(const k of AI_FIELDS){el('h4',labels[k],root);const pair=el('div','',root);pair.className='compare-pair';for(const [label,v,cls] of [['目前編輯版本',$(k).value,'compare-current'],['此 AI 版本',aiProposal[k],'compare-new']]){const col=el('div','',pair);col.className=cls;el('small',label,col);el('pre',v||'（空白）',col);}}
 for(const [id,label] of [['aiDiscard','保留目前版本'],['aiApply','採用此 AI 版本']]){const b=$(id);b.textContent=label;b.hidden=id==='aiApply'&&isAdminMeeting(current?.type)!==(category==='administrative');}if(scroll)root.scrollIntoView({block:'start',behavior:'smooth'});
}
// Existing scoped read rules are retained. Never subscribe to meetings the actor cannot edit.
let monthJobStops=new Map(),monthJobRows=new Map(),jobSeen=new Map(),ackMemory=new Set();
function ackKey(id){return 'mm-ai-handled:'+auth.currentUser?.uid+':'+id;}
function handled(id){if(ackMemory.has(id))return true;try{return localStorage.getItem(ackKey(id))==='1';}catch{return false;}}
function markHandled(id){if(!id)return;ackMemory.add(id);try{localStorage.setItem(ackKey(id),'1');}catch{}paintAINotice();paintAIStates();}
function stampMillis(x){if(typeof x?.toMillis==='function')return x.toMillis();if(typeof x==='string')return Date.parse(x)||0;return 0;}
function matchingOfficial(id,j){const record=approved.get(id),o=record?.content;if(!o||!j.draft)return false;const end=stampMillis(j.updatedAt);if(end&&stampMillis(record.approvedAt)>=end)return true;const a=cleanProposal(o),b=cleanProposal(j.draft);if(j.promptCategory==='administrative'){a.summary=splitSourceSummary(a.summary).summary;b.summary=splitSourceSummary(b.summary).summary;}return AI_FIELDS.every(k=>a[k].trim()===b[k].trim());}
function pendingAI(id){const j=(monthJobRows.get(id)||[]).find(j=>j.kind==='ai'&&j.status==='completed'&&j.draft&&!j.revoked);return j&&!handled(j.id)&&draftReview.get(id)?.jobId!==j.id&&!matchingOfficial(id,j)?j:null;}
function aiListStatus(id){const jobs=(monthJobRows.get(id)||[]).filter(j=>j.kind==='ai'),active=jobs.find(activeJob);if(active)return {text:active.status==='sending'?'AI 生成中':'AI '+(jobStatuses[active.status]||'處理中'),state:'working'};const latest=jobs[0];if(latest&&['failed','uncertain','expired','revoked'].includes(latest.status))return {text:'AI '+jobStatuses[latest.status],state:'error'};const j=pendingAI(id);return j?{text:j.savedDraft?'AI 草稿已生成・待審核':'AI 已生成・待採用',state:'ready'}:null;}
function paintAIStates(){for(const n of $('meetings').querySelectorAll('.ai-list-state')){const a=aiListStatus(n.dataset.meetingId);n.hidden=!a;n.textContent=a?.text||'';n.dataset.state=a?.state||'';}}
function paintAINotice(){const entries=[...monthJobRows.keys()].map(id=>[id,pendingAI(id)]).filter(x=>x[1]);const key=entries.map(([id,j])=>id+':'+j.id+':'+String(j.savedDraft)).join('|');if(aiNotice.dataset.key===key)return;aiNotice.dataset.key=key;aiNotice.replaceChildren();aiNotice.hidden=!entries.length;if(!entries.length)return;const head=el('strong',`AI 晨會紀錄已生成完成（${entries.length} 場待處理）`,aiNotice);head.className='ai-notice-title';for(const [id,j] of entries){const m=meetings.find(x=>x.id===id);if(!m)continue;const line=el('div','',aiNotice);line.className='ai-notice-line';el('span',`${m.date} ｜ ${displayType(m.type,hospitalPolicy)} ｜ ${m.doctorName}`,line);const b=el('button','查看 AI 結果',line);b.type='button';b.onclick=async()=>{try{await openEditor(id);if(current?.id===id&&activeSection==='editor')openAIJob(j,true);}catch(err){txt('status',err.message);}};}}
function openAIJob(j,scroll=true){if(current?.id!==j.meetingId)return;$('aiPanel').open=true;jobsSection.open=true;showComparison(j.draft,`AI 版本${j.promptVersion?' · Prompt '+j.promptVersion:''}${j.sourceDetails?.length?' · '+j.sourceDetails.map(f=>`${f.name} V${f.revision}`).join('；'):''}`,j.promptCategory||'academic',j,scroll);txt('aiStatus',j.savedDraft?'此版本曾自動建立草稿；請先重新讀取以免版本衝突。':'AI 已生成，未覆蓋草稿。請確認後採用。');}
function observeMonthJobs(){if(!user)return;const ids=new Set(meetings.filter(m=>m.date.startsWith($('month').value)&&canEdit(user,m,chiefTypes)&&(openMonths.includes(m.date.slice(0,7))||user.admin||draftInfo.get(m.id)>0)).map(m=>m.id));for(const [mid,rows] of monthJobRows)if(meetings.some(m=>m.id===mid&&canEdit(user,m,chiefTypes))&&(rows.some(j=>j.kind==='ai'&&activeJob(j))||pendingAI(mid)))ids.add(mid);if(current&&canEdit(user,current,chiefTypes))ids.add(current.id);for(const [id,stop] of monthJobStops)if(!ids.has(id)){stop();monthJobStops.delete(id);monthJobRows.delete(id);jobSeen.delete(id);}const e=epoch;for(const id of ids){if(monthJobStops.has(id))continue;const stop=subscribeJobs(db,id,rows=>{if(e!==epoch)return;const seen=jobSeen.get(id);monthJobRows.set(id,rows);
 if(seen&&rows.some(j=>j.kind==='docs'&&j.version===approved.get(id)?.version&&seen.get(j.id)!==j.status))refreshDocuments(e,id);
 if(rows.some(j=>j.kind==='ai'&&j.savedDraft&&j.status==='completed')&&seen&&!rows.every(j=>seen.get(j.id)===j.status)){getDocFromServer(ref('minutesDrafts',id)).then(s=>{if(e!==epoch||!s.exists())return;draftInfo.set(id,s.data().revision);draftContent.set(id,s.data().content);if(s.data().aiReview)draftReview.set(id,s.data().aiReview);render();}).catch(()=>{});}if(current?.id===id&&isAdminMeeting(current.type)&&rows.some(j=>j.kind==='ai'&&j.status==='completed'&&j.draft&&splitSourceSummary(j.draft.summary).reminder&&splitSourceSummary(j.draft.summary).summary.trim()===$('summary').value.trim())){sourceReminder=true;paintSourceReminder();}jobSeen.set(id,new Map(rows.map(j=>[j.id,j.status])));if($('filter').value==='generating')render();else paintAIStates();paintAINotice();const j=pendingAI(id);if(j&&seen&&seen.get(j.id)!=='completed'&&current?.id===id&&activeSection==='editor'&&!aiBusy&&!busy&&!aiProposal){openAIJob(j,!dirty&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName));}},()=>{});monthJobStops.set(id,stop);}paintAIStates();paintAINotice();}
function stopMonthJobs(){for(const stop of monthJobStops.values())stop();monthJobStops.clear();monthJobRows.clear();jobSeen.clear();ackMemory.clear();aiNotice.hidden=true;delete aiNotice.dataset.key;aiNotice.replaceChildren();}
function watchJobs(id){stopJobs?.();jobsRoot.replaceChildren();jobRows=[];const e=epoch;jobStateReady=false;syncSourceActions();stopJobs=subscribeJobs(db,id,rows=>{if(e!==epoch||current?.id!==id)return;jobRows=rows;jobStateReady=true;syncSourceActions();jobsRoot.replaceChildren();const active=rows.filter(activeJob).length;jobsTitle.textContent=`AI 任務紀錄與文件進度（${rows.length} 筆${active?'，'+active+' 執行中':''}）`;for(const j of rows){const box=el('article','',jobsRoot);box.className='job-card';const head=el('div','',box);head.className='job-head';const badge=el('strong',jobStatuses[j.status]||j.status,head);badge.dataset.status=j.status;el('small',j.createdAt?.toDate?.()?.toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})||'',head);const n=j.fileIds?.length||0,a=j.attachments?.length||j.sourceDetails?.length||0;el('div',j.kind==='ai'?`AI 紀錄 · ${[n?n+' 段錄影':'',a?a+' 份附件':''].filter(Boolean).join('＋')||'歷史來源'}`:`Word／PDF · V${j.version||'—'}`,box);if(j.error)el('p',j.error,box);if(j.sourceDetails?.length){el('small','附件：'+j.sourceDetails.map(f=>`${f.name} V${f.revision}（${f.pages}頁）`).join('；'),box);if(currentPresentationVersions&&j.sourceDetails.some(f=>currentPresentationVersions.get(f.id)!==f.revision))el('small','附件已有新版或已隱藏。',box);}const detail=el('details','',box);el('summary','詳細資訊',detail);el('small',jobText(j),detail);if(user?.admin){const d=j.diagnostics||{};el('small',[j.errorCode,d.finishReason||j.usage?.finishReason,`輸入 ${j.usage?.promptTokenCount??'—'}／輸出 ${j.usage?.candidatesTokenCount??'—'}／思考 ${j.usage?.thoughtsTokenCount??'—'}／上限 ${d.maxOutputTokens??j.usage?.maxOutputTokens??'—'}`,d.jsonPosition!=null?'JSON 位置 '+d.jsonPosition:''].filter(Boolean).join('｜'),detail);}if(activeJob(j)){const b=el('button','撤銷',box);b.onclick=async()=>{if(confirm('撤銷尚未完成的任務？已送往 API 的請求可能仍會計費，但不會套用結果。'))try{await revokeJob(db,j.id)}catch(e){txt('aiStatus',e.message)}};}if(j.kind==='ai'&&j.status==='completed'&&j.draft){const b=el('button','查看／選用此版本',box);b.onclick=()=>openAIJob(j,true);}}
  const params=new URLSearchParams(location.search),target=params.get('view');
  if(!consumedView&&params.get('aiMeeting')===id&&['tasks','draft'].includes(target)&&(target==='tasks'||rows.some(j=>j.kind==='ai'&&j.status==='completed'&&j.draft&&!j.revoked))){
   consumedView=true;jobsSection.open=true;
   const job=rows.find(j=>j.kind==='ai'&&j.status==='completed'&&!j.revoked&&j.draft);
   if(target==='draft'&&job)openAIJob(job);
   else requestAnimationFrame(()=>{if(e===epoch&&current?.id===id)jobsSection.scrollIntoView({block:'center'})});
  }
 },err=>{if(e===epoch&&current?.id===id){jobStateReady=false;syncSourceActions();txt('aiStatus','任務狀態讀取失敗：'+err.message)}});}

async function queueAI(){if(aiBusy||busy||!current||!user||!$('aiConfirm').checked){txt('aiStatus','請確認測試資料、院方許可及費用授權。');return;}const selected=[...$('aiFiles').querySelectorAll('input:checked:not(:disabled)')];const attachments=selected.filter(x=>x.dataset.source==='presentation').map(x=>({id:x.value,revision:Number(x.dataset.revision)}));const files=selected.filter(x=>x.dataset.source!=='presentation').map(x=>({fileId:x.value,revision:Number(x.dataset.revision),source:x.dataset.source}));if((!files.length&&!attachments.length)||files.length>4){txt('aiStatus','請選擇錄影或附件（錄影最多4段）。');return;}if(files.some(f=>f.source!=='meet')){txt('aiStatus','使用人工補登時請單選一段錄影，再以本人 Google 帳號授權。');return;}if(jobRows.some(j=>j.kind==='ai'&&activeJob(j))){txt('aiStatus','此場已有執行中 AI 任務。');return;}if((approved.has(current.id)||jobRows.some(j=>j.kind==='ai'&&(j.status==='completed'||j.attempt>0)))&&!confirm('已有 AI 任務紀錄，重新撰寫可能另行計費，確定？'))return;const id=current.id,e=epoch;aiBusy=true;$('aiGenerate').disabled=approveGenerate.disabled=true;try{await submitJob(db,auth,{kind:'ai',meetingId:id,files,attachments});if(e===epoch&&current?.id===id){txt('aiStatus','已提交 24 小時核准及背景生成任務，可關閉網頁。');$('aiConfirm').checked=false;jobsSection.open=true;jobsRoot.scrollIntoView({block:'nearest',behavior:'smooth'});}}catch(err){if(e===epoch&&current?.id===id)txt('aiStatus','提交失敗：'+err.message);}finally{if(e===epoch&&current?.id===id){aiBusy=false;syncSourceActions();}}}

let jobStateReady=false,consumedView=false;
function resetAI(){jobStateReady=false;aiReady=false;sourceNote.textContent='';for(const d of [$('aiPanel'),attachmentsSection,jobsSection]){d._mmAnimation?.cancel();d._mmAnimation=null;}attachmentsSection.open=false;jobsSection.open=false;attachmentsTitle.textContent="教學附件";jobsTitle.textContent="AI 任務紀錄與文件進度";attachmentsRoot.replaceChildren();currentPresentationVersions=null;clearPresentationPreviews();stopJobs?.();stopJobs=null;jobRows=[];jobsRoot.replaceChildren();aiRequest++;aiBusy=false;aiAttempted=false;aiProposal=null;aiProposalJob=null;aiProposalReminder=false;$('aiPanel').hidden=true;$('aiPanel').open=false;$('aiFiles').replaceChildren();$('aiConfirm').checked=false;if(document.getElementById('aiApproveGenerate'))$('aiApproveGenerate').disabled=true;$('aiResult').replaceChildren();$('aiResult').hidden=$('aiApply').hidden=$('aiDiscard').hidden=true;$('aiGenerate').disabled=$('aiInspect').disabled=true;$('aiRecordingLink').hidden=true;txt('aiStatus','');}
async function loadAI(){const keepAI=$('aiPanel').open,keepAttachments=attachmentsSection.open,keepJobs=jobsSection.open;resetAI();$('aiPanel').open=keepAI;attachmentsSection.open=keepAttachments;jobsSection.open=keepJobs;if(!current||!canEdit(user,current,chiefTypes))return;const id=current.id,e=epoch,req=aiRequest;$('aiPanel').hidden=false;watchJobs(id);const snap=await getDocsFromServer(query(collection(db,'recordings'),where('published','==',true)));if(e!==epoch||req!==aiRequest||current?.id!==id)return;const files=snap.docs.map(d=>({...d.data(),fileId:d.id})).filter(r=>eligibleAI(r,id)&&(r.source==='manual'||r.originalName?.startsWith('土城眼科晨會 TEST -'))).sort((a,b)=>String(a.startTime).localeCompare(String(b.startTime)));const params=new URLSearchParams(location.search),target=params.get('aiMeeting')===id?params.get('aiFile'):null;
const missingTarget=!!target&&!files.some(r=>r.fileId===target);
for(const r of files){const l=el('label','',$('aiFiles')),c=document.createElement('input');c.type='checkbox';c.value=r.fileId;c.dataset.source=r.source;c.dataset.revision=String(r.revision);c.checked=target?r.fileId===target:r.source==='meet';l.append(c,document.createTextNode(r.originalName||'人工補登錄影（須通過來源驗證或管理員核准）'));}// A current, revision-bound approval can be reused, but never silently renewed.
 await Promise.all(files.filter(r=>r.source==='manual').map(async r=>{
  const box=[...$('aiFiles').querySelectorAll('input')].find(n=>n.value===r.fileId);
  try{
   const a=(await getDocFromServer(ref('manualAIApprovals',r.fileId))).data();
   const at=a?.approvedAt?.toMillis?.(),updated=r.updatedAt?.toMillis?.();
   if(a?.meetingId===id&&a.revision===r.revision&&Number.isFinite(at)&&updated<=at&&Date.now()>=at&&Date.now()<at+86400000)
    box.dataset.validUntil=String(at+86400000);
  }catch{ /* no confirmed approval */ }
 }));
 if(e!==epoch||req!==aiRequest||current?.id!==id)return;
 let presentations=[];if(presentationConfigured()){
 const active=()=>e===epoch&&req===aiRequest&&current?.id===id;
 const holder=el('div','',attachmentsRoot);await mountPresentations(holder,{auth,meetingId:id,editable:true,admin:!!user.admin,guard:active,onChange:()=>{if(active())loadAI().catch(err=>txt('aiStatus',err.message));}});
 if(!active())return;try{const r=await presentationCall(auth,{action:'list',meetingId:id});if(!active())return;presentations=r.files.filter(f=>!f.hidden);attachmentsTitle.textContent=`教學附件（${presentations.length} 份）`;currentPresentationVersions=new Map(presentations.map(f=>[f.id,f.revision]));watchJobs(id);for(const f of presentations){const l=el('label','',$('aiFiles')),c=document.createElement('input');c.type='checkbox';c.value=f.id;c.dataset.source='presentation';c.dataset.revision=String(f.revision);c.disabled=f.mime!=='application/pdf';c.checked=!missingTarget&&!c.disabled&&!$('aiFiles').querySelector('input[data-source=manual]:checked');l.append(c,document.createTextNode(`${f.name} · 附件 V${f.revision}${c.disabled?'（請先另存 PDF；尚未支援 AI）':''}`));if(c.disabled)l.className='unsupported-source';}}catch(err){txt('aiStatus','附件 AI 來源讀取失敗，請重新開啟編輯器再核准：'+err.message);return;}
 }if(!files.length&&!presentations.some(f=>f.mime==='application/pdf')){txt('aiStatus','尚無符合條件的錄影或附件。請先確認分享或上傳簡報。');$('aiRecordingLink').href='./recordings.html?meeting='+encodeURIComponent(id);$('aiRecordingLink').hidden=false;return;}if(!document.getElementById('aiGIS')&&!window.google?.accounts?.oauth2){const script=document.createElement('script');script.id='aiGIS';script.src='https://accounts.google.com/gsi/client';script.async=true;document.head.append(script);}try{const p=await getDocFromServer(ref('settings','aiPolicy'));if(e!==epoch||req!==aiRequest)return;if(p.data()?.enabled!==true||!p.data()?.model){txt('aiStatus','AI 尚未啟用或模型未儲存；請管理員設定。');return;}}catch(err){txt('aiStatus','AI 設定讀取失敗：'+err.message);return;}aiReady=true;syncSourceActions();if(missingTarget)txt('aiStatus','指定錄影已變更或不符合條件，請重新選取來源。')}
async function generateSelected(approveFirst=false){if(aiBusy||!jobStateReady||!aiReady||busy||!current||!user||!$('aiConfirm').checked){txt('aiStatus','請先確認測試資料及費用授權。');return;}const selectedInputs=[...$('aiFiles').querySelectorAll('input:checked')];if(selectedInputs.some(x=>x.dataset.source==='presentation')){txt('aiStatus','簡報請使用背景 AI 撰寫；人工補登即時流程不支援附件。');return;}const ids=selectedInputs.map(x=>x.value);if(ids.length!==1||selectedInputs[0].dataset.source!=='manual'){txt('aiStatus','人工補登每次限一段。');return;}if((aiAttempted||approved.has(current.id)||jobRows.some(j=>j.kind==='ai'&&(j.attempt>0||j.status==='completed')))&&!confirm('再次撰寫可能重複計費，並取代尚未套用的建議稿。確定？'))return;aiAttempted=true;const requestId=newRequestId();const e=epoch,req=aiRequest,id=current.id,uid=auth.currentUser.uid;const still=()=>e===epoch&&req===aiRequest&&current?.id===id&&auth.currentUser?.uid===uid;aiBusy=true;approveGenerate.disabled=true;$('aiGenerate').disabled=$('aiInspect').disabled=true;$('aiApply').hidden=$('aiDiscard').hidden=$('aiResult').hidden=true;aiProposal=null;try{txt('aiStatus','請授權 Google Meet／Drive 唯讀權限…');const token=await googleToken(googleClientId,auth.currentUser.email);if(!still())return;const pending=()=>still()&&jobStateReady&&!jobRows.some(j=>j.kind==='ai'&&activeJob(j))&&$('aiConfirm').checked&&selectedInputs[0].checked&&$('aiFiles').querySelectorAll('input:checked').length===1;
if(!pending())throw Error('來源或任務狀態已變更，請重新確認');txt('aiStatus','正在讀取錄影、擷取音訊及撰寫晨會紀錄。請保持本頁開啟。');if(jobRows.some(j=>j.kind==='ai'&&activeJob(j)))throw Error('此場已有執行中 AI 任務');if(approveFirst){const selected=[...$('aiFiles').querySelectorAll('input:checked')];if(selected.length!==1||selected[0].value!==ids[0]||selected[0].dataset.source!=='manual')throw Error('核准並開始撰寫僅適用單一人工補登錄影');const fid=selected[0].value;await runTransaction(db,async tx=>{const row=await tx.get(ref('recordings',fid));if(!pending()||!row.exists()||!eligibleAI(row.data(),id)||row.data().source!=='manual'||row.data().revision!==Number(selected[0].dataset.revision))throw Error('錄影版本或登入已變更');tx.set(ref('manualAIApprovals',fid),{meetingId:id,revision:row.data().revision,approvedAt:serverTimestamp(),approvedBy:uid});});if(!still())return;
 try{
  const saved=(await getDocFromServer(ref('manualAIApprovals',fid))).data(),at=saved?.approvedAt?.toMillis?.();
  if(saved?.meetingId===id&&saved.revision===Number(selected[0].dataset.revision)&&Number.isFinite(at))selected[0].dataset.validUntil=String(at+86400000);
 }catch{/* Backend re-checks the approval on use. */}
}
if(!pending())throw Error('來源或任務狀態已變更，請重新確認');
await setDoc(ref('immediateAIHistory',id),{requestId,requestedBy:uid,createdAt:serverTimestamp()});if(!pending())throw Error('來源或任務狀態已變更，請重新確認');const data=await analyzeAI(auth,token,id,ids,requestId);if(!still())return;showComparison(data.draft,'AI 即時生成版本',data.promptCategory||'academic');const root=$('aiResult');if(data.media?.length)el('p','Drive 檔案大小：'+data.media.map(x=>(x.sizeBytes/1048576).toFixed(2)+' MB').join('、')+'；合計實際音訊 '+data.audioSeconds+' 秒',root);root.hidden=false;$('aiDiscard').hidden=false;$('aiApply').hidden=isAdminMeeting(current?.type)!==(aiProposalCategory==='administrative');txt('aiStatus',`已生成建議稿（未儲存）｜${data.model}｜音訊 ${data.audioSeconds} 秒｜處理 ${data.elapsedSeconds} 秒｜Token ${data.usage?.totalTokenCount??'未回傳'}（輸入 ${data.usage?.promptTokenCount??'—'}／輸出 ${data.usage?.candidatesTokenCount??'—'}／思考 ${data.usage?.thoughtsTokenCount??'—'}）${data.usedFallback?'｜備援模型':''}｜Prompt ${data.promptVersion}`);}catch(err){if(still())txt('aiStatus','生成失敗：'+err.message+'。可人工重試；未改動既有草稿。');}finally{if(still()){aiBusy=false;$('aiConfirm').checked=false;syncSourceActions();}}};
const approveGenerate=document.createElement('button');
approveGenerate.type='button';approveGenerate.id='aiApproveGenerate';
approveGenerate.hidden=approveGenerate.disabled=true;
$('aiGenerate').after(approveGenerate);
const sourceNote=document.createElement('p');sourceNote.id='sourceNote';sourceNote.setAttribute('role','status');
$('aiFiles').after(sourceNote);
function syncSourceActions(){
 const selected=[...$('aiFiles').querySelectorAll('input:checked:not(:disabled)')];
 const manual=selected.filter(x=>x.dataset.source==='manual');
 const isManual=manual.length>0,valid=Number(manual[0]?.dataset.validUntil)>Date.now();
 const active=jobRows.some(j=>j.kind==='ai'&&activeJob(j));
 const rewrite=aiAttempted||approved.has(current?.id)||jobRows.some(j=>j.kind==='ai'&&['completed','failed','uncertain','expired'].includes(j.status));
 const allowed=aiReady&&jobStateReady&&!aiBusy&&!active;
 const main=$('aiGenerate');
 main.hidden=isManual&&!active;approveGenerate.hidden=!main.hidden;
 main.textContent=active?'查看撰寫進度':rewrite?'AI 重新撰寫':'核准並開始撰寫';
 main.disabled=active?false:!allowed||!selected.length||isManual;
 approveGenerate.disabled=!allowed||selected.length!==1||manual.length!==1;
 approveGenerate.textContent=valid?(rewrite?'AI 重新撰寫':'AI 撰寫晨會紀錄'):'核准並開始撰寫';
 approveGenerate.dataset.mode=valid?'reuse':'approve';
 sourceNote.textContent=active?'此場已有 AI 任務執行中。':isManual?
   selected.length!==1?'人工補登每次限一段，請取消其他錄影與附件。':
   valid?'沿用有效的 24 小時核准，須本人登入 Google 授權。':'人工補登須本人 Google 授權，核准有效 24 小時。':
   '背景撰寫可選最多 4 段 Meet 錄影及有效 PDF，核准有效 24 小時。';
 $('aiInspect').disabled=!aiReady||aiBusy||!selected.length||selected.some(x=>x.dataset.source==='presentation');
}
$('aiGenerate').onclick=()=>{
 if(jobRows.some(j=>j.kind==='ai'&&activeJob(j))){jobsSection.open=true;jobsSection.scrollIntoView({block:'center'});return}
 if(jobStateReady&&aiReady&&!$('aiGenerate').hidden)queueAI();
};
approveGenerate.onclick=()=>{
 const requested=approveGenerate.dataset.mode;syncSourceActions();
 if(requested!==approveGenerate.dataset.mode){$('aiConfirm').checked=false;txt('aiStatus','核准期限已到，請重新確認。');return}
 if(!approveGenerate.disabled&&!approveGenerate.hidden)generateSelected(requested==='approve');
};
$('aiFiles').addEventListener('change',()=>{$('aiConfirm').checked=false;syncSourceActions()});
function enhanceDisclosure(d){const summary=d.querySelector(':scope > summary');summary.addEventListener('click',e=>{if(!d.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;e.preventDefault();const opening=d._mmAnimation? !d._mmTarget:!d.open;const start=d.getBoundingClientRect().height;d._mmAnimation?.cancel();d._mmTarget=opening;d.open=true;const end=opening?d.getBoundingClientRect().height:summary.getBoundingClientRect().height+parseFloat(getComputedStyle(d).paddingTop)+parseFloat(getComputedStyle(d).paddingBottom)+2;const a=d.animate([{height:start+'px',overflow:'hidden'},{height:end+'px',overflow:'hidden'}],{duration:350,easing:'ease-in-out'});d._mmAnimation=a;a.onfinish=()=>{if(d._mmAnimation===a){d.open=opening;d._mmAnimation=null;}};});}
for(const d of [$('aiPanel'),attachmentsSection,jobsSection])enhanceDisclosure(d);
$('aiInspect').onclick=async()=>{if(aiBusy||busy||!current||!user)return;const selectedInputs=[...$('aiFiles').querySelectorAll('input:checked')];if(selectedInputs.some(x=>x.dataset.source==='presentation')){txt('aiStatus','簡報請使用背景 AI 撰寫；人工補登即時流程不支援附件。');return;}const ids=selectedInputs.map(x=>x.value);if(!ids.length||ids.length>4){txt('aiStatus','請選擇 1–4 段錄影。');return;}const e=epoch,req=aiRequest,id=current.id,uid=auth.currentUser.uid,still=()=>e===epoch&&req===aiRequest&&current?.id===id&&auth.currentUser?.uid===uid;aiBusy=true;approveGenerate.disabled=true;$('aiGenerate').disabled=$('aiInspect').disabled=true;try{txt('aiStatus','請授權 Google Meet／Drive 唯讀權限…');const token=await googleToken(googleClientId,auth.currentUser.email);if(!still())return;txt('aiStatus','檢查錄影來源授權及 Drive metadata（不呼叫 Gemini）…');const data=await inspectAI(auth,token,id,ids);if(still())txt('aiStatus',data.message+'\n'+data.media.map(x=>`${x.name}｜${(x.sizeBytes/1048576).toFixed(2)} MB｜${x.durationSeconds??'未知'} 秒`).join('\n'));}catch(err){if(still())txt('aiStatus','來源檢查失敗：'+err.message);}finally{if(still()){aiBusy=false;$('aiConfirm').checked=false;syncSourceActions();}}};
$('aiDiscard').onclick=()=>{markHandled(aiProposalJob);aiProposalJob=null;aiProposal=null;$('aiResult').replaceChildren();$('aiResult').hidden=$('aiApply').hidden=$('aiDiscard').hidden=true;txt('aiStatus','建議稿已捨棄，原草稿不變。');};
$('aiApply').onclick=()=>{if(!aiProposal||!current||busy||aiBusy||conflict||isAdminMeeting(current.type)!==(aiProposalCategory==='administrative'))return;if(AI_FIELDS.some(k=>aiProposal[k]&&$(k).value.trim()&&$(k).value.trim()!==aiProposal[k])&&!confirm('套用會取代已有內容的 AI 對應欄位，其他欄位及正式版本不變。確定？'))return;const proposal={...aiProposal,topic:realTopic(current.topic)||realTopic(aiProposal.topic)};const merged=mergeProposal(Object.fromEntries(AI_FIELDS.map(k=>[k,$(k).value])),proposal);if(AI_FIELDS.some(k=>merged[k].length>FIELDS[k])){txt('aiStatus','建議內容超過欄位長度，未套用；請人工整理。');return;}for(const k of AI_FIELDS)$(k).value=merged[k];sourceReminder=aiProposalReminder;paintSourceReminder();appliedJob=aiProposalJob;reviewedJobId=aiProposalJob;aiProposalJob=null;discussionState=!isAdminMeeting(current.type);discussionSuggested.checked=discussionState;updateMeetingFields();cleanOld.hidden=isAdminMeeting(current.type)||!['q1','a1','q2','a2','comment'].some(k=>hasSuggestionPrefix($(k).value));dirty=true;generation++;clearTimeout(timer);txt('editStatus','AI 建議已填入，請人工檢查後按「儲存草稿」。');txt('aiStatus','已套用至編輯區，尚未儲存。');aiProposal=null;$('aiApply').hidden=$('aiDiscard').hidden=$('aiResult').hidden=true;$('aiResult').replaceChildren();};
function closeEditor(force=false){if((busy||aiBusy||dirty)&&!force)return false;clearTimeout(timer);resetAI();editorRequest++;current=null;appliedJob=null;reviewedJobId=null;sourceReminder=false;dirty=false;conflict=false;setSection('editor',false,false);putForm({});return true;}
let leavePending=false;
const leaveDialog=el('dialog','',document.body);leaveDialog.id='draftLeaveDialog';leaveDialog.setAttribute('aria-labelledby','draftLeaveTitle');
const leaveTitle=el('h2','尚有未儲存的修改',leaveDialog);leaveTitle.id='draftLeaveTitle';const leaveMeeting=el('p','',leaveDialog);const leaveNote=el('p','請選擇如何處理目前修改。',leaveDialog);const leaveActions=el('div','',leaveDialog);leaveActions.className='actions';
for(const [value,label] of [['cancel','繼續編輯'],['discard','捨棄修改'],['save','儲存並離開']]){const b=el('button',label,leaveActions);b.type='button';b.dataset.choice=value;b.onclick=()=>leaveDialog.close(value);}
async function confirmLeave(){if(busy||aiBusy||leavePending)return false;if(!dirty)return true;leavePending=true;const id=current?.id,e=epoch;try{leaveMeeting.textContent=current?`${current.date} ｜ ${displayType(current.type,hospitalPolicy)} ｜ ${current.doctorName}`:'';leaveDialog.returnValue='cancel';const result=new Promise(resolve=>leaveDialog.addEventListener('close',()=>resolve(leaveDialog.returnValue),{once:true}));leaveDialog.showModal();const choice=await result;if(e!==epoch||current?.id!==id)return false;if(choice==='discard')return true;if(choice==='save'){navigate('editor');await save(false);return e===epoch&&current?.id===id&&!dirty&&!conflict;}return false;}finally{leavePending=false;}}
async function leaveEditor(force=false){if(force)return closeEditor(true);if(!await confirmLeave())return false;return closeEditor(true);}
document.addEventListener('click',async e=>{const a=e.target.closest?.('a[data-hybrid]');if(!a||!dirty||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||a.target==='_blank')return;e.preventDefault();if(await confirmLeave()){dirty=false;location.assign(a.href);}},true);
window.addEventListener('beforeunload',e=>{if(dirty||busy||aiBusy){e.preventDefault();e.returnValue='';}});
$('close').onclick=()=>leaveEditor();$('save').onclick=()=>save(false);$('approve').onclick=()=>{if(canApprove(user,current,chiefTypes))save(true)};$('reload').onclick=async()=>{const id=current?.id;if(id&&await confirmLeave())openEditor(id,true);};
$('filter').onchange=()=>{navSequence++;render();};window.addEventListener('hashchange',()=>{if(panelReady)render();});let visibleMonth='';$('month').onchange=async()=>{const next=$('month').value,old=visibleMonth;$('month').value=old;if(current&&!current.date.startsWith(next)&&!await leaveEditor())return;$('month').value=next;visibleMonth=next;if(selectedId&&!meetings.find(m=>m.id===selectedId)?.date.startsWith(next))selectRecord(null,null);navSequence++;listScroll=0;setSharedMonth(next);render();observeMonthJobs();loadDraftInfo(epoch);refreshDocuments(epoch)};$('search').oninput=()=>{navSequence++;renderSearch();};
async function load(e){const [ms,ps,months,chief,sched,hp,mp]=await Promise.all([getDocsFromServer(collection(db,'meetings')),getDocsFromServer(collection(db,'minutesApproved')),getDocFromServer(ref('settings','meetingMonths')),getDocFromServer(ref('settings','chiefPermissions')),getDocFromServer(ref('settings','scheduleMeta')),getDocFromServer(ref('settings','hospitalReport')),getDocFromServer(ref('settings','meetPublic'))]);if(e!==epoch)return;hospitalPolicy=hp.data()||{};hospitalMeet=mp.data()?.enabled===true;
meetings=ms.docs.map(d=>({...d.data(),id:d.id})).filter(m=>m.active&&TYPES.includes(m.type)).sort((a,b)=>a.date.localeCompare(b.date));approved=new Map(ps.docs.map(d=>[d.id,d.data()]));openMonths=months.exists()?months.data().openMonths:DEFAULT_MONTHS;chiefTypes=chief.exists()?chief.data().allowedTypes:DEFAULT_CHIEF_TYPES;if(!Array.isArray(openMonths)||!Array.isArray(chiefTypes))throw Error('權限設定格式不符');const published=publishedSchedule(new Map(ms.docs.map(d=>[d.id,d.data()])),sched.data()?.meta||{});colors=published.meeting_colors||{};expected=new Map(published.meetings.map(x=>[x.meeting_id,x.expected_attendees||[]]));doctorRoster=[];rosterError='';try{if(!sched.exists())throw Error('請管理員先完成正式排程初次同步');doctorRoster=rosterFromSchedule(published.doctors);}catch(err){rosterError=err.message;}
const prior=$('month').value;$('month').replaceChildren();for(const m of [...new Set([...meetings.map(m=>m.date.slice(0,7)),...Array.from(approved.values(),r=>r.date.slice(0,7))])].sort())$('month').add(new Option(m,m));const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit'}).formatToParts(new Date());const now=parts.find(p=>p.type==='year').value+'-'+parts.find(p=>p.type==='month').value;for(const v of [prior,getSharedMonth(),now])if([...$('month').options].some(o=>o.value===v)){ $('month').value=v;break;}
visibleMonth=$('month').value;draftInfo=new Map();draftContent=new Map();draftReview=new Map();draftRequests=new Set();panelReady=true;if(!user.admin&&!['chief','shared'].includes(user.role))$('filter').value='mine';render();renderSearch();observeMonthJobs();loadDraftInfo(e);refreshDocuments(e);}
function render(){if(!user)return;const ym=$('month').value;const monthName=ym?`${ym.slice(0,4)} 年 ${Number(ym.slice(5))} 月`:'';const shortMonth=ym?`${Number(ym.slice(5))} 月`:'';const sum=$('monthExportDetails').querySelector('summary');if(sum.firstChild?.nodeType===3)sum.firstChild.textContent=monthName+'｜整月文件下載';for(const [id,label] of [['monthWord','整月 Word ZIP'],['monthPdf','整月 PDF ZIP'],['monthMerged','整月合併 PDF'],['scheduleWord','本月班表 Word'],['schedulePdf','本月班表 PDF']])txt(id,label);const grant=canDownloadMonth(user,chiefTypes);
 $('monthExports').hidden=!grant;
 txt('monthScope',grant&&user.role==='chief'&&!user.admin?'僅包含統一權限允許的晨會類型：'+chiefTypes.filter(t=>TYPES.includes(t)).map(t=>displayType(t,hospitalPolicy)).join('、'):'');
 const full=user.admin||['chief','shared'].includes(user.role);const rows=meetings.filter(m=>m.date.startsWith($('month').value)&&(full||m.doctorId===user.doctorId||approved.has(m.id)));txt('progress',meetings.length?`已審核紀錄 ${rows.filter(m=>approved.has(m.id)).length} / ${rows.length} 場｜正式文件 ${rows.filter(m=>documentStates.get(m.id)?.version===approved.get(m.id)?.version&&documentStates.get(m.id)?.ready).length} / ${rows.length} 場`:'尚未同步排程，請管理員由 GitHub 匯入 Firestore。');$('filterLabel').hidden=false;$('monthExportDetails').hidden=false;syncSections();$('meetings').replaceChildren();$('filter').querySelector('[value=mine]').disabled=user.role==='shared'||!user.doctorId;if($('filter').value==='mine'&&!user.doctorId)$('filter').value='all';const f=$('filter').value;
for(const m of rows.filter(m=>f==='all'||f==='mine'&&m.doctorId===user.doctorId||f==='pending'&&!approved.has(m.id)||f==='approved'&&approved.has(m.id)||f==='generating'&&approved.has(m.id)&&/等待生成|正在生成|生成中|已排程|等待重試|檢查|準備|提交|等待既有/.test(documentText(m.id,approved.get(m.id).version)))){
 const row=el('article','',$('meetings'));row.className='minute-row';row.dataset.meetingId=m.id;const info=el('div','',row);info.className='minute-info';const head=el('div','',info);head.className='minute-head';const pick=el('button','選取',head);pick.type='button';pick.className='meeting-select';pick.setAttribute('aria-label','選取 '+m.date+' '+displayType(m.type,hospitalPolicy));pick.onclick=()=>chooseMeeting(m.id);row.onclick=ev=>{if(!ev.target.closest('button,a,input,select,textarea'))chooseMeeting(m.id);};const when=el('span',m.date,head);when.className='minute-date';if(m.time)el('small',m.time,when).className='minute-time';const type=el('span',displayType(m.type,hospitalPolicy),head);type.className='minute-type';if(/^#[0-9a-f]{3,8}$/i.test(colors[m.type]||''))type.style.setProperty('--meeting-color',colors[m.type]);const sub=el('div','',head);sub.className='minute-sub';const person=el('div','',sub);person.className='minute-person';
 el('span',m.doctorName,person).className='doctor-name';
 const details=el('div','',sub);details.className='minute-meta';
 const course=effectiveCourse(m,hospitalPolicy);
 if(course)el('small','課程：'+course,details);
 if(hospitalPolicy.showList===true)el('small',locationFor(m,hospitalPolicy,hospitalMeet),details).className='minute-location';
 const official=approved.get(m.id);const status=el('span',official?'已審核 V'+official.version+(draftContent.has(m.id)&&contentDiffers(draftContent.get(m.id),official.content)?' · 修訂中':''):draftInfo.get(m.id)>0?'草稿'+(overdue(m.date,new Date())?' · 逾期':''):draftInfo.has(m.id)?(overdue(m.date,new Date())?'逾期未建立':'未建立'):'未審核',sub);status.className='minute-state '+(official?'done':draftInfo.get(m.id)>0?'draft':'pending');if(official){const b=el('button',status.textContent,status);status.firstChild.remove();b.className='minute-status';b.onclick=()=>showRecord(m.id,official).catch(e=>txt('status',e.message));const ds=el('small','',sub);ds.className='document-progress';ds.dataset.documentId=m.id;ds.dataset.version=String(official.version);ds.setAttribute('role','status');paintDocStatus(ds,m.id,official.version);}
 const aiState=el('small','',status);aiState.className='ai-list-state';aiState.dataset.meetingId=m.id;aiState.hidden=true;if(realTopic(m.topic))el('div',realTopic(m.topic),head).className='minute-topic';const actions=el('div','',row);actions.className='minute-actions';if(canEdit(user,m,chiefTypes)){const b=el('button','編輯',actions);b.setAttribute('aria-label','編輯紀錄');b.onclick=()=>openEditor(m.id).catch(e=>txt('status',e.message));}if(official){const b=el('button','查看晨會紀錄',actions);b.onclick=()=>showRecord(m.id,official).catch(e=>txt('status',e.message));addExports(actions,{mode:'record',id:m.id,version:official.version},true);}}
 paintSelection();paintAIStates();paintAINotice();
}
async function loadDraftInfo(e){const requests=draftRequests;const rows=meetings.filter(m=>m.date.startsWith($('month').value)&&canEdit(user,m,chiefTypes)&&!requests.has(m.id));for(const m of rows)requests.add(m.id);await Promise.all(rows.map(async m=>{try{const s=await getDocFromServer(ref('minutesDrafts',m.id));if(e===epoch&&requests===draftRequests&&!draftInfo.has(m.id)){draftInfo.set(m.id,s.data()?.revision||0);if(s.exists())draftContent.set(m.id,s.data().content);if(s.data()?.aiReview)draftReview.set(m.id,s.data().aiReview);}}catch(err){if(e===epoch)requests.delete(m.id);}}));if(e===epoch&&requests===draftRequests){render();observeMonthJobs();}}
function renderSearch(){const root=$('results');root.replaceChildren();for(const [id,r] of [...approved].sort((a,b)=>b[1].date.localeCompare(a[1].date))){if(!matches(r,$('search').value))continue;const li=el('li',`${r.date} · ${displayType(r.type,hospitalPolicy)} · ${r.doctorName} · V${r.version} `,root);const b=el('button','閱讀',li);b.onclick=()=>showRecord(id,r).catch(e=>txt('status',e.message));}}
async function showRecord(id,r){if(!await switchMeeting(id))return;selectRecord(id,r);navigate('official');const e=epoch;const root=$('record');root.replaceChildren();el('h3','已審核 · 正式 V'+r.version,root);
 if(approved.get(id)?.version===r.version){
  const state=el('p','',root);
  state.className='document-progress';state.dataset.documentId=id;state.dataset.version=String(r.version);
  state.setAttribute('role','status');paintDocStatus(state,id,r.version);
 }
 
 if(typeof r.hasTeachingMaterials==='boolean')el('p','審核時教學附件：'+(r.hasTeachingMaterials?'有':'無'),root);
 if(r.content.discussionSuggested===true)el('p','問答及評語為教學建議（非現場發言）',root);for(const [k,l] of Object.entries(labels)){el('strong',k==='summary'?summaryLabel(r.type):l,root);el('pre',k==='attendees'?attendanceText(r.content[k]):r.content[k]||'',root);}addExports(root,{mode:'record',id,version:r.version});const recordingLink=el('a','查看錄影管理',root);recordingLink.href='./recordings.html?meeting='+encodeURIComponent(id);const button=el('button','查看歷史版本',root);button.onclick=async()=>{try{const s=await getDocsFromServer(collection(db,'minutesApproved',id,'versions'));if(e!==epoch||!root.contains(button))return;button.remove();for(const d of s.docs.sort((a,b)=>b.data().version-a.data().version)){const b=el('button','V'+d.data().version,root);b.onclick=()=>showRecord(id,d.data());}}catch(err){txt('status','歷史讀取失敗：'+err.message);}};}
async function openEditor(id,force=false){navSequence++;if(current?.id===id&&!force){selectRecord(id,approved.get(id));navigate('editor');return;}const candidate=meetings.find(m=>m.id===id);if(!canEdit(user,candidate,chiefTypes))return;if(rosterError)throw Error(rosterError);if(!await leaveEditor(force))return;const e=epoch,req=editorRequest,nav=navSequence,m=meetings.find(m=>m.id===id);if(!canEdit(user,m,chiefTypes))return;const [s,live]=await Promise.all([getDocFromServer(ref('minutesDrafts',id)),getDocFromServer(ref('meetings',id))]);
 if(e!==epoch||req!==editorRequest||nav!==navSequence)return;
 if(!live.exists()||!canEdit(user,live.data(),chiefTypes))throw Error('晨會已變更，請重新整理清單');
 if(live.data().date!==m.date||live.data().type!==m.type||live.data().doctorId!==m.doctorId)throw Error('排程已變更，請重新整理清單');
 Object.assign(m,live.data(),{id});
 if(!canStart(user,m,openMonths,chiefTypes,s.exists()))throw Error('月份未開放且沒有既有紀錄；請管理員開放月份。');const prior=approved.get(id);current=m;selectRecord(id,prior);baseRevision=s.data()?.revision||0;const saved=s.data()?.content||prior?.content;
 const data={...(saved||blank(m,expected.get(id)))};
 if(!realTopic(data.topic))data.topic=realTopic(m.topic);
 if(!saved?.location?.trim())data.location=locationFor(m,hospitalPolicy,false);
 try{putForm(data,!s.exists()&&!prior);const review=s.data()?.aiReview;reviewedJobId=review?.jobId||null;if(review?.pdfOnly&&isAdminMeeting(m.type)){sourceReminder=true;paintSourceReminder();}if(review)draftReview.set(id,review);if(isAdminMeeting(m.type)&&(monthJobRows.get(id)||[]).some(j=>j.kind==='ai'&&j.status==='completed'&&j.draft&&splitSourceSummary(j.draft.summary).reminder&&splitSourceSummary(j.draft.summary).summary.trim()===$('summary').value.trim())){sourceReminder=true;paintSourceReminder();}}catch(err){closeEditor(true);throw err;}savedFingerprint=formFingerprint();dirty=false;conflict=false;generation++;$('heading').hidden=true;txt('editStatus',prior?`正式 V${prior.version} 保留，修改將另開修訂草稿`:'草稿模式');navigate('editor');$('approve').hidden=!canApprove(user,m,chiefTypes);buttons();observeMonthJobs();loadAI().catch(err=>txt('aiStatus',err.message));}
async function save(approve){if(!current||busy||conflict||!user||(approve&&!canApprove(user,current,chiefTypes)))return;clearTimeout(timer);if(!dirty&&!approve&&baseRevision>0)return;const issues=validationIssues(approve);if(issues.length){if(approve){cleanOld.hidden=isAdminMeeting(current?.type)||!['q1','a1','q2','a2','comment'].some(k=>hasSuggestionPrefix($(k).value));renderValidation(issues,true);}else txt('editStatus','草稿尚未儲存：'+issues.map(([k,m])=>labels[k]+' '+m).join('；'));return;}if(approve)clearValidation();let content;try{content=getForm(approve);if(approve&&!ready(content))throw Error('請完成所有紀錄欄位後再審核');if(approve&&['q1','a1','q2','a2','comment'].some(k=>hasSuggestionPrefix(content[k]))){cleanOld.hidden=false;throw Error('仍有舊版 AI 標註：請先核實實際發言，或使用「清理舊版 AI 標註」，再審核。');}}catch(e){txt('editStatus',e.message);return;}if(approve&&!confirm(isAdminMeeting(current.type)?(sourceReminder?'僅依簡報資料整理：已人工確認實際討論及決議？\n':'')+'確認出席、實際討論及決議；無實際問答或主任評語應填不適用。既有正式版本保留。':'請確認實際出席及內容正確；未核實為現場發言的問答與評語須標明為教學建議，不得當作主任或與會者的實際發言。既有正式版本保留。'))return;
const e=epoch,m=current,g=generation,expectedRevision=baseRevision,uid=auth.currentUser?.uid;const savedJob=appliedJob;const fingerprint=formFingerprint();const review={jobId:/^[a-f0-9]{32}$/.test(reviewedJobId||'')?reviewedJobId:'',pdfOnly:!!sourceReminder};busy=true;buttons();txt('editStatus',approve?'審核中…':'儲存中…');$('approve').textContent=approve?'審核中…':'審核成正式紀錄';$('save').textContent=approve?'儲存草稿':'儲存中…';try{
 // Refresh even a pre-existing flag after a rollback or mixed rollout. The attachment
 // service creates only a boolean flag. Never expose private catalog entries.
 const flagRef=ref('presentationFlags',m.id);
 if(approve&&presentationConfigured()){
  if(e!==epoch||auth.currentUser?.uid!==uid)throw Error('登入狀態已變更');
  try{await presentationCall(auth,{action:'syncTeachingMaterials',meetingId:m.id});}
  catch(err){throw Error('無法確認教學附件狀態，請重試。'+err.message);}
 }
 const unchanged=()=>e===epoch&&auth.currentUser?.uid===uid;
 if(!unchanged())throw Error('登入狀態已變更');
 const paths={
  draft:ref('minutesDrafts',m.id),approved:ref('minutesApproved',m.id),
  meeting:ref('meetings',m.id),months:ref('settings','meetingMonths'),
  chief:ref('settings','chiefPermissions'),materials:flagRef,
  version:key=>doc(db,'minutesApproved',m.id,'versions',key)
 };
 const result=await runTransaction(db,tx=>commitMinutes(tx,{
  paths,actor:user,uid,unchanged,now:serverTimestamp,opened:m,approve,review,
  expectedRevision,content
 }));
 if(!unchanged())return;
 if(result.backfill)m.topic=content.topic;
 baseRevision=result.revision;draftReview.set(m.id,review);if(savedJob){markHandled(savedJob);if(appliedJob===savedJob)appliedJob=null;}draftInfo.set(m.id,result.revision);draftContent.set(m.id,content);render();savedFingerprint=fingerprint;dirty=formFingerprint()!==savedFingerprint;txt('editStatus',dirty?'有尚未儲存的後續修改':approve?'已審核 V'+result.record.version:'草稿已儲存');if(result.record){const official=await getDocFromServer(ref('minutesApproved',m.id));if(e===epoch){approved.set(m.id,official.data());render();renderSearch();refreshDocuments(e);if(current?.id===m.id){selectRecord(m.id,official.data());if(activeSection==='editor'&&!dirty)await showRecord(m.id,official.data());}}}}catch(err){if(e===epoch){conflict=err.message.includes('VERSION_CONFLICT');dirty=true;txt('editStatus',conflict?'發現版本或排程衝突。未存文字仍在本頁；請先複製，再重新讀取。':'儲存失敗，未存文字保留：'+err.message);}}finally{busy=false;$('approve').textContent='審核成正式紀錄';$('save').textContent='儲存草稿';if(e===epoch){buttons();}}}
onAuthStateChanged(auth,async u=>{const e=++epoch;panelReady=false;activeSection='panel';selectedRecord=null;selectedId=null;stopMonthJobs();navSequence++;listScroll=0;syncSections();$('monthExportDetails').open=false;setNavUser();$('loginHome').hidden=!!u;clearTimeout(timer);closeEditor(true);user=null;documentStates=new Map();exportStates=new Map();meetings=[];doctorRoster=[];rosterError='';approved.clear();draftInfo=new Map();draftContent=new Map();draftReview=new Map();draftRequests=new Set();$('panel').hidden=$('official').hidden=$('pdfWorkspace').hidden=$('adminLink').hidden=$('staffLink').hidden=$('logout').hidden=true;clearPreview();txt('exportStatus','');$('monthExports').hidden=true;$('record').replaceChildren();$('results').replaceChildren();$('meetings').replaceChildren();txt('status','請先由晨會首頁登入');if(!u?.email)return;try{let d=await getDocFromServer(ref('users',u.uid));if(!d.exists()||d.data().role!=='admin')d=await getDocFromServer(ref('users','invite:'+u.email.toLowerCase()));if(e!==epoch)return;const x=d.data(),admin=d.id===u.uid&&x?.role==='admin';const token=await u.getIdTokenResult();if(e!==epoch)return;if(!x?.enabled||(!admin&&(token.claims.email_verified!==true||token.signInProvider!=='google.com'||(x.role==='shared'?!!x.doctorId:!/^[A-H]$/.test(x.doctorId||''))))){txt('status','帳號未授權');return;}user={...x,admin};setNavUser(x,admin);$('adminLink').hidden=!admin;$('staffLink').hidden=!/^[A-H]$/.test(x.doctorId||'');$('logout').hidden=false;txt('status',x.name||'管理員');await load(e);const recordTarget=new URLSearchParams(location.search).get('record');if(recordTarget&&e===epoch&&approved.has(recordTarget))await showRecord(recordTarget,approved.get(recordTarget));const aiTarget=new URLSearchParams(location.search).get('aiMeeting');if(aiTarget&&e===epoch&&meetings.some(m=>m.id===aiTarget&&canEdit(user,m,chiefTypes))){await openEditor(aiTarget);if(current?.id===aiTarget)$('aiPanel').open=true;}}catch(err){if(e===epoch)txt('status','無法讀取會議紀錄：'+err.message);}});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});

let previewURL=null, exporting=false;
function documentText(id,version){
 const local=exportStates.get(id);
 if(local&&local.version===version)return local.text;
 return formalDocumentState(documentStates.get(id),version).text;
}
function paintDocStatus(node,id,version){
 const text=documentText(id,version);
 node.textContent=text;
 node.setAttribute('aria-label','Word、PDF '+text);
 node.classList.toggle('doc-working',/等待生成|正在生成|生成中|等待重試|檢查|準備|提交/.test(text));
 node.dataset.state=/失敗|撤銷|未完成|結果待確認/.test(text)?'error':text==='文件已備妥'?'ready':/待生成/.test(text)?'pending':'working';
}
function setDocProgress(t,text){exportStates.set(t.id,{version:t.version,text});if($('filter').value==='generating')render();for(const n of document.querySelectorAll('.document-progress'))if(n.dataset.documentId===t.id&&Number(n.dataset.version)===t.version)paintDocStatus(n,t.id,t.version);}
function resetDocProgress(t){exportStates.delete(t.id);if($('filter').value==='generating')render();for(const n of document.querySelectorAll('.document-progress'))if(n.dataset.documentId===t.id&&Number(n.dataset.version)===t.version)paintDocStatus(n,t.id,t.version);}
let docRefreshBusy=false;
setInterval(async()=>{
 if(!user||document.hidden||docRefreshBusy||exporting||!panelReady)return;
 const pending=[...documentStates].filter(([,d])=>!d.ready && (
  ['requested','queued','queuing','running','sending','retrying'].includes(d.status) ||
  (!d.status&&d.until>Date.now())));
 if(!pending.length)return;
 docRefreshBusy=true;
 try{await refreshDocuments(epoch,new Set(pending.map(([id])=>id)));}finally{docRefreshBusy=false;}
},15000);
function clearPreview(){previewTarget=null;pdfEmpty.hidden=false;pdfActions.replaceChildren();if(previewURL)URL.revokeObjectURL(previewURL);previewURL=null;const p=$('pdfPreview');p.hidden=true;$('exportArea').hidden=true;$('previewFrame').removeAttribute('src');$('previewDownload').removeAttribute('href');}
$('previewClose').onclick=()=>{clearPreview();updatePdfActions();};
async function readDocumentIndex({id,version}){return (await getDocFromServer(doc(db,'backgroundDocuments',id,'versions',String(version)))).data();}
const refreshing=new Map();
async function refreshDocuments(e,scope=null){
 const month=$('month').value;
 const rows=meetings.filter(m=>m.date.startsWith(month)&&approved.has(m.id)&&
   (!scope||(typeof scope==='string'?scope===m.id:scope.has(m.id))));
 if(!rows.length)return;
 const request=Symbol();
 await Promise.all(rows.map(async m=>{
  const {version,approvedAt}=approved.get(m.id);
  // A newly approved record may not yet have a dispatcher status. Poll just
  // these fresh versions for a bounded time, even if the editor closes.
  const until=stampMillis(approvedAt)+10*60*1000;
  refreshing.set(m.id,request);
  let state;
  try{
   const [index,status]=await Promise.all([
    readDocumentIndex({id:m.id,version}),
    getDocFromServer(doc(db,'backgroundDocStatus',m.id,'versions',String(version)))
   ]);
   state={version,ready:hasPair(index),status:status.data()?.status,until};
  }catch{state={version,error:true,until};}
  if(e!==epoch||refreshing.get(m.id)!==request||approved.get(m.id)?.version!==version)return;
  refreshing.delete(m.id);documentStates.set(m.id,state);
  for(const n of $('record').querySelectorAll('.document-progress')){
   if(n.dataset.documentId===m.id&&Number(n.dataset.version)===version)paintDocStatus(n,m.id,version);
  }
 }));
 if(e===epoch&&month===$('month').value)render();
}
async function runExport(payload,preview=false){if(exporting){txt('exportStatus','已有文件請求處理中，請稍後再點選。');return;}if(payload.mode==='record'&&!await chooseMeeting(payload.id,selectedRecord?.id===payload.id&&selectedRecord.record.version===payload.version?selectedRecord.record:approved.get(payload.id)))return;const e=epoch;const startNav=navSequence;const startSection=activeSection;const startMonth=$('month').value;const startFilter=$('filter').value;const uid=auth.currentUser?.uid;const still=()=>e===epoch&&auth.currentUser?.uid===uid;const canNavigate=()=>still()&&startNav===navSequence&&startSection===activeSection&&startMonth===$('month').value&&startFilter===$('filter').value;exporting=true;let targets=[];if(payload.mode==='record')setDocProgress(payload,'正在檢查文件…');txt('exportStatus',payload.mode==='schedule'?'正在生成排程…':'正在準備正式文件…');try{
let eligibleMeetings=meetings;
 if(payload.mode==='month'){
  if(!canDownloadMonth(user,chiefTypes))throw Error('無整月匯出權限');
  const [ps,perms]=await Promise.all([getDocsFromServer(collection(db,'minutesApproved')),getDocFromServer(ref('settings','chiefPermissions'))]);
  if(!still())return;
  const allowed=perms.exists()?perms.data().allowedTypes:DEFAULT_CHIEF_TYPES;
  if(!canDownloadMonth(user,allowed))throw Error('整月匯出權限已變更');
  approved=new Map(ps.docs.map(d=>[d.id,d.data()]));
  eligibleMeetings=meetings.filter(m=>inMonthScope(user,allowed,m,approved.get(m.id)));
 }
 targets=downloadTargets(payload,eligibleMeetings,approved);
 if(payload.mode==='month'&&!targets.length)throw Error('本月無可匯出的正式紀錄');
if(targets.length){txt('exportStatus','正在檢查正式文件並補生成…');const issues=await prepareDocuments(targets,{readIndex:readDocumentIndex,submit:t=>submitJob(db,auth,{kind:'docs',meetingId:t.id,version:t.version,download:true}),readJob:async id=>(await getDocFromServer(ref('backgroundJobs',id))).data(),still,onTarget:(t,status)=>{if(still())setDocProgress(t,({checking:'正在檢查文件…',submitting:'提交生成任務…',requested:'等待生成',queued:'等待生成',queuing:'等待生成',running:'正在生成 Word／PDF…',sending:'正在生成 Word／PDF…',retrying:'等待重試',duplicate:'等待既有任務',completed:'文件已備妥',failed:'文件生成失敗，下載時重試',timeout:'背景仍在處理，稍後可下載'})[status]||'背景生成中');},progress:p=>{if(still())txt('exportStatus',`文件準備 ${p.done}/${p.total}，背景處理 ${p.pending} 場`);}});if(!still())return;if(issues.length&&payload.mode==='record')throw Error(issues[0].error);if(issues.length)txt('exportStatus','部分文件未完成，將下載已成功文件');await refreshDocuments(e);}
if(!still())return;const result=await exportFile(auth,payload,preview);if(!still()){if(result)URL.revokeObjectURL(result.url);return;}if(result){if(!canNavigate()){URL.revokeObjectURL(result.url);txt('exportStatus','文件已備妥；目前操作不受影響，可在 PDF 預覽標籤開啟。');return;}const record=selectedRecord?.id===payload.id&&selectedRecord.record.version===payload.version?selectedRecord.record:approved.get(payload.id);if(!record||record.version!==payload.version){URL.revokeObjectURL(result.url);throw Error('正式版本已變更，請重新選擇');}if(!await switchMeeting(payload.id)){URL.revokeObjectURL(result.url);txt('exportStatus','文件已備妥；請儲存目前草稿後開啟預覽。');return;}clearPreview();selectRecord(payload.id,record);previewTarget={id:payload.id,version:payload.version};previewURL=result.url;$('previewFrame').src=result.url;$('previewDownload').href=result.url;$('previewDownload').download=result.filename;$('exportArea').hidden=false;$('pdfPreview').hidden=false;pdfEmpty.hidden=true;updatePdfActions();navigate('pdfWorkspace');}txt('exportStatus','文件已取得');}catch(err){if(still())txt('exportStatus','輸出失敗：'+err.message);}finally{exporting=false;if(still()){await refreshDocuments(e).catch(()=>{});for(const t of targets)resetDocProgress(t);if(payload.mode==='record')resetDocProgress(payload);}}}
function addExports(root,payload,inline=false,includePreview=true){const row=inline?root:el('div','',root);if(!inline)row.className='actions';for(const [name,format,preview] of [['PDF 預覽','pdf',true],['PDF 下載','pdf',false],['Word 下載','docx',false]]){if(preview&&!includePreview)continue;const b=el('button',name,row);b.onclick=()=>runExport({...payload,format},preview);}}
for(const [id,format] of [['monthWord','docx-zip'],['monthPdf','pdf-zip'],['monthMerged','merged-pdf']])$(id).onclick=()=>{if(canDownloadMonth(user,chiefTypes))runExport({mode:'month',month:$('month').value,format});};
for(const [id,format] of [['scheduleWord','docx'],['schedulePdf','pdf']])$(id).onclick=()=>runExport({mode:'schedule',month:$('month').value,format});
