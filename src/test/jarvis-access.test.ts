import {describe,it,expect} from 'vitest';
import {canEnter,canOperate,canManage} from '@/lib/access';
import {ApprovalEngine,InMemoryApprovalStore} from '@/lib/jarvis/approvals/engine';
import {buildAgentDefinitions} from '@/lib/jarvis/agents/demo-agents';
import {buildDeterministicSpecialistPlan,validateSpecialistPlan} from '@/lib/jarvis/agents/planning';
describe('Approval-only JARVIS access',()=>{
 it('pending accounts cannot enter, even with a role',()=>{expect(canEnter('pending')).toBe(false);expect(canOperate('pending',['owner'])).toBe(false);expect(canManage('pending',['owner'])).toBe(false);});
 it('approved operators can execute but cannot manage access',()=>{expect(canEnter('approved')).toBe(true);expect(canOperate('approved',['operator'])).toBe(true);expect(canManage('approved',['operator'])).toBe(false);});
 it('approved owners can manage access',()=>expect(canManage('approved',['owner'])).toBe(true));
 it('rejected accounts cannot enter',()=>expect(canEnter('rejected')).toBe(false));
});
describe('JARVIS demo engine',()=>{
 it('requires human approval for critical actions, even autonomous',()=>{const engine=new ApprovalEngine(new InMemoryApprovalStore());expect(engine.requiresApproval({risk:'critical',agentPolicy:{alwaysRequireApprovalFor:[],autoApproveUpTo:'critical'},orgAutonomy:'autonomous'})).toBe(true);});
 it('delegates research and communications with ordered dependencies',()=>{
  const objective={id:'objective-1',organizationId:'org-1',title:'Research a company and send an email',rawCommand:'Research a company and send an email',status:'pending' as const,actualCostUsd:0,createdAt:'2026-12-18',updatedAt:'2026-12-18'};
  const input={objective,context:{},availableAgents:[...buildAgentDefinitions('org-1').values()]};const plan=validateSpecialistPlan(buildDeterministicSpecialistPlan(input),input);
  expect(plan.agentSlugs).toEqual(['research','communications']);expect(plan.tasks[1]?.dependsOnDraftIndexes).toEqual([0]);
 });
});
