// Read-only Meet / Drive discovery, authenticated by a short-lived browser OAuth token.
// No token persistence, file download, modification, sharing, or deletion.
import {validId,meetCode,monthRange,SHARED_EMAIL,matchRecording} from './recordings-model.mjs';
export const MEET_SCOPE='https://www.googleapis.com/auth/meetings.space.readonly';
export const DRIVE_SCOPE='https://www.googleapis.com/auth/drive.meet.readonly';
const API='https://meet.googleapis.com/v2/';
async function json(url,token,fetcher){const res=await fetcher(url,{headers:{Authorization:'Bearer '+token},cache:'no-store'});if(!res.ok){const e=await res.json().catch(()=>({}));throw Error(`Google API ${res.status}：${String(e.error?.message||'請檢查 API 及 OAuth 權限').slice(0,220)}`);}return res.json();}
async function allPages(base,field,token,fetcher,params={},pageSize=100){const items=[],seen=new Set();let next='';for(let i=0;i<30;i++){const url=new URL(base);for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);url.searchParams.set('pageSize',String(pageSize));if(next)url.searchParams.set('pageToken',next);const body=await json(url.toString(),token,fetcher);if(body[field]!==undefined&&!Array.isArray(body[field]))throw Error('Google API 清單格式異常');items.push(...(body[field]||[]));next=body.nextPageToken||'';if(!next)return items;if(seen.has(next))throw Error('Google API 分頁重複');seen.add(next);}throw Error('Google API 分頁過多，請縮小偵測範圍');}
export async function discover({token,meetUrl,month,meetings,driveMetadata=false,fetcher=fetch}){
 if(typeof token!=='string'||!token)throw Error('尚未取得 Google 授權');
 const who=await json('https://openidconnect.googleapis.com/v1/userinfo',token,fetcher);if(who.email?.toLowerCase()!==SHARED_EMAIL||who.email_verified!==true)throw Error('請使用專用公用帳號授權 Google Meet，不能使用其他 Google 帳號');
 const code=meetCode(meetUrl),range=monthRange(month);
 const conferences=await allPages(API+'conferenceRecords','conferenceRecords',token,fetcher,{filter:`space.meeting_code = "${code}" AND start_time >= "${range.start}" AND start_time <= "${range.end}"`});
 const candidates=[],seen=new Set(),warnings=[];let processing=0;
 for(const c of conferences){if(!/^conferenceRecords\/[A-Za-z0-9_-]{1,200}$/.test(c.name||''))throw Error('Meet 會議資源格式異常');
  const recs=await allPages(API+c.name+'/recordings','recordings',token,fetcher);
  for(const r of recs){if(r.state!=='FILE_GENERATED'){processing++;continue;}const fileId=r.driveDestination?.file;if(!validId(fileId)){warnings.push('一筆已生成錄影未提供有效 File ID');continue;}if(seen.has(fileId))continue;seen.add(fileId);
   let originalName='',sizeBytes=-1,sharing='未檢查 Drive 權限';
   if(driveMetadata){try{const url=new URL('https://www.googleapis.com/drive/v3/files/'+fileId);url.searchParams.set('fields','id,name,size,mimeType,trashed,permissions(type,role,deleted)');const f=await json(url.toString(),token,fetcher);if(f.trashed||!String(f.mimeType||'').startsWith('video/')){warnings.push(`${fileId}：檔案已在垃圾桶或不是影片，不匯入`);continue;}originalName=String(f.name||'').slice(0,240);const size=Number(f.size);if(Number.isSafeInteger(size)&&size>=0)sizeBytes=size;sharing=Array.isArray(f.permissions)&&f.permissions.length?(f.permissions.some(p=>!p.deleted&&p.type!=='user')?'含非個別使用者權限；請先在 Drive 修正':'目前回傳個別使用者權限；仍須人工核對白名單'):'未取得完整 Drive 權限資訊';}catch(e){sharing='無法取得 Drive metadata；請人工核對';warnings.push(`${fileId}：${e.message}`);}}
   const startTime=String(r.startTime||''),endTime=String(r.endTime||'');const match=matchRecording({startTime,endTime},meetings);candidates.push({fileId,originalName,sizeBytes,startTime,endTime,meeting:match.meeting,reason:match.reason,sharing});
  }
 }
 return {candidates,processing,warnings};
}
