import {PRESENTATION_URL} from './presentation-config.js?v=51180';
export const presentationConfigured=()=>/^https:\/\/[a-z0-9.-]+\.run\.app\/?$/i.test(PRESENTATION_URL);
export async function presentationCall(auth,payload){
 const u=auth.currentUser;if(!u)throw Error('請先登入');if(!presentationConfigured())throw Error('附件服務尚未設定');
 const token=await u.getIdToken();if(auth.currentUser?.uid!==u.uid)throw Error('登入已變更');
 const response=await fetch(PRESENTATION_URL.replace(/\/$/,'')+'/presentation',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});
 const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||`附件服務錯誤 ${response.status}`);if(auth.currentUser?.uid!==u.uid)throw Error('登入已變更');return data;
}
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
const unb64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
export async function uploadPresentation(auth,mid,file,{id,revision,progress=()=>{},still=()=>true}={}){
 if(!file||!(/\.(pptx?|pdf)$/i.test(file.name)))throw Error('僅接受 PPT、PPTX、PDF');
 const call=(action,p={})=>{if(!still())throw Error('頁面已變更');return presentationCall(auth,{action,meetingId:mid,...p});};
 const start=await call('start',{name:file.name,size:file.size,deidentified:true,...(id?{id,revision}:{})});let offset=start.offset,failures=0;
 while(offset<file.size){
  const end=Math.min(file.size,offset+start.chunkSize),data=b64(new Uint8Array(await file.slice(offset,end).arrayBuffer()));
  try{const r=await call('chunk',{session:start.session,offset,data});if(!Number.isSafeInteger(r.offset)||r.offset<=offset||r.offset>file.size)throw Error('分段未前進');offset=r.offset;failures=0;}
  catch(e){if(++failures>3)throw e;const status=await call('status',{session:start.session});if(!Number.isSafeInteger(status.offset)||status.offset<0||status.offset>file.size)throw Error('續傳位置不符');offset=status.offset;}
  progress(offset/file.size);
 }
 return call('finish',{session:start.session});
}
export async function fetchPresentation(auth,mid,file,{progress=()=>{},still=()=>true,preview=false}={}){
 if(preview&&file.mime!=='application/pdf'){
  if(!still())throw Error('頁面已變更');const r=await presentationCall(auth,{action:'preview',meetingId:mid,id:file.id,revision:file.revision});if(!still())throw Error('頁面已變更');return new Blob([unb64(r.data)],{type:'application/pdf'});
 }
 const chunks=[];let offset=0;
 while(offset<file.size){if(!still())throw Error('頁面已變更');const r=await presentationCall(auth,{action:'read',meetingId:mid,id:file.id,revision:file.revision,offset});const data=unb64(r.data);if(r.offset!==offset+data.length||r.offset>file.size||!data.length)throw Error('下載分段不符');chunks.push(data);offset=r.offset;progress(offset/file.size);}
 if(!still())throw Error('頁面已變更');const blob=new Blob(chunks,{type:file.mime});
 // Verify bytes after chunked transfer; avoid returning a mismatched revision.
 if(file.sha256&&crypto.subtle){const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');if(hash!==file.sha256)throw Error('附件下載內容已變更');}
 return blob;
}
const activeUrls=new Set();
function release(url){if(url){URL.revokeObjectURL(url);activeUrls.delete(url);}}
export function clearPresentationPreviews(){for(const u of activeUrls)URL.revokeObjectURL(u);activeUrls.clear();}
function download(blob,name){const url=URL.createObjectURL(blob);activeUrls.add(url);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>release(url),60000);}
function elem(parent,tag,text=''){const x=document.createElement(tag);x.textContent=text;parent.append(x);return x;}
function button(parent,text,action){const b=elem(parent,'button',text);b.type='button';b.onclick=action;return b;}
export async function mountPresentations(root,{auth,meetingId,editable=false,admin=false,guard=()=>true,onChange=()=>{},compact=false}={}){
 const uid=auth.currentUser?.uid;const still=()=>!!uid&&auth.currentUser?.uid===uid&&guard()&&root.isConnected;
 if(!still()||!presentationConfigured()){root.replaceChildren();return [];}
 root.replaceChildren();const status=elem(root,'p','讀取教學附件…');status.setAttribute('aria-live','polite');const content=elem(root,'div');let busy=false,previewURL=null;
 const call=(action,p={})=>{if(!still())throw Error('頁面已變更');return presentationCall(auth,{action,meetingId,...p});};
 const perform=async fn=>{if(busy||!still())return;busy=true;for(const b of content.querySelectorAll('button,input'))b.disabled=true;try{await fn();}catch(e){if(still())status.textContent=e.message;}finally{busy=false;for(const b of content.querySelectorAll('button,input'))b.disabled=false;}};
 async function render(){const result=await call('list');if(!still())return [];content.replaceChildren();const files=result.files||[],canEdit=editable&&result.canEdit;status.textContent=files.some(x=>!x.hidden)?`教學附件 ${files.filter(x=>!x.hidden).length} 份`:'尚無教學附件';
  function chooser(parent,file){const input=elem(parent,'input');input.type='file';input.accept='.ppt,.pptx,.pdf';input.hidden=true;button(parent,file?'更新附件':'上傳簡報／PDF',()=>input.click());input.onchange=()=>{const f=input.files?.[0];if(!f)return;if(!confirm('確認附件已去識別化且院方允許科內教學使用？AI 分析會另行核准。')){input.value='';return;}perform(async()=>{status.textContent='建立上傳工作階段…';await uploadPresentation(auth,meetingId,f,{...(file?{id:file.id,revision:file.revision}:{}),still,progress:p=>status.textContent=`上傳 ${Math.round(p*100)}%`});await render();onChange();});};}
  function row(parent,file,history=false){const line=elem(parent,'div');line.style.cssText='padding:8px 0;border-bottom:1px solid #52647e;overflow-wrap:anywhere';elem(line,'strong',`${file.name} · V${file.revision}${file.hidden?'（已隱藏）':''}`);elem(line,'small',` ${(file.size/1e6).toFixed(1)} MB `);
   button(line,'下載',()=>perform(async()=>{const blob=await fetchPresentation(auth,meetingId,file,{still,progress:p=>status.textContent=`下載 ${Math.round(p*100)}%`});if(still()){download(blob,file.name);status.textContent='附件已下載';}}));
   button(line,'預覽',()=>perform(async()=>{status.textContent='準備 PDF 預覽…';const blob=await fetchPresentation(auth,meetingId,file,{still,preview:true});if(!still())return;release(previewURL);previewURL=URL.createObjectURL(blob);activeUrls.add(previewURL);const view=elem(content,'div');const link=elem(view,'a','開啟 PDF 預覽（新分頁）');link.href=previewURL;link.target='_blank';link.rel='noopener noreferrer';button(view,'關閉預覽',()=>{release(previewURL);previewURL=null;view.remove();});status.textContent='預覽已準備；請點選連結';}));
   if(canEdit&&!history){const more=elem(line,'details');elem(more,'summary','附件管理');chooser(more,file);button(more,file.hidden?'恢復顯示':'隱藏附件',()=>perform(async()=>{if(!confirm(file.hidden?'恢復顯示？':'隱藏附件？歷史版本仍保留。'))return;await call('hide',{id:file.id,revision:file.revision,hidden:!file.hidden});await render();onChange();}));button(more,'歷史版本',()=>perform(async()=>{const r=await call('history',{id:file.id,revision:file.revision});const h=elem(more,'div');for(const v of r.versions.filter(v=>v.revision!==file.revision))row(h,v,true);if(r.versions.length<=1)elem(h,'small','沒有舊版');}));if(admin&&file.hidden)button(more,'永久刪除未引用附件',()=>perform(async()=>{if(!confirm('永久刪除全部未被 AI 引用的版本？此操作不可復原。'))return;await call('delete',{id:file.id,revision:file.revision,confirm:true});await render();onChange();}));}
  }
  for(const file of files.filter(f=>canEdit||!f.hidden))row(content,file);
  if(canEdit){const n=files.filter(f=>!f.hidden).length;if(n<result.policy.maxFiles)chooser(content);elem(content,'small',` 每場最多 ${result.policy.maxFiles} 份有效附件，單檔上限 ${result.policy.maxBytes/1e6} MB`);}
  return files.filter(f=>!f.hidden);
 }
 try{return await render();}catch(e){if(still())status.textContent=e.message;return [];}
}
