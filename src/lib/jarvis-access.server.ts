import type {SupabaseClient} from '@supabase/supabase-js';
import type {Database} from '@/integrations/supabase/types';
import {canEnter,canOperate,canManage} from './access';
export async function approvedMember(db:SupabaseClient<Database>,id:string){
 const {data,error}=await db.from('account_access').select('organization_id,access_status').eq('user_id',id).single();
 if(error||!data||!canEnter(data.access_status))throw new Error('Your account must be approved before using JARVIS.');return data;
}
export async function memberWithRoles(db:SupabaseClient<Database>,id:string){
 const member=await approvedMember(db,id);const {data,error}=await db.from('user_roles').select('role').eq('user_id',id);
 if(error)throw new Error('Could not verify access.');
 return {...member,userId:id,roles:(data??[]).map(r=>String(r.role))};
}
export async function approvedOperator(db:SupabaseClient<Database>,id:string){const member=await memberWithRoles(db,id);if(!canOperate(member.access_status,member.roles))throw new Error('Operator access is required.');return member;}
export async function approvedManager(db:SupabaseClient<Database>,id:string){const member=await memberWithRoles(db,id);if(!canManage(member.access_status,member.roles))throw new Error('Owner or administrator access is required.');return member;}
