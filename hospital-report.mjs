export const COURSE=['病人安全','醫療品質','醫病溝通','醫學倫理','醫事法規','感染控制','實證醫學','病歷寫作','跨領域','政策推廣'];
export const HOSPITAL_TYPES=['Mortality & Morbidity','Case Conference','Journal Meeting','Combined Meeting','Morning Meeting','特別演講','其他'];
export const TYPE_MAP={'Video':'Morning Meeting','專題演講':'特別演講','綜合大會':'Combined Meeting','Case & Clinical pearls':'Case Conference','VS research meeting':'其他：Research Meeting','影像討論':'Case Conference','科事務會議':'其他：行政會議','RRC會議':'其他：RRC 會議','TransPRK教學':'Morning Meeting'};
export const HEADERS=['日期（星期）','時間','學術活動主題類型','課程分類','晨會主題','負責醫師','地點','人數','備註'];
export const WIDTHS=[12,10,15,8,22,8,10,5,10];
export function locationFor(m,p={},meetEnabled=false){const locs=Array.isArray(p.locations)?p.locations:['13B 討論室','眼科門診區'];const def=locs.includes(p.defaultLocation)?p.defaultLocation:'13B 討論室';const loc=p.individual===true&&locs.includes(m.location)?m.location:def;return loc+(p.includeMeet!==false&&meetEnabled?'與 Google Meet 線上會議':'');}
export function displayType(type,p={}){const n=p.names?.[type];return typeof n==='string'&&n.trim()?n.trim():type;}
export function hospitalType(type,p={}){const t=p.mapping?.[type];return typeof t==='string'&&(HOSPITAL_TYPES.slice(0,-1).includes(t)||/^其他：\S/.test(t))?t:TYPE_MAP[type]||type;}
export function expectedCount(m){if(!Array.isArray(m.expectedAttendees))return '未定';return String(new Set(m.expectedAttendees.filter(x=>typeof x==='string'&&x.trim()&&!/公用帳號|tucheng\.oph@gmail\.com/i.test(x)).map(x=>x.trim())).size);}
export function reportRow(m,p={},meetEnabled=false){const day='日一二三四五六'[new Date(m.date+'T00:00:00Z').getUTCDay()]||'—';const date=m.date+'（'+day+'）';if(m.active!==true)return [date,'—','停會','—','—','—','—','—','—'];return [date,m.time||'未定',hospitalType(m.type,p),effectiveCourse(m,p)||'—',m.topic?.trim()||'未定',m.doctorName||'—',locationFor(m,p,meetEnabled),expectedCount(m),typeof m.notes==='string'?m.notes.replace(/https?:\/\/[^\s<>"'，。；、]+/g,'').trim()||'—':'—'];}
// Missing/empty legacy values inherit. Explicitly choosing no category must survive
// a later change to the type default without rewriting any existing documents.
export const NO_COURSE='__none__';
export function effectiveCourse(m,p={}){
 const value=m.courseCategory==null||m.courseCategory===''?p.courseDefaults?.[m.type]:m.courseCategory;
 return COURSE.includes(value)?value:'';
}
function element(tag,text,parent){
 const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;
}
export function reportControls(card,m,policy,onChange){
 const wrap=element('details','',card);wrap.className='report-controls';
 const summary=element('summary','課程分類',wrap);
 const selection=element('p','',wrap);selection.className='course-description';
 const label=element('label','課程分類',wrap);
 const sel=element('select','',label);
 sel.setAttribute('aria-label','課程分類');
 let inherited=effectiveCourse({type:m.type},policy)||'未指定';
 sel.add(new Option('沿用預設（'+inherited+'）',''));
 for(const v of COURSE)sel.add(new Option(v,v));
 sel.add(new Option('未指定（不沿用預設）',NO_COURSE));
 sel.value=COURSE.includes(m.courseCategory)||m.courseCategory===NO_COURSE?m.courseCategory:'';
 function describe(){
  selection.textContent=(sel.value===NO_COURSE?'未指定（個別設定）':sel.value?sel.value+'（個別設定）':inherited+'（沿用預設）');
 }
 describe();
 sel.onchange=()=>{describe();onChange()};
 let loc=null;
 if(policy.individual===true){
  const l=element('label','晨會表地點（選填）',card);
  loc=element('select','',l);loc.add(new Option('使用預設',''));
  for(const v of policy.locations||[])loc.add(new Option(v,v));
  loc.value=(policy.locations||[]).includes(m.location)?m.location:'';
  loc.onchange=onChange;
 }
 const read=()=>({courseCategory:sel.value,...(loc?{location:loc.value}:{})});
 let original=read();
 return {
  patch:()=>Object.fromEntries(Object.entries(read()).filter(([k,v])=>v!==original[k])),
  commit:()=>{original=read()},
  refreshDefault(p){
   inherited=effectiveCourse({type:m.type},p)||'未指定';
   sel.options[0].textContent='沿用預設（'+inherited+'）';describe();
  },
  enable:ok=>{sel.disabled=!ok;if(loc)loc.disabled=!ok}
 };
}

export function meetingAccess(m,{doctorId,admin=false,shared=false,chief=false,chiefTypes=[],months=[]}={}){
 const open=admin||months.includes(m.date.slice(0,7));
 const own=!!doctorId&&m.doctorId===doctorId;
 const showFiles=admin||shared||own||(chief&&chiefTypes.includes(m.type));
 const content=open&&showFiles;
 const report=open&&(admin||(!shared&&(chief||own)));
 const message=!open?'🔒 此月份尚未開放填寫（唯讀）':!content?(report?
  '僅可設定申報欄位，主題、備註、連結及附件超出此帳號的管理範圍。':'此帳號無這場晨會的編輯權限。'):
  !report?'已開放填寫，申報欄位僅供檢視。':'已開放填寫';
 return {content,report,showFiles,message};
}

// Staff and admin edit the same fields. Compute each permission independently:
// ordinary/shared editors and a chief with a report-only meeting never gain new rights.
export function mountMeetingContent(card,x,{policy,all,guard,access,write,author,attachments}){
 const top=element('div','',card);top.className='meeting-top';
 const heading=element('h3','',top);
 let report;
 function setName(p){
  report?.refreshDefault(p);
  heading.textContent=x.date+' · '+x.time+' · '+displayType(x.type,p)+(all?' · '+x.doctorName:'');
 }
 setName(policy);
 element('p','主題、備註及參考網址將公開，請勿填寫病人個資。',card);
 const reason=element('span','',top);reason.className='meeting-access';
 const content=element('div','',card);
 function field(label,tag,value,maxLength){
  const l=element('label',label,content),n=element(tag,'',l);l.className='content-label';
  n.value=value;n.maxLength=maxLength;return n;
 }
 const topic=field('晨會主題','input',x.topic||'',300);
 const notes=field('備註','textarea',x.notes||'',4000); notes.placeholder='選填';
 const links=element('div','',content);
 const linksTitle=element('p','參考網址',links);linksTitle.className='content-label';element('small','（最多 10 筆）',linksTitle);
 const inputs=[];
 function add(v=''){
  if(inputs.length>=10)return;
  const row=element('div','',links),input=element('input','',row);
  Object.assign(input,{type:'url',placeholder:'https://…',value:typeof v==='string'?v:'',maxLength:2000});
  inputs.push(input);input.setAttribute('aria-label','參考網址');
  element('button','移除',row).onclick=()=>{inputs.splice(inputs.indexOf(input),1);row.remove();mark()};
  input.oninput=mark;
 }
 for(const v of (Array.isArray(x.links)?x.links:[]))add(v);
 const addLink=element('button','＋ 新增參考網址',content);
 addLink.className='editor-add';addLink.onclick=()=>add();
 let holder,attachmentBox,attachmentMode,attachmentSeen=false;
 if(attachments){
  attachmentBox=element('div','',card);attachmentBox.className='editor-files';
  const caption=element('p','教學附件',attachmentBox);caption.className='content-label';
  element('small','（上傳後立即生效）',caption);
  // A long month may contain dozens of cards. Fetch only once near the viewport.
  if(typeof IntersectionObserver==='function'){
   const observer=new IntersectionObserver(entries=>{
    if(!guard()||!attachmentBox.isConnected){observer.disconnect();return}
    if(entries.some(entry=>entry.isIntersecting)){
     observer.disconnect();attachmentSeen=true;loadFiles();
    }
   },{rootMargin:'240px'});
   observer.observe(attachmentBox);
  }else attachmentSeen=true;
 }
 report=reportControls(card,x,policy,mark);
 const state=element('p','最後儲存：'+(x.updatedAt?.toDate?.()?.toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false})||'尚未儲存')+(x.updatedByDoctorId?' · '+(x.updatedByDoctorId==='shared'?'公用帳號':x.updatedByDoctorId==='管理員'?'管理員':'醫師 '+x.updatedByDoctorId):''),card);
 state.setAttribute('role','status');
 const save=element('button','儲存晨會內容',card);save.type='button';save.className='save-meeting';
 const read=()=>({topic:topic.value,notes:notes.value,links:inputs.map(n=>n.value.trim()).filter(Boolean)});
 let base=read(),busy=false;
 const changedContent=()=>JSON.stringify(base)!==JSON.stringify(read());
 function mark(){
  const dirty=changedContent()||Object.keys(report.patch()).length>0;
  card.dataset.dirty=String(dirty);state.textContent=dirty?'尚未儲存':'沒有未儲存的變更';
 }
 topic.oninput=notes.oninput=mark;
 function loadFiles(){
  const editable=access().content;
  if(holder&&attachmentMode===editable)return;
  holder?.remove();holder=element('div','',attachmentBox);attachmentMode=editable;
  if(!editable)element('small','目前僅能瀏覽附件。',holder);
  const mount=element('div','',holder);
  attachments(mount,editable,()=>guard()&&mount.isConnected&&editable===access().content);
 }
 function refresh(){
  const rights=access();
  reason.textContent=rights.message||(rights.content?'已開放填寫':'唯讀');reason.dataset.open=String(rights.content);
  for(const n of content.querySelectorAll('input,textarea,button'))n.disabled=busy||!rights.content;
  report.enable(!busy&&rights.report);
  save.disabled=busy||(!rights.content&&!rights.report);
  if(attachmentSeen&&guard())loadFiles();
 }
 save.onclick=async()=>{
  if(!guard()||busy)return;
  const rights=access(),patch=report.patch();
  if((!rights.content&&changedContent())||(!rights.report&&Object.keys(patch).length)){
   state.textContent='編輯權限已變更，尚未儲存。';return;
  }
  busy=true;refresh();
  try{
   if(changedContent()){
    const values=read();
    for(const v of values.links){
     let url;try{url=new URL(v)}catch{}
     if(!url||!['http:','https:'].includes(url.protocol)||v.length>2000)throw Error('請輸入有效的 HTTP/HTTPS 網址');
    }
    // Avoid replacing a concurrent review's newly filled topic when editing only notes.
    for(const [key,value] of Object.entries(values)){
     if(x[key]==null||JSON.stringify(value)!==JSON.stringify(base[key]))
      patch[key]=typeof value==='string'?value.trim():value;
    }
    patch.updatedByDoctorId=author;
   }
   if(!Object.keys(patch).length){state.textContent='沒有未儲存的變更';return}
   state.textContent='儲存中…';await write(patch);
   if(!guard())return;
   Object.assign(x,patch);base=read();report.commit();card.dataset.dirty='false';
   state.textContent='已成功儲存 · '+new Date().toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
  }catch(e){if(guard())state.textContent='儲存失敗，已保留編輯內容。'+e.message;}
  finally{busy=false;refresh()}
 };
 refresh();return {refresh,setName};
}
