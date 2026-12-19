import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { canEnter,canOperate,canManage,canConfigure } from './access';
import { defaultSafetySettings,isToolSlug } from './jarvis/safety/settings';
import { setResponseHeader } from '@tanstack/react-start/server';

const text=(meta:Record<string,unknown>|undefined,key:string)=>{const v=meta?.[key];return typeof v==='string'?v:'';};

export const getConsole = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 setResponseHeader('Cache-Control','no-store');
 const {data:profile,error}=await context.supabase.from('account_access').select('user_id,organization_id,email,access_status').eq('user_id',context.userId).single();
 if(error||!profile)throw new Error('Your account is still being set up. Please sign out and try again.');
 const {data:roleRows,error:rolesError}=await context.supabase.from('user_roles').select('role').eq('user_id',context.userId);if(rolesError)throw new Error('Could not verify access.');
 const roles=(roleRows??[]).map(r=>r.role);
 if(!canEnter(profile.access_status))return {profile,roles,organization:'WiseWorks',agents:[],objectives:[],approvals:[],activity:[],members:[],canOperate:false,canManage:false,canConfigure:false,settings:defaultSafetySettings(),tools:[]};
 const {Records,toJson}=await import('./jarvis-records.server');const {makeEngine,objectiveParser}=await import('./jarvis-engine.server');
 const records=new Records(context.supabase,profile.organization_id);const engine=makeEngine(records);
 const {loadSafetySettings}=await import('./jarvis-settings.server');const settings=await loadSafetySettings(context.supabase,profile.organization_id);
 const modeOf=(slug:string)=>isToolSlug(slug)?settings.toolModes[slug]:'disabled';
 const [objectives,approvals,activity,org,members]=await Promise.all([records.list('objective',objectiveParser),records.approvals(),records.recentAudit(),context.supabase.from('organizations').select('name').eq('id',profile.organization_id).single(),canManage(profile.access_status,roles)?context.supabase.from('account_access').select('user_id,email,access_status,created_at').eq('organization_id',profile.organization_id).order('created_at',{ascending:false}).limit(100):Promise.resolve({data:[]})]);
 return {profile,roles,organization:org.data?.name??'WiseWorks',agents:[...engine.agents.values()].map(a=>({id:a.id,slug:a.slug,name:a.name,purpose:a.purpose,tools:engine.registry.listForAgent(a.slug).map(t=>({slug:t.slug,name:t.name,risk:t.risk,mode:modeOf(t.slug)}))})),objectives:objectives.map(o=>({id:o.id,title:o.title,status:o.status,createdAt:o.createdAt,operatingMode:o.operatingMode??'demo',planner:o.planner??'scripted',planSummary:o.planSummary??'',plannerNote:o.plannerNote??''})),approvals:approvals.map(a=>({id:a.id,action:a.action,status:a.status,risk:a.risk,toolSlug:a.toolSlug??'',toolMode:a.toolSlug?modeOf(a.toolSlug):'disabled',expectedEffect:a.expectedEffect??'',proposedInput:toJson(a.proposedInput)})),activity:activity.map(a=>({id:a.id,action:a.action,actorType:a.actorType,createdAt:a.createdAt,toolSlug:a.toolSlug??'',status:a.status,executionMode:text(a.metadata,'executionMode'),reason:text(a.metadata,'reason')||text(a.metadata,'denialReason'),output:toJson(a.output)})),members:members.data??[],canOperate:canOperate(profile.access_status,roles),canManage:canManage(profile.access_status,roles),canConfigure:canConfigure(profile.access_status,roles),settings,tools:engine.registry.listAll().map(t=>({slug:t.slug,name:t.name,risk:t.risk}))};
});
export const submitObjective=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({command:z.string().trim().min(4).max(2000)})).handler(async({context,data})=>{
 const {approvedOperator}=await import('./jarvis-access.server');const member=await approvedOperator(context.supabase,context.userId);
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {Records}=await import('./jarvis-records.server');const {makeEngine}=await import('./jarvis-engine.server');const {requestModelPlan}=await import('./jarvis-planner.server');
 const result=await makeEngine(new Records(supabaseAdmin,member.organization_id),{userId:context.userId,accessStatus:member.access_status,roles:member.roles},requestModelPlan).submit(data.command,context.userId); return {objectiveId:result.objectiveId};
});
export const resolveApproval=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid(),decision:z.enum(['approved','rejected'])})).handler(async({context,data})=>{
 const {approvedOperator}=await import('./jarvis-access.server');const member=await approvedOperator(context.supabase,context.userId);
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {Records}=await import('./jarvis-records.server');const {makeEngine}=await import('./jarvis-engine.server');
 return makeEngine(new Records(supabaseAdmin,member.organization_id),{userId:context.userId,accessStatus:member.access_status,roles:member.roles}).resolve(data.id,data.decision,context.userId);
});
export const decideMember=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid(),decision:z.enum(['approved','rejected'])})).handler(async({context,data})=>{
 const {approvedManager}=await import('./jarvis-access.server');const member=await approvedManager(context.supabase,context.userId);
 if(data.id===context.userId)throw new Error('You cannot change your own access.');
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data:target,error}=await supabaseAdmin.from('account_access').select('user_id,access_status').eq('user_id',data.id).eq('organization_id',member.organization_id).single();
 if(error||!target||target.access_status!=='pending')throw new Error('This access request is no longer pending.');
 const {error:updateError}=await supabaseAdmin.from('account_access').update({access_status:data.decision,decided_by:context.userId,decided_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('user_id',data.id).eq('organization_id',member.organization_id).eq('access_status','pending');
 if(updateError)throw new Error('Could not update access.');
 if(data.decision==='approved'){const {error:roleError}=await supabaseAdmin.from('user_roles').upsert({user_id:data.id,role:'operator'},{onConflict:'user_id,role'});if(roleError)throw new Error('Access approved, but role assignment failed.');}
 const {Records,PersistentAudit}=await import('./jarvis-records.server');await new PersistentAudit(new Records(supabaseAdmin,member.organization_id)).append({organizationId:member.organization_id,actor:context.userId,actorType:'human',action:`member_${data.decision}`,status:'completed',metadata:{memberId:data.id}});
 return {success:true};
});
export const inspectRepository=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const {approvedMember}=await import('./jarvis-access.server');await approvedMember(context.supabase,context.userId);
 const {readRepository}=await import('./github.server');return readRepository();
});
