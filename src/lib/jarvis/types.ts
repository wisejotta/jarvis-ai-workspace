import type { ExecutionBudget } from './types-extended';
export type { ModelProvider, GenerateInput, GenerateOutput, ConversationBlock, ConversationMessage, ToolSpecForModel, ModelStopReason, ToolCallBlock, ModelTurnOutput, ToolCallingGenerateInput, ToolCallingModelProvider, SearchProvider, CRMProvider, EmailProvider, MessagingProvider, CalendarProvider, GitHubProvider, DeploymentProvider, CryptoProvider, LeadStatus, Company, Contact, Lead, CostRecord, BudgetPolicy, CapabilityDomain, DecisionAuthorityLevel, QualityBar, EscalationTrigger, AgentCapabilityProfile, CollaborationMessageType, CollaborationStatus, CollaborationMessage, CollaborationBus, ControllerDirectiveAction, ControllerDirective, ControllerReviewInput, AIController, EscalationSeverity, EscalationStatus, Escalation, SuperAdminActionType, SuperAdminAction, SuperAdminGateway, TaskComplexity, ReasoningLevel, TaskClassification, ExecutionBudget, BudgetUsage, BudgetCheckResult, ErrorCategory, ClassifiedError, LoopCheckResult } from './types-extended';
// ============================================================================
// JARVIS — Core Contract Types
// ============================================================================
// These types are the boundary contracts between the Commander, agents,
// the tool registry, and the UI. They are provider- and framework-agnostic:
// no AI SDK types, no Supabase client types leak in here. Keep it that way.
// ============================================================================

// ----------------------------------------------------------------------------
// Shared primitives
// ----------------------------------------------------------------------------

export type UUID = string;
export type ISODateTime = string;

export type RiskLevel = 'read' | 'low' | 'medium' | 'high' | 'critical';

export type TaskStatus =
  | 'pending'
  | 'queued'
  | 'running'
  | 'waiting'
  | 'approval_required'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type ApprovalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'expired'
  | 'cancelled';

export type AgentStatus = 'online' | 'offline' | 'degraded' | 'disabled';

export type AutonomyLevel = 'manual' | 'assisted' | 'supervised' | 'autonomous';

export type OrgRole =
  | 'owner'
  | 'administrator'
  | 'operator'
  | 'manager'
  | 'analyst'
  | 'viewer';

export interface ApprovalPolicy {
  /** Risk levels that always require human approval, regardless of autonomy level. */
  alwaysRequireApprovalFor: RiskLevel[];
  /** Risk levels that may auto-execute when autonomy level permits it. */
  autoApproveUpTo: RiskLevel;
  /** Minutes before a pending approval auto-expires. Omit for no expiry. */
  expiresAfterMinutes?: (number) | undefined;
}

export interface ModelPolicy {
  /** Preferred model id for this agent's default reasoning. */
  primaryModel: string;
  /** Fallback model if primary is unavailable or rate-limited. */
  fallbackModel?: (string) | undefined;
  /** Override model selection for specific task types (e.g. 'coding' -> model id). */
  taskOverrides?: (Record<string, string>) | undefined;
  maxTokensPerRequest?: (number) | undefined;
  temperature?: (number) | undefined;
}

// ----------------------------------------------------------------------------
// Agent contract
// ----------------------------------------------------------------------------

export interface AgentDefinition {
  id: UUID;
  organizationId: UUID;
  slug: string; // 'commander' | 'research' | 'business' | 'communications' | 'engineering' | 'creative' | ...
  name: string;
  purpose: string;
  status: AgentStatus;
  capabilities: string[];
  // NOTE: there is deliberately no `allowedTools` field here (removed —
  // was always set to [] and never read). The actual tool-access decision
  // is, and should stay, ToolDefinition.allowedAgents (see
  // assertAgentCanCallTool / InMemoryToolRegistry.listForAgent in
  // lib/tools/registry.ts) — tool-side, not agent-side, same direction as
  // the deleted `permissions` field. lib/agents/capability-profiles.ts's
  // own header comment calls this out directly: an agent role is meant to
  // stop being "an AgentDefinition with a different allowedTools list."
  modelPolicy: ModelPolicy;
  approvalPolicy: ApprovalPolicy;
  systemPrompt?: (string) | undefined;
  version: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/** What the Commander sends when invoking an agent. */
export interface AgentInput {
  taskId: UUID;
  objectiveId: UUID;
  instruction: string;
  context: AgentContext;
  attachments?: (AgentAttachment[]) | undefined;
}

export interface AgentAttachment {
  type: 'document' | 'image' | 'data';
  url?: (string) | undefined;
  storagePath?: (string) | undefined;
  mimeType?: (string) | undefined;
}

/** Retrieved, scoped memory/knowledge handed to an agent for one run.
 * Never the full memory store — see retrieval note in the product spec. */
export interface AgentContext {
  userMemory?: (string[]) | undefined;
  projectMemory?: (string[]) | undefined;
  businessMemory?: (string[]) | undefined;
  executionMemory?: (string[]) | undefined;
  knowledgeRefs?: (UUID[]) | undefined; // knowledge_documents / knowledge_chunks ids
  /** Pre-flight capability coverage, computed by the Commander (see
   * lib/capabilities) from Objective.requiredCapabilities BEFORE planning
   * — informational for the planner, never a hard gate by itself (the
   * Commander only hard-blocks the rare case where every required
   * capability gaps; see lib/orchestration/commander.ts). Typed loosely
   * here rather than importing CapabilityPlan directly, to avoid a
   * circular import between this file and lib/capabilities/types.ts
   * (which itself imports RiskLevel/ToolExecutionSemantics from here) —
   * the shape is kept in sync by hand; see lib/capabilities/types.ts for
   * the authoritative version. */
  capabilityPlan?: {
    required: { capabilityId: string; reason?: string }[];
    assignments: { capabilityId: string; providerType: string; providerRef: string; context?: Record<string, unknown> }[];
    gaps: { capabilityId: string; reason: string; detail: string }[];
  };
}

export interface AgentResult {
  taskId: UUID;
  status: TaskStatus;
  output?: unknown;
  toolCalls: ToolCallRecord[];
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  error?: (string) | undefined;
}

/** Runtime interface every agent implementation must satisfy, regardless of
 * which model provider or framework backs it. */
export interface AgentRuntime {
  run(input: AgentInput): Promise<AgentResult>;
  plan(input: PlanningInput): Promise<Plan>;
  /** Resume exactly one persisted, previously approved tool checkpoint. */
  resumeApproved?(checkpoint: ExecutionCheckpoint): Promise<AgentResult>;
  /** budget is optional so existing callers/implementations keep working —
   * when the Commander has classified the objective (see lib/economy), it
   * passes the resulting ExecutionBudget through here; a runtime that
   * ignores it just falls back to its own default. */
  execute(task: Task, budget?: ExecutionBudget): Promise<TaskResult>;
  verify(result: TaskResult): Promise<VerificationResult>;
}

// ----------------------------------------------------------------------------
// Tools
// ----------------------------------------------------------------------------

export type ToolExecutor = (
  input: unknown,
  ctx: ToolExecutionContext
) => Promise<ToolExecutionResult>;

export interface ToolExecutionContext {
  organizationId: UUID;
  agentId: UUID;
  taskId?: (UUID) | undefined;
  objectiveId?: (UUID) | undefined;
  isDemoMode: boolean;
}

export interface ToolExecutionResult {
  success: boolean;
  output?: unknown;
  error?: (string) | undefined;
  isSimulated: boolean;
  /** What actually happened: the simulation ran, a live adapter ran, or the
   * call was blocked by the safety gate. */
  executionMode?: ('simulated' | 'live' | 'blocked') | undefined;
  denialReason?: (string) | undefined;
}

/** What kind of effect a tool call has — orthogonal to risk, and the thing
 * that actually decides whether a repeat call is safe to serve from cache.
 * A tool can be low-risk and still not idempotent (creating a lead), or
 * high-risk and read-only (reading a secret). Never infer this from the
 * tool's name or its risk level — set it explicitly per tool. */
export type ToolExecutionSemantics = 'read_only' | 'idempotent' | 'side_effect' | 'destructive';

export interface ToolDefinition {
  id: UUID;
  slug: string; // 'searchWeb' | 'sendEmail' | 'createLead' | ...
  name: string;
  description: string;
  category: string; // 'search' | 'crm' | 'communications' | 'engineering' | 'finance' | 'crypto' | ...
  risk: RiskLevel;
  allowedAgents: string[]; // AgentDefinition.slug[]
  // NOTE: there is deliberately no `requiresApproval` field here. Whether a
  // call needs approval is never a property of the tool alone — it depends
  // on the calling agent's ApprovalPolicy and the org's AutonomyLevel too,
  // so it can only be computed at call time via
  // ApprovalEngine.requiresApproval({ risk, agentPolicy, orgAutonomy }).
  // A static per-tool flag here previously existed, was set on every tool,
  // and was never read by the actual gating logic (llm-runtime.ts /
  // runtime.ts / fast-path.ts all call approvalEngine.requiresApproval
  // directly) — a second source of truth that could silently disagree with
  // the real decision. Don't reintroduce it; call the engine instead.
  inputSchema?: (Record<string, unknown>) | undefined; // JSON Schema
  execute: ToolExecutor;
  /** Defaults to 'side_effect' (the conservative assumption) when omitted —
   * an unmarked tool is treated as NOT safe to repeat blindly. */
  executionSemantics?: (ToolExecutionSemantics) | undefined;
  /** Whether an identical repeat call may be served from the loop
   * detector's cache instead of re-executing. IMPORTANT: idempotency does
   * NOT imply cacheability (an idempotent write still has a real effect
   * worth re-confirming) — this is a separate, explicit flag, not derived
   * from executionSemantics. The runtime additionally hard-clamps this to
   * false whenever executionSemantics is 'side_effect' or 'destructive',
   * regardless of what this field says, so a misconfigured tool can never
   * be treated as cacheable by mistake (see lib/agents/llm-runtime.ts). */
  cacheable?: (boolean) | undefined;
}

/** Persisted record of one tool invocation — the row that lands in tool_calls. */
export interface ToolCallRecord {
  id: UUID;
  organizationId: UUID;
  agentId: UUID;
  agentRunId?: (UUID) | undefined;
  taskId?: (UUID) | undefined;
  toolSlug: string;
  risk: RiskLevel;
  approvalId?: (UUID) | undefined;
  input: unknown;
  output?: unknown;
  status: TaskStatus;
  isSimulated: boolean;
  startedAt: ISODateTime;
  completedAt?: (ISODateTime) | undefined;
  error?: (string) | undefined;
  executionMode?: ('simulated' | 'live' | 'blocked') | undefined;
}

/** Registry contract — new tools register without touching the Commander. */
export interface ToolRegistry {
  register(tool: ToolDefinition): void;
  get(slug: string): ToolDefinition | undefined;
  listForAgent(agentSlug: string): ToolDefinition[];
  listByCategory(category: string): ToolDefinition[];
}

// ----------------------------------------------------------------------------
// Objectives / Plans / Tasks
// ----------------------------------------------------------------------------

export interface Objective {
  id: UUID;
  organizationId: UUID;
  projectId?: (UUID) | undefined;
  title: string;
  rawCommand: string;
  status: TaskStatus;
  createdBy?: (UUID) | undefined;
  estimatedCostUsd?: (number) | undefined;
  actualCostUsd: number;
  /** Organisation operating mode when the objective was submitted. */
  operatingMode?: ('demo' | 'live') | undefined;
  /** Who wrote the plan: the AI model (LIVE mode) or the scripted planner. */
  planner?: ('model' | 'scripted') | undefined;
  planSummary?: (string) | undefined;
  /** Why a model plan was not used, when the scripted planner stood in. */
  plannerNote?: (string) | undefined;
  /** Model tokens spent planning this objective. */
  planningTokens?: (number) | undefined;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  /** Capability ids (see lib/capabilities) this objective is already known
   * to require, if the caller knows that up front — e.g. a UI that lets
   * someone pick from a checklist, or a future classifier. NOT auto-derived
   * from rawCommand by anything today; decomposing free text into required
   * capabilities is real, unimplemented work (most plausibly an LLM step
   * of its own), not a heuristic like classifyTask's regex patterns. When
   * absent, the Commander skips capability pre-flight entirely and behaves
   * exactly as it did before this field existed. */
  requiredCapabilities?: (string[]) | undefined;
}

export interface PlanningInput {
  objective: Objective;
  context: AgentContext;
  availableAgents: AgentDefinition[];
}

export interface Plan {
  id: UUID;
  objectiveId: UUID;
  version: number;
  summary: string;
  agentSlugs: string[];
  tasks: TaskDraft[];
}

/** A task before it's persisted — the Commander's proposed graph node. */
export interface TaskDraft {
  title: string;
  description?: (string) | undefined;
  agentSlug: string;
  priority?: (number) | undefined;
  dependsOnDraftIndexes?: (number[]) | undefined; // indexes into the same TaskDraft[] array
  expectedOutcome: string;
  requiresToolExecution: boolean;
}

export interface Task {
  id: UUID;
  organizationId: UUID;
  objectiveId?: (UUID) | undefined;
  planId?: (UUID) | undefined;
  parentTaskId?: (UUID) | undefined;
  agentId?: (UUID) | undefined;
  /** Planner-authored acceptance outcome retained through persistence. */
  expectedOutcome?: (string) | undefined;
  /** True when completion must be supported by at least one executed tool call. */
  requiresToolExecution?: (boolean) | undefined;
  title: string;
  description?: (string) | undefined;
  status: TaskStatus;
  priority: number;
  progress: number; // 0..100
  costUsd: number;
  dependsOn: UUID[]; // task_dependencies -> depends_on_task_id
  startedAt?: (ISODateTime) | undefined;
  completedAt?: (ISODateTime) | undefined;
  output?: unknown;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface TaskStep {
  id: UUID;
  taskId: UUID;
  sequence: number;
  description: string;
  status: TaskStatus;
  toolCallId?: (UUID) | undefined;
}

export interface TaskResult {
  taskId: UUID;
  status: TaskStatus;
  output?: unknown;
  error?: (string) | undefined;
  toolCalls: ToolCallRecord[];
  expectedOutcome?: (string) | undefined;
  requiresToolExecution?: (boolean) | undefined;
}

export interface VerificationResult {
  taskId: UUID;
  passed: boolean;
  checks: VerificationCheck[];
  recommendation?: (string) | undefined;
}

export interface VerificationCheck {
  name: string;
  passed: boolean;
  detail?: (string) | undefined;
}

// ----------------------------------------------------------------------------
// Approvals
// ----------------------------------------------------------------------------

export type ApprovalExecutionStatus =
  | 'awaiting_approval'
  | 'approved'
  | 'executing'
  | 'completed'
  | 'failed'
  | 'rejected'
  | 'expired';

export interface ExecutionStepCheckpoint {
  toolSlug: string;
  input: unknown;
  providerCallId?: (string) | undefined;
}

/** Persisted continuation state for one approval-gated tool operation. */
export interface ExecutionCheckpoint {
  version: 1;
  objectiveId: UUID;
  taskId: UUID;
  agentId: UUID;
  pendingToolCallId: UUID;
  approvalId?: (UUID) | undefined;
  toolSlug: string;
  originalToolInput: unknown;
  stepIndex: number;
  remainingExecutionSteps: ExecutionStepCheckpoint[];
  taskState: 'approval_required';
  runtime: 'mock' | 'llm';
  executionStatus: ApprovalExecutionStatus;
  runtimeState?: (Record<string, unknown>) | undefined;
}

export interface Approval {
  id: UUID;
  organizationId: UUID;
  action: string;
  agentId: UUID;
  taskId?: (UUID) | undefined;
  toolSlug?: (string) | undefined;
  risk: RiskLevel;
  proposedInput: unknown;
  expectedEffect?: (string) | undefined;
  status: ApprovalStatus;
  createdAt: ISODateTime;
  expiresAt?: (ISODateTime) | undefined;
  approvedBy?: (UUID) | undefined;
  approvedAt?: (ISODateTime) | undefined;
  resolvedBy?: (UUID) | undefined;
  resolvedAt?: (ISODateTime) | undefined;
  executionCheckpoint?: (ExecutionCheckpoint) | undefined;
}

/** Engine that decides whether a proposed action needs a human gate,
 * given the org's autonomy level and the agent's own approval policy. */
export interface ApprovalEngine {
  requiresApproval(params: {
    risk: RiskLevel;
    agentPolicy: ApprovalPolicy;
    orgAutonomy: AutonomyLevel;
  }): boolean;
  createApproval(input: Omit<Approval, 'id' | 'status' | 'createdAt'>): Promise<Approval>;
  resolve(
    approvalId: UUID,
    decision: 'approved' | 'rejected',
    resolvedBy: UUID
  ): Promise<Approval>;
}

// ----------------------------------------------------------------------------
// Audit
// ----------------------------------------------------------------------------

export interface AuditLogEntry {
  id: UUID;
  organizationId: UUID;
  actor: string; // profile id or 'system'
  actorType: 'human' | 'agent' | 'system';
  agentId?: (UUID) | undefined;
  taskId?: (UUID) | undefined;
  toolSlug?: (string) | undefined;
  action: string;
  input?: unknown;
  output?: unknown;
  status: string;
  risk?: (RiskLevel) | undefined;
  approvalId?: (UUID) | undefined;
  metadata?: (Record<string, unknown>) | undefined;
  createdAt: ISODateTime;
}

// ----------------------------------------------------------------------------
// Provider adapters (keep the app decoupled from any single vendor)
// ----------------------------------------------------------------------------

