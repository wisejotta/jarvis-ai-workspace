import type { AgentDefinition, AgentRuntime, AutonomyLevel } from '../types';
import type { InMemoryToolRegistry } from '../tools/registry';
import type { ApprovalEngine } from '../approvals/engine';
import type { AuditLogger } from '../audit/logger';
import { MockAgentRuntime } from './runtime';
export function buildAgentRuntime(params: {
 agent: AgentDefinition; registry: InMemoryToolRegistry; approvalEngine: ApprovalEngine;
 audit: AuditLogger; orgAutonomy: AutonomyLevel; getOrgAutonomy?: (() => Promise<AutonomyLevel>) | undefined;
 mockToolPlan?: { slug: string; input: unknown }[];
}): AgentRuntime {
 return new MockAgentRuntime({ agent: params.agent, registry: params.registry, approvalEngine: params.approvalEngine,
 audit: params.audit, orgAutonomy: params.orgAutonomy, ...(params.getOrgAutonomy ? {getOrgAutonomy:params.getOrgAutonomy}: {}), toolPlan: params.mockToolPlan ?? [] });
}
