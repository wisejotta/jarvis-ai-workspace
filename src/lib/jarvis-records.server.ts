import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import type { Approval, ApprovalStatus, ApprovalExecutionStatus, AuditLogEntry, Task } from './jarvis/types';
import type { ApprovalStore } from './jarvis/approvals/engine';
import type { AuditSink, AuditQueryOptions } from './jarvis/audit/logger';

export function toJson(value: unknown): Json {
 if(value===undefined||value===null)return null;
 if(typeof value==='string'||typeof value==='boolean')return value;
 if(typeof value==='number')return Number.isFinite(value)?value:null;
 if(Array.isArray(value))return value.map(toJson);
 if(typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).map(([k,v])=>[k,toJson(v)]));
 return null;
}
function record(value: unknown): value is Record<string, unknown> {return typeof value==='object'&&value!==null&&!Array.isArray(value);}
const approvalParser=z.custom<Approval>(v=>record(v)&&typeof v['id']==='string'&&typeof v['organizationId']==='string'&&typeof v['agentId']==='string'&&typeof v['action']==='string'&&['pending','approved','rejected','expired','cancelled'].includes(String(v['status'])));
const taskParser=z.custom<Task>(v=>record(v)&&typeof v['id']==='string'&&typeof v['organizationId']==='string'&&typeof v['title']==='string'&&typeof v['status']==='string'&&Array.isArray(v['dependsOn']));
const auditParser=z.custom<AuditLogEntry>(v=>record(v)&&typeof v['id']==='string'&&typeof v['organizationId']==='string'&&typeof v['action']==='string'&&typeof v['createdAt']==='string');
type Kind=Database['public']['Tables']['jarvis_records']['Row']['kind'];
export class Records {
 constructor(readonly db:SupabaseClient<Database>,readonly org:string){}
 async put(kind:Kind,id:string,value:unknown,status='',objectiveId?:string,subStatus='') {
  const {error}=await this.db.from('jarvis_records').upsert({organization_id:this.org,kind,id,data:toJson(value)??{},status,objective_id:objectiveId??null,sub_status:subStatus,updated_at:new Date().toISOString()});
  if(error)throw new Error('Could not save JARVIS records.');
 }
 async get<T>(kind:Kind,id:string,parser:z.ZodType<T>):Promise<T|undefined>{
  const {data,error}=await this.db.from('jarvis_records').select('data').eq('organization_id',this.org).eq('kind',kind).eq('id',id).maybeSingle();
  if(error)throw new Error('Could not read JARVIS records.');
  return data?parser.parse(data.data):undefined;
 }
 async list<T>(kind:Kind,parser:z.ZodType<T>,status?:string,objectiveId?:string,limit=50):Promise<T[]>{
  let q=this.db.from('jarvis_records').select('data').eq('organization_id',this.org).eq('kind',kind).order('created_at',{ascending:false}).order('id').limit(limit);
  if(status)q=q.eq('status',status); if(objectiveId)q=q.eq('objective_id',objectiveId);
  const {data,error}=await q; if(error)throw new Error('Could not read JARVIS records.');
  return (data??[]).map(row=>parser.parse(row.data));
 }
 async tasks(objectiveId:string){return this.list('task',taskParser,undefined,objectiveId,100);}
 async task(id:string){return this.get('task',id,taskParser);}
 async saveTask(task:Task){await this.put('task',task.id,task,task.status,task.objectiveId);return task;}
 async approvals(){return this.list('approval',approvalParser,'pending');}
 async recentAudit(){return this.list('audit',auditParser);}
 async transition(approval:Approval,expectedStatus:string,expectedSub:string,nextStatus:string,nextSub:string):Promise<boolean>{
  const {data,error}=await this.db.from('jarvis_records').update({data:toJson(approval)??{},status:nextStatus,sub_status:nextSub,updated_at:new Date().toISOString()}).eq('organization_id',this.org).eq('kind','approval').eq('id',approval.id).eq('status',expectedStatus).eq('sub_status',expectedSub).select('id');
  if(error)throw new Error('Could not update approval.');return Boolean(data?.length);
 }
}
export class PersistentApprovals implements ApprovalStore {
 constructor(private records:Records){}
 async insert(input:Omit<Approval,'id'|'createdAt'>){
  const id=crypto.randomUUID();const approval:Approval={...input,id,createdAt:new Date().toISOString(),...(input.executionCheckpoint?{executionCheckpoint:{...input.executionCheckpoint,approvalId:id,executionStatus:'awaiting_approval'}}:{})};
  await this.records.put('approval',id,approval,approval.status,approval.executionCheckpoint?.objectiveId,'awaiting_approval'); return approval;
 }
 async get(org:string,id:string){if(org!==this.records.org)return undefined;return this.records.get('approval',id,approvalParser);}
 async listPending(org:string){return org===this.records.org?this.records.approvals():[];}
 async updateStatus(org:string,id:string,status:ApprovalStatus,resolvedBy?:string){
  const old=await this.get(org,id);if(!old)throw new Error('Approval not found.');
  const now=new Date().toISOString(); const sub=status==='approved'?'approved':status;
  const approval:Approval={...old,status,resolvedAt:now,...(resolvedBy?{resolvedBy}:{}),...(status==='approved'?{approvedBy:resolvedBy,approvedAt:now}:{}),...(old.executionCheckpoint?{executionCheckpoint:{...old.executionCheckpoint,executionStatus:status==='approved'?'approved':status==='rejected'?'rejected':'expired'}}:{})};
  if(!await this.records.transition(approval,'pending','awaiting_approval',status,sub))throw new Error('Approval was already resolved.');return approval;
 }
 async claimExecution(org:string,id:string){
  const old=await this.get(org,id);if(!old||old.status!=='approved'||old.executionCheckpoint?.executionStatus!=='approved')return undefined;
  const next:Approval={...old,executionCheckpoint:{...old.executionCheckpoint,executionStatus:'executing'}};
  return await this.records.transition(next,'approved','approved','approved','executing')?next:undefined;
 }
 async finishExecution(org:string,id:string,status:Extract<ApprovalExecutionStatus,'completed'|'failed'>,result?:unknown){
  const old=await this.get(org,id);if(!old?.executionCheckpoint)throw new Error('Execution checkpoint not found.');
  const next:Approval={...old,executionCheckpoint:{...old.executionCheckpoint,executionStatus:status,runtimeState:{...old.executionCheckpoint.runtimeState,result}}};
  if(!await this.records.transition(next,'approved','executing','approved',status))throw new Error('Execution checkpoint is not running.');return next;
 }
}
export class PersistentAudit implements AuditSink {
 constructor(private records:Records){}
 async append(input:Omit<AuditLogEntry,'id'|'createdAt'>){const item:AuditLogEntry={...input,id:crypto.randomUUID(),createdAt:new Date().toISOString()};await this.records.put('audit',item.id,item,item.status);return item;}
 async list(org:string,opts:AuditQueryOptions={}){if(org!==this.records.org)return [];return this.records.list('audit',auditParser,undefined,undefined,Math.min(opts.limit??50,100));}
}
