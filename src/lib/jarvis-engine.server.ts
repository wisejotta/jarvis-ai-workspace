import { buildAgentDefinitions } from './jarvis/agents/demo-agents';
import { MockAgentRuntime } from './jarvis/agents/runtime';
import { buildDeterministicSpecialistPlan, validateSpecialistPlan } from './jarvis/agents/planning';
import { ApprovalEngine } from './jarvis/approvals/engine';
import { AuditLogger } from './jarvis/audit/logger';
import { InMemoryToolRegistry } from './jarvis/tools/registry';
import { DEMO_TOOLS } from './jarvis/tools/demo-tools';
import { Records, PersistentApprovals, PersistentAudit } from './jarvis-records.server';
import type { Objective, Task, AgentDefinition } from './jarvis/types';
import { z } from 'zod';
import { ExecutionPolicy, NO_USAGE, type ExecutionUsage, type LiveExecutor } from './jarvis/safety/execution-policy';
import { guardTool } from './jarvis/safety/guarded-tools';
import type { SafetyActor } from './jarvis/safety/settings';
import { loadSafetySettings } from './jarvis-settings.server';
import { choosePlanner, maxPlanTasks, ModelPlanError, planFromModelOutput, type ModelPlanner } from './jarvis/agents/model-plan';
import type { Plan } from './jarvis/types';
// Phase 0: no live integrations exist. A tool set to live is blocked by the
// safety gate ("live_adapter_unavailable") rather than simulated.
const LIVE_EXECUTORS: ReadonlyMap<string, LiveExecutor> = new Map();
function countToolCalls(output: unknown): number {
 if(typeof output!=='object'||output===null||!('toolCalls' in output)||!Array.isArray(output.toolCalls))return 0;
 return output.toolCalls.length;
}
const objectiveParser=z.custom<Objective>(v=>typeof v==='object'&&v!==null&&'id' in v&&'title' in v&&'status' in v&&'organizationId' in v);
export function makeEngine(records:Records,actor?:SafetyActor,modelPlanner?:ModelPlanner){
 const agents=buildAgentDefinitions(records.org);const registry=new InMemoryToolRegistry();
 const approvalEngine=new ApprovalEngine(new PersistentApprovals(records));const audit=new AuditLogger(new PersistentAudit(records),records.org);
 // Read from the database on every call: safety settings are never cached.
 const loadSettings=()=>loadSafetySettings(records.db,records.org);
 const loadUsage=async(objectiveId:string|undefined):Promise<ExecutionUsage>=>{
  if(!objectiveId)return NO_USAGE;const tasks=await records.tasks(objectiveId);
  const objective=await records.get('objective',objectiveId,objectiveParser);
  return {steps:tasks.filter(t=>t.status==='completed'||t.status==='failed').length,toolCalls:tasks.reduce((sum,t)=>sum+countToolCalls(t.output),0),tokens:objective?.planningTokens??0,costUsd:0};
 };
 const policy=new ExecutionPolicy({loadSettings,loadUsage,audit});
 DEMO_TOOLS.forEach(tool=>registry.register(guardTool(tool,{policy,loadSettings,liveExecutors:LIVE_EXECUTORS,actor})));
 function runtime(agent:AgentDefinition,command:string){
  const tools=agent.slug==='research'?[{slug:'searchWeb',input:{query:command}}]:agent.slug==='business'?[{slug:'createLead',input:{companyName:'Demo prospect'}}]:agent.slug==='communications'?[{slug:'sendEmail',input:{to:'demo@example.com',subject:command}}]:agent.slug==='engineering'?[{slug:/\bdeploy\b/i.test(command)?'deployProduction':'createGitHubIssue',input:{title:command,repo:'demo/jarvis'}}]:[{slug:'createTask',input:{title:command}}];
  return new MockAgentRuntime({agent,registry,approvalEngine,audit,orgAutonomy:'supervised',getOrgAutonomy:async()=>(await loadSettings()).autonomyLevel,toolPlan:tools});
 }
 async function executeTask(task:Task){
  const agent=[...agents.values()].find(a=>a.id===task.agentId);if(!agent)throw new Error('Specialist not found.');
  const running={...task,status:'running' as const,startedAt:new Date().toISOString()};await records.saveTask(running);
  const run=runtime(agent,task.description??task.title); const result=await run.execute(running);
  const verification=result.status==='completed'?await run.verify({...result,expectedOutcome:task.expectedOutcome,requiresToolExecution:true}):undefined;
  const status=result.status==='completed'&&verification&&!verification.passed?'failed':result.status;
  return records.saveTask({...running,status,progress:status==='completed'?100:0,output:{...result,verification},updatedAt:new Date().toISOString(),...(status==='completed'||status==='failed'?{completedAt:new Date().toISOString()}: {})});
 }
 async function advance(objectiveId:string){
  let tasks=await records.tasks(objectiveId);
  for(let pass=0;pass<tasks.length;pass++){
   let changed=false;
   for(const task of tasks){
    if(task.status!=='pending'&&task.status!=='waiting')continue;
    const dependencies=task.dependsOn.map(id=>tasks.find(t=>t.id===id));
    if(dependencies.some(t=>!t||t.status==='failed'||t.status==='cancelled')){await records.saveTask({...task,status:'cancelled',updatedAt:new Date().toISOString()});changed=true;continue;}
    if(dependencies.some(t=>t?.status!=='completed'))continue;
    await executeTask(task);changed=true;
   }
   if(!changed)break;tasks=await records.tasks(objectiveId);
  }
  const objective=await records.get('objective',objectiveId,objectiveParser);
  if(objective){const status=tasks.some(t=>t.status==='approval_required')?'approval_required':tasks.some(t=>t.status==='failed'||t.status==='cancelled')?'failed':tasks.every(t=>t.status==='completed')?'completed':'waiting';await records.put('objective',objective.id,{...objective,status,updatedAt:new Date().toISOString()},status);}
  return tasks;
 }
 async function submit(command:string,userId:string){
  const settings=await loadSettings();const now=new Date().toISOString();const objective:Objective={id:crypto.randomUUID(),organizationId:records.org,title:command.slice(0,110),rawCommand:command,status:'pending',createdBy:userId,actualCostUsd:0,operatingMode:settings.operatingMode,createdAt:now,updatedAt:now};
  const input={objective,context:{},availableAgents:[...agents.values()]};
  // The model plans only in LIVE mode. Its answer is validated before use; a
  // rejected or unavailable model plan is audited and the scripted planner
  // stands in, labelled as such on the objective.
  let plan:Plan|undefined;
  if(modelPlanner&&choosePlanner(settings)==='model'){
   try{const answer=await modelPlanner(input,maxPlanTasks(settings));objective.planningTokens=answer.tokens;plan=planFromModelOutput(answer.text,input,crypto.randomUUID(),maxPlanTasks(settings));objective.planner='model';objective.planSummary=plan.summary;}
   catch(error){if(!(error instanceof ModelPlanError))console.error('JARVIS model planning failed',error);objective.plannerNote=error instanceof ModelPlanError?error.message:'The AI planner failed.';}
  }
  if(!plan){plan=validateSpecialistPlan(buildDeterministicSpecialistPlan(input),input);objective.planner='scripted';}
  await records.put('objective',objective.id,objective,'pending');await audit.logHuman('objective_created',userId,{metadata:{objectiveId:objective.id,title:objective.title,operatingMode:settings.operatingMode,planner:objective.planner,planningTokens:objective.planningTokens??0}});
  if(objective.plannerNote)await audit.logSystem('model_plan_rejected',{status:'blocked',metadata:{objectiveId:objective.id,reason:objective.plannerNote}});
  const ids=plan.tasks.map(()=>crypto.randomUUID());
  for(const [index,draft] of plan.tasks.entries()){
   const id=ids[index];const agent=agents.get(draft.agentSlug);if(!id||!agent)throw new Error('Invalid specialist plan.');
   const task:Task={id,organizationId:records.org,objectiveId:objective.id,agentId:agent.id,title:draft.title,description:draft.description??command,expectedOutcome:draft.expectedOutcome,requiresToolExecution:true,status:'pending',priority:draft.priority??0,progress:0,costUsd:0,dependsOn:(draft.dependsOnDraftIndexes??[]).map(i=>{const dependency=ids[i];if(!dependency)throw new Error('Missing dependency.');return dependency;}),createdAt:now,updatedAt:now};
   await records.saveTask(task);
  }
  return {objectiveId:objective.id,tasks:await advance(objective.id)};
 }
 async function resolve(id:string,decision:'approved'|'rejected',userId:string){
  const approval=await approvalEngine.resolve(records.org,id,decision,userId);await audit.logHuman(decision==='approved'?'approval_granted':'approval_rejected',userId,{approvalId:id});
  if(approval.taskId){
   const task=await records.task(approval.taskId);if(!task)throw new Error('Approval task not found.');
   if(decision==='rejected')await records.saveTask({...task,status:'cancelled',updatedAt:new Date().toISOString()});
   else {
    const claim=await approvalEngine.claimExecution(records.org,id);const checkpoint=claim?.executionCheckpoint;if(!checkpoint)throw new Error('Approval already executed.');
    const agent=[...agents.values()].find(a=>a.id===checkpoint.agentId);if(!agent)throw new Error('Agent missing.');
    const run=runtime(agent,task.description??task.title);
    try{const result=await run.resumeApproved(checkpoint);const verification=result.status==='completed'?await run.verify({...result,expectedOutcome:task.expectedOutcome,requiresToolExecution:true}):undefined;
     const status=result.status==='completed'&&verification&&!verification.passed?'failed':result.status;
     await approvalEngine.finishExecution(records.org,id,status==='failed'?'failed':'completed',result.output);
     await records.saveTask({...task,status,progress:status==='completed'?100:0,output:{...result,verification},updatedAt:new Date().toISOString()});
    }catch(error){await approvalEngine.finishExecution(records.org,id,'failed');await records.saveTask({...task,status:'failed',updatedAt:new Date().toISOString()});throw error;}
   }
   if(task.objectiveId)await advance(task.objectiveId);
  }
  return {success:true};
 }
 return {agents,registry,audit,submit,resolve};
}
export { objectiveParser };
