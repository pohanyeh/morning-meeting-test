// V5.110: pure domain logic, no cloud dependency.
export const TYPES = ['科事務會議','RRC會議','VS research meeting','影像討論','綜合大會','Case & Clinical pearls','Video','TransPRK教學','專題演講'];
export const DEFAULT_MONTHS=['2026-12'];
export const DEFAULT_CHIEF_TYPES=['Video','專題演講','影像討論','綜合大會','Case & Clinical pearls'];
export const FIELDS = {topic:300,chair:100,location:100,attendees:1000,summary:20000,q1:3000,a1:6000,q2:3000,a2:6000,comment:6000};
export function canEdit(user,meeting,chiefTypes){return Boolean(user?.enabled&&meeting&&meeting.active===true&&TYPES.includes(meeting.type)&&(user.admin||(user.role==='shared'?!user.doctorId:user.doctorId===meeting.doctorId)||(user.role==='chief'&&chiefTypes.includes(meeting.type))));}
export function canApprove(user,meeting,chiefTypes){return canEdit(user,meeting,chiefTypes);}
export function canStart(user,meeting,openMonths,chiefTypes,existing){return canEdit(user,meeting,chiefTypes)&&(existing||user.admin||openMonths.includes(meeting.date.slice(0,7)));}
export function blank(meeting,expected=[]){return {topic:meeting.topic||'',chair:'周宏達主任',location:'13B 討論室',attendees:expected.join('、'),summary:'',q1:'',a1:'',q2:'',a2:'',comment:''};}
export function normalize(input){const o={};for(const [k,n] of Object.entries(FIELDS)){const v=input[k];if(typeof v!=='string'||v.length>n)throw Error('欄位格式或長度不符：'+k);o[k]=v.trim();}if(input.discussionSuggested!==undefined){if(typeof input.discussionSuggested!=='boolean')throw Error('教學建議註記格式錯誤');o.discussionSuggested=input.discussionSuggested;}return o;}
export function ready(data){const o=normalize(data);return Object.keys(FIELDS).every(k=>o[k].length>0);}
export function nextRevision(current,expected){const rev=current?.revision||0;if(rev!==expected)throw Error('VERSION_CONFLICT');return rev+1;}
export function snapshot(meeting,data){return {date:meeting.date,time:meeting.time,type:meeting.type,doctorId:meeting.doctorId,doctorName:meeting.doctorName,content:normalize(data)};}
export function overdue(date,now){const due=new Date(date+'T00:00:00+08:00');due.setUTCDate(due.getUTCDate()+8);return now>=due;}
export function matches(record,q){return Object.values({...record,...record.content,content:''}).filter(v=>typeof v==='string').join(' ').toLocaleLowerCase().includes(q.trim().toLocaleLowerCase());}
