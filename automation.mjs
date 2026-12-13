import {mountOverview,overviewSource} from './ai-overview.mjs?v=51205';
import {displayType} from './hospital-report.mjs?v=51205';
import {subscribeJobs,revokeJob} from './background-client.mjs?v=51205';
import {activeJob,jobText,jobStatuses} from './background-model.mjs?v=51205';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getAuth,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {getFirestore,doc,collection,query,orderBy,limit,getDocsFromServer,getDocFromServer,setDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {firebaseConfig} from './firebase-config.js';
import {setNavUser} from './site-nav.js?v=51205';
import {TYPES} from './minutes-model.mjs?v=51205';
const $=id=>document.getElementById(id),db=getFirestore(initializeApp(firebaseConfig)),auth=getAuth(),policy=doc(db,'settings','automation');
let names={};
const overview=mountOverview($('aiOverview'),{
 ...overviewSource(db,{doc,getDocFromServer,collection,query,orderBy,limit,getDocsFromServer}),
 displayName:type=>displayType(type,names),labels:jobStatuses,
 allowed:()=>admin&&firebaseConfig.projectId==='morning-meeting-test'
});
const presSettings=document.createElement('details');presSettings.innerHTML='<summary>簡報附件與 AI 容量設定</summary>'; $('saveDefaults').after(presSettings);const presInputs={};for(const [k,label,def,min,max,scale] of [['maxFiles','每場有效附件份數',3,1,10,1],['maxBytes','單檔容量 MB',100,1,200,1000000],['aiFiles','AI 附件份數',5,1,10,1],['aiPages','AI 文件總頁數',200,1,500,1],['aiBytes','AI 文件合計 MB',100,1,200,1000000]]){const l=document.createElement('label');l.textContent=label+' ';const n=document.createElement('input');n.type='number';n.min=min;n.max=max;n.step=1;n.value=def;l.append(n);presSettings.append(l);presInputs[k]={n,def,scale,min,max};}const presSave=document.createElement('button');presSave.type='button';presSave.textContent='儲存附件設定';presSettings.append(presSave);presSave.onclick=async()=>{if(!admin)return;try{const data={};for(const [k,{n,min,max,scale}] of Object.entries(presInputs)){const v=Number(n.value);if(!Number.isSafeInteger(v)||v<min||v>max)throw Error('附件限制超過允許範圍');data[k]=v*scale;}await setDoc(doc(db,'settings','presentationPolicy'),{...data,updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});$('status').textContent='附件設定已儲存';}catch(e){$('status').textContent=e.message;}};
const features={detect:['自動偵測 Google Meet 錄影',true],pair:['明確時間自動配對（不自動分享）',true],rename:['自動命名及歸檔（尚未開放）',false],ai:['允許已授權的 AI 背景生成',true],draft:['無既有草稿時自動儲存 AI 草稿',true],export:['審核後自動 Word/PDF',true],retry:['可安全重試的失敗最多再試兩輪',true],remind:['統計未完成及逾期晨會',true]};
let epoch=0,admin=false,stopJobs=null,meetingNames=new Map();function check(root,id,label,available=true){const l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.id=id;c.disabled=!available;l.append(c,document.createTextNode(label));$(root).append(l);return c;}
for(const [key,[label,available]] of Object.entries(features))check('features',key,label,available);TYPES.forEach((t,i)=>{check('types','type'+i,t);check('defaultTypes','default'+i,t)});
$('saveDefaults').onclick=async()=>{if(!admin)return;try{await setDoc(doc(db,'settings','backgroundDefaults'),{aiTypes:TYPES.filter((_,i)=>$('default'+i).checked),updatedAt:serverTimestamp(),updatedBy:auth.currentUser.uid});$('status').textContent='AI 預設勾選已儲存';}catch(e){$('status').textContent=e.message}};
function renderJobs(rows){const root=$('jobs');root.replaceChildren();for(const j of rows){const div=document.createElement('article');div.style.cssText='padding:12px;border:1px solid #52647e;border-radius:8px;margin:10px 0;overflow-wrap:anywhere';const add=(tag,text,parent=div)=>{const x=document.createElement(tag);x.textContent=text;parent.append(x);return x;};add('strong',meetingNames.get(j.meetingId)||j.meetingId);const status=add('p',`${jobStatuses[j.status]||j.status} · ${j.kind==='ai'?'AI 紀錄':'Word／PDF'} · ${j.createdAt?.toDate?.()?.toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})||''}`);status.style.color=j.status==='completed'?'#86efac':j.status==='failed'?'#fca5a5':j.status==='uncertain'?'#fcd34d':'inherit';if(j.error)add('p',j.error);const detail=add('details','');add('summary','技術資訊',detail);const d=j.diagnostics||{};add('p',[jobText(j),j.errorCode,d.finishReason||j.usage?.finishReason,`輸入 ${j.usage?.promptTokenCount??'—'}／輸出 ${j.usage?.candidatesTokenCount??'—'}／思考 ${j.usage?.thoughtsTokenCount??'—'}／上限 ${d.maxOutputTokens??j.usage?.maxOutputTokens??'—'}`,d.jsonPosition!=null?'JSON 位置 '+d.jsonPosition:''].filter(Boolean).join('｜'),detail);if(activeJob(j)){const b=add('button','撤銷');b.onclick=async()=>{if(confirm('撤銷任務？已送出 API 可能仍計費。'))try{await revokeJob(db,j.id)}catch(e){$('status').textContent=e.message}};}root.append(div);}}

async function refresh(){const e=epoch;if(!admin)return;const [s,bg]=await Promise.all([getDocFromServer(doc(db,'automationRuns','latest')),getDocFromServer(doc(db,'backgroundRuns','latest'))]);if(e!==epoch||!admin)return;const b=bg.data();$('bgRuns').textContent=b?`背景派送：${b.status==='completed'?'完成':'失敗'}｜${b.checkedAt?.toDate?.()?.toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})||''}｜本次派送 ${b.dispatched??0} 件${b.autoFirst?'｜首次草稿 '+(b.autoFirst.status==='disabled'?'停用':'本次預留 '+b.autoFirst.reserved+' 場')+'；'+Object.entries(b.autoFirst.reasons||{}).map(([k,n])=>(({waiting:'等待錄影及附件',no_recording:'尚無錄影',unverified_source:'來源未確認',not_eligible:'不符啟用時間或場次',not_reserved:'已有紀錄／權限或額度限制',reservation_error:'預留錯誤',meet_verification:'Meet 來源未收齊或無法驗證',expired:'超過自動期限',attachment_limit:'附件超限',recording_limit:'錄影超限',invalid_attachment:'附件來源錯誤',unverified_time:'錄影時間未驗證'})[k]||k)+': '+n).join('、'):''}`:'尚無 V5.117 背景派送紀錄（請確認獨立 Scheduler 已啟用）';const r=s.data();$('runs').textContent=r?[ `執行時間：${new Date(r.checkedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})}`, `狀態：${({completed:'完成',disabled:'停用',running:'執行中',failed:'失敗',blocked:'已阻擋'})[r.status]||r.status}`, `新匯入：${r.imported??0} 段`, `本次配對：${r.paired??0} 段`, `尚未配對：${r.pending??0} 段`, `逾期晨會：${r.overdue??0} 場`, `失敗次數：${r.failures??0}`, ...(r.blocked||[]).filter(x=>! /^(ai|draft|export):/.test(x)), ...(r.errorType?[r.errorType]:[]) ].join('\n'):'尚無背景執行紀錄；請確認 Cloud Run 與 Scheduler 已部署。';}
$('refresh').onclick=()=>{overview.refresh();refresh().catch(err=>$('status').textContent=err.message);};
$('logout').onclick=()=>signOut(auth);
onAuthStateChanged(auth,async u=>{const e=++epoch;stopJobs?.();stopJobs=null;admin=false;overview.reset();names={};meetingNames.clear();$('aiOverview').hidden=true;$('jobHistory').open=false;$('bgRuns').textContent='';$('jobs').replaceChildren();setNavUser();$('controls').hidden=true;$('save').disabled=true;$('logout').hidden=!u;$('loginHome').hidden=!!u;$('identity').textContent='';$('runs').textContent='';if(!u){$('status').textContent='請先登入';return;}try{const s=await getDocFromServer(doc(db,'users',u.uid));if(e!==epoch)return;if(firebaseConfig.projectId!=='morning-meeting-test'||s.data()?.enabled!==true||s.data()?.role!=='admin')throw Error('僅限 TEST 管理員');admin=true;$('aiOverview').hidden=false;overview.refresh();setNavUser(s.data(),true);$('identity').textContent=s.data().name||u.email;const hp=await getDocFromServer(doc(db,'settings','hospitalReport'));if(e!==epoch||!admin)return;names=hp.data()||{};overview.render();TYPES.forEach((t,i)=>{for(const key of ['type','default'])$(key+i).nextSibling.textContent=displayType(t,names);});const d=await getDocFromServer(policy);if(e!==epoch||!admin)return;const p=d.data()||{};$('enabled').checked=p.enabled===true;for(const [k,[,available]] of Object.entries(features))$(k).checked=available&&p[k]===true;TYPES.forEach((t,i)=>$('type'+i).checked=(p.types||[]).includes(t));const defaults=await getDocFromServer(doc(db,'settings','backgroundDefaults'));if(e!==epoch)return;TYPES.forEach((t,i)=>$('default'+i).checked=(defaults.data()?.aiTypes??TYPES).includes(t));const ps=await getDocFromServer(doc(db,'settings','presentationPolicy'));if(e!==epoch)return;for(const [k,{n,def,scale}] of Object.entries(presInputs))n.value=(ps.data()?.[k]??def*scale)/scale;$('controls').hidden=false;$('save').disabled=false;$('status').textContent='設定已載入';await refresh();}catch(err){if(e===epoch)$('status').textContent=err.message;}});
$('save').onclick=async()=>{if(!admin)return;const e=epoch,uid=auth.currentUser.uid;const p={enabled:$('enabled').checked,types:TYPES.filter((_,i)=>$('type'+i).checked),updatedAt:serverTimestamp(),updatedBy:uid};for(const [k,[,available]] of Object.entries(features))p[k]=available&&$(k).checked;if(p.enabled&&!confirm('確認啟用所選 TEST 自動化？若首次建稿政策已核准，符合條件的場次可能自動使用付費 AI。正式審核可觸發文件儲存，原始錄影不會移動。'))return;$('save').disabled=true;try{await setDoc(policy,p);if(e===epoch)overview.refresh();if(e===epoch)$('status').textContent='已儲存設定；實際執行以背景服務回報為準。';}catch(err){if(e===epoch)$('status').textContent='儲存失敗：'+err.message;}finally{if(e===epoch)$('save').disabled=false;}};

// Full history includes technical details and job actions. Read it only on demand.
let historyRequest=0;
$('jobHistory').addEventListener('toggle',async()=>{
  const e=epoch,r=++historyRequest;
  stopJobs?.();stopJobs=null;
  meetingNames.clear();
  const root=$('jobs');
  root.replaceChildren();
  const active=()=>e===epoch&&r===historyRequest&&admin&&$('jobHistory').open;
  if(!active())return;
  root.textContent='載入任務…';
  const failed=()=>{if(active())root.textContent='無法讀取任務，請收合後再試。';};
  try{
    const rows=await getDocsFromServer(collection(db,'meetings'));
    if(!active())return;
    meetingNames=new Map(rows.docs.map(d=>{
      const m=d.data();
      return [d.id,[m.date,displayType(m.type,names),m.doctorName].filter(Boolean).join('｜')];
    }));
    stopJobs=subscribeJobs(db,null,jobs=>{
      if(!active())return;
      if(jobs.length)renderJobs(jobs);
      else root.textContent='尚無背景任務';
    },failed);
  }catch{failed();}
});
