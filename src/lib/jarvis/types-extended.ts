import type { UUID, ISODateTime, AgentDefinition, Task, TaskResult } from './types';
export interface ModelProvider {
  generate(input: GenerateInput): Promise<GenerateOutput>;
  stream(input: GenerateInput): AsyncIterable<string>;
  structuredOutput<T>(input: GenerateInput, schema: Record<string, unknown>): Promise<T>;
  embed(text: string): Promise<number[]>;
}

export interface GenerateInput {
  systemPrompt?: (string) | undefined;
  messages: { role: 'user' | 'assistant'; content: string }[];
  model: string;
  maxTokens?: (number) | undefined;
  temperature?: (number) | undefined;
}

export interface GenerateOutput {
  content: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
}

// ----------------------------------------------------------------------------
// LLM Tool-Calling Protocol
// ----------------------------------------------------------------------------
// GenerateInput/GenerateOutput above are for plain text generation. Real
// agent reasoning (LLMAgentRuntime) needs the model to propose tool calls
// and receive results back in the same conversation — this is the protocol
// for that loop, kept provider-agnostic. The model NEVER executes anything
// itself: it only ever proposes a { tool, arguments } request; the Tool
// Registry + Approval Engine + Controller decide whether it actually runs
// (see lib/agents/llm-runtime.ts).
// ----------------------------------------------------------------------------

export type ConversationBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; toolUseId: string; content: string; isError?: boolean };

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: ConversationBlock[];
}

/** A tool description in the shape a model's tool-use API expects — derived
 * from ToolDefinition, not a replacement for it. */
export interface ToolSpecForModel {
  name: string; // ToolDefinition.slug
  description: string;
  inputSchema: Record<string, unknown>;
}

export type ModelStopReason = 'end_turn' | 'tool_use' | 'max_tokens' | 'stop_sequence';

export interface ToolCallBlock {
  /** The provider's own id for this call, needed to correlate the eventual
   * tool_result back to it — not the same as ToolCallRecord.id. */
  providerCallId: string;
  toolSlug: string;
  input: unknown;
}

export interface ModelTurnOutput {
  textContent: string;
  toolCalls: ToolCallBlock[];
  stopReason: ModelStopReason;
  inputTokens: number;
  outputTokens: number;
  model: string;
}

export interface ToolCallingGenerateInput {
  systemPrompt?: (string) | undefined;
  messages: ConversationMessage[];
  model: string;
  maxTokens?: (number) | undefined;
  temperature?: (number) | undefined;
  tools: ToolSpecForModel[];
}

/** A ModelProvider that can also run the propose-tool / receive-result loop.
 * Not every provider needs to implement this — plain text-only providers
 * are still valid ModelProviders — but LLMAgentRuntime requires one that does. */
export interface ToolCallingModelProvider extends ModelProvider {
  generateWithTools(input: ToolCallingGenerateInput): Promise<ModelTurnOutput>;
}

export interface SearchProvider {
  search(query: string): Promise<{ title: string; url: string; snippet: string }[]>;
}

export interface CRMProvider {
  upsertCompany(input: Partial<Company>): Promise<Company>;
  upsertLead(input: Partial<Lead>): Promise<Lead>;
}

export interface EmailProvider {
  send(input: { to: string; subject: string; body: string }): Promise<{ messageId: string }>;
}

export interface MessagingProvider {
  send(input: { to: string; body: string }): Promise<{ messageId: string }>;
}

export interface CalendarProvider {
  scheduleMeeting(input: {
    title: string;
    attendees: string[];
    startTime: ISODateTime;
    endTime: ISODateTime;
  }): Promise<{ eventId: string }>;
}

export interface GitHubProvider {
  createIssue(input: { repo: string; title: string; body: string }): Promise<{ issueId: string }>;
  createBranch(input: { repo: string; branchName: string; baseBranch: string }): Promise<void>;
}

export interface DeploymentProvider {
  deployPreview(input: { repo: string; branch: string }): Promise<{ previewUrl: string }>;
}

export interface CryptoProvider {
  getBalance(): Promise<{ asset: string; amount: number }[]>;
  getMarketPrice(pair: string): Promise<{ pair: string; price: number }>;
}

// ----------------------------------------------------------------------------
// CRM domain (mirrors schema.sql companies / leads for app-layer use)
// ----------------------------------------------------------------------------

export type LeadStatus =
  | 'new'
  | 'researching'
  | 'qualified'
  | 'disqualified'
  | 'contacted'
  | 'engaged'
  | 'meeting_scheduled'
  | 'won'
  | 'lost';

export interface Company {
  id: UUID;
  organizationId: UUID;
  name: string;
  industry?: (string) | undefined;
  country?: (string) | undefined;
  website?: (string) | undefined;
  size?: (string) | undefined;
  description?: (string) | undefined;
  source?: (string) | undefined;
  status: string;
}

export interface Contact {
  id: UUID;
  organizationId: UUID;
  companyId?: (UUID) | undefined;
  name: string;
  role?: (string) | undefined;
  email?: (string) | undefined;
  linkedinUrl?: (string) | undefined;
  commStatus: string;
}

export interface Lead {
  id: UUID;
  organizationId: UUID;
  companyId?: (UUID) | undefined;
  contactId?: (UUID) | undefined;
  projectId?: (UUID) | undefined;
  source?: (string) | undefined;
  status: LeadStatus;
  agentId?: (UUID) | undefined;
  score?: (number) | undefined;
  nextAction?: (string) | undefined;
  lastActivityAt?: (ISODateTime) | undefined;
}

// ----------------------------------------------------------------------------
// Cost tracking
// ----------------------------------------------------------------------------

export interface CostRecord {
  organizationId: UUID;
  agentRunId?: (UUID) | undefined;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  createdAt: ISODateTime;
}

export interface BudgetPolicy {
  perTaskUsd?: (number) | undefined;
  perProjectUsd?: (number) | undefined;
  perOrganizationDailyUsd?: (number) | undefined;
  perOrganizationMonthlyUsd?: (number) | undefined;
}

// ============================================================================
// Agent Capability Profiles
// ============================================================================
// AgentDefinition (above) is the runtime contract — what an agent is allowed
// to touch. AgentCapabilityProfile is the role design — what an agent is
// actually *for*, how much it's trusted to decide alone, what "good work"
// means for it, and when it must hand off instead of pushing forward. Every
// agent in the roster gets its own profile; no two roles should look alike.
// ============================================================================

export type CapabilityDomain =
  | 'planning'
  | 'research'
  | 'analysis'
  | 'writing'
  | 'coding'
  | 'design'
  | 'sales'
  | 'scheduling'
  | 'finance'
  | 'security'
  | 'verification';

/** How much an agent may decide on its own before a human (or the
 * Controller) needs to be in the loop, independent of tool-level risk. */
export type DecisionAuthorityLevel =
  | 'advisory'              // proposes only; never takes the final action itself
  | 'execute_with_review'   // acts, but Controller/quality-bar review is mandatory
  | 'execute_autonomously'; // acts within its permission set, no standing review

export interface QualityBar {
  /** Minimum number of verification checks a task from this agent must pass. */
  minVerificationChecks: number;
  /** Other agents whose sanity-check this role's output should get before
   * being treated as final (e.g. Research double-checks Business's leads). */
  requiresPeerReview?: (string[]) | undefined;
  /** Whether the AI Controller Layer must review this agent's work itself,
   * regardless of individual tool risk. */
  requiresControllerReview: boolean;
}

export interface EscalationTrigger {
  /** Human-readable condition — evaluated by the Controller, not compiled. */
  condition: string;
  escalatesTo: 'controller' | 'super_admin';
}

export interface AgentCapabilityProfile {
  agentSlug: string;
  domains: CapabilityDomain[];
  /** Concrete things this role is good at — used for plan-time agent
   * selection and shown in the Agent Center. */
  specialties: string[];
  decisionAuthority: DecisionAuthorityLevel;
  qualityBar: QualityBar;
  /** Which memory/knowledge scopes (see AgentContext) this role should pull
   * from by default. */
  knowledgeScopes: string[];
  /** Agents this role most commonly hands work to or asks for help. */
  collaboratesWith: string[];
  escalationTriggers: EscalationTrigger[];
}

// ============================================================================
// Inter-Agent Collaboration
// ============================================================================
// Agents are specialists, not silos. A CollaborationMessage is how one agent
// hands off work, asks a peer for a sanity-check, or flags something the
// Controller should know about, without going through the Commander's
// top-down task graph for every exchange.
// ============================================================================

export type CollaborationMessageType =
  | 'handoff'             // "I'm done with my part, this continues with you"
  | 'request_assistance'  // "I'm stuck / need a peer review before finishing"
  | 'share_finding'       // "here's something the rest of the team should know"
  | 'objection'           // "I disagree with a plan/result and think it's wrong"
  | 'status_update';      // routine progress note, no response expected

export type CollaborationStatus = 'open' | 'acknowledged' | 'resolved';

export interface CollaborationMessage {
  id: UUID;
  organizationId: UUID;
  taskId?: (UUID) | undefined;
  fromAgentSlug: string;
  /** A specific agent slug, 'controller', or 'broadcast' (any agent may pick it up). */
  toAgentSlug: string;
  type: CollaborationMessageType;
  content: string;
  payload?: unknown;
  status: CollaborationStatus;
  createdAt: ISODateTime;
  resolvedAt?: (ISODateTime) | undefined;
  resolutionNote?: (string) | undefined;
}

export interface CollaborationBus {
  post(message: Omit<CollaborationMessage, 'id' | 'createdAt' | 'status'>): Promise<CollaborationMessage>;
  inbox(agentSlug: string, organizationId: UUID): Promise<CollaborationMessage[]>;
  acknowledge(messageId: UUID): Promise<CollaborationMessage>;
  resolve(messageId: UUID, resolutionNote?: string): Promise<CollaborationMessage>;
}

// ============================================================================
// AI Controller Layer
// ============================================================================
// Sits between the Commander and individual agent runs. Where the Approval
// Engine gates a single risky tool call, the Controller judges the work as
// a whole: is this agent the right one for this instruction, does the
// result meet its role's quality bar, does anything here need a human
// (specifically the super admin, not just any approver) before it counts as
// done? The Controller is deliberately rule-based/deterministic
// infrastructure here — it can be backed by a ModelProvider for judgment
// calls later without changing this interface.
// ============================================================================

export type ControllerDirectiveAction =
  | 'proceed'             // work is fine, continue as planned
  | 'redirect'            // continue, but with amended instruction/guidance
  | 'request_revision'    // send back to the agent to redo before it counts as complete
  | 'escalate_to_human'   // stop and wait for the super admin
  | 'block';              // do not execute / do not accept this result at all

export interface ControllerDirective {
  action: ControllerDirectiveAction;
  reason: string;
  /** Amended instruction or feedback to feed back to the agent, when redirecting or requesting revision. */
  guidance?: (string) | undefined;
  escalateTo?: ('super_admin') | undefined;
}

export interface ControllerReviewInput {
  agent: AgentDefinition;
  profile?: (AgentCapabilityProfile) | undefined;
  task: Task;
  /** Present for a pre-execution review; absent for post-execution review. */
  proposedInstruction?: (string) | undefined;
  /** Present for a post-execution review; absent for pre-execution review.
   * Typed as TaskResult (not the richer AgentResult) because the Commander
   * only ever has a TaskResult on hand at this point — it calls
   * AgentRuntime.execute(), not .run(). Everything the Controller actually
   * inspects (status, toolCalls) is present on both. */
  result?: (TaskResult) | undefined;
}

export interface AIController {
  reviewBeforeExecution(input: ControllerReviewInput): Promise<ControllerDirective>;
  reviewAfterExecution(input: ControllerReviewInput): Promise<ControllerDirective>;
}

// ============================================================================
// Escalations
// ============================================================================
// Broader than an Approval (which is always "may this one tool call run?").
// An Escalation is "a human needs to look at this" — a failed plan, a
// Controller block, an agent's own objection, a budget concern — and it
// always routes to the super admin, not to any approver.
// ============================================================================

export type EscalationSeverity = 'info' | 'warning' | 'critical';
export type EscalationStatus = 'open' | 'acknowledged' | 'resolved';

export interface Escalation {
  id: UUID;
  organizationId: UUID;
  raisedBy: string; // 'controller' or an agent slug
  taskId?: (UUID) | undefined;
  agentId?: (UUID) | undefined;
  reason: string;
  severity: EscalationSeverity;
  status: EscalationStatus;
  createdAt: ISODateTime;
  resolvedBy?: (UUID) | undefined;
  resolvedAt?: (ISODateTime) | undefined;
  resolutionNote?: (string) | undefined;
}

// ============================================================================
// Super Admin
// ============================================================================
// A super admin is a human authority above every org role in schema.sql
// (owner included) and above the Controller itself — the one seat that can
// override a Controller directive, force-resolve any approval or
// escalation, pause/resume an individual agent, pause the whole
// organization, or change the autonomy dial in real time. It is a distinct,
// narrow concept from `owner`: an organization can have several owners and
// still have exactly one (or a small fixed set of) super admin(s).
// ============================================================================

export type SuperAdminActionType =
  | 'force_approve'
  | 'force_reject'
  | 'override_controller_directive'
  | 'resolve_escalation'
  | 'pause_agent'
  | 'resume_agent'
  | 'pause_organization'
  | 'resume_organization'
  | 'set_autonomy_level'
  | 'issue_directive'; // a direct instruction injected straight to an agent or the Controller

export interface SuperAdminAction {
  id: UUID;
  organizationId: UUID;
  actorId: UUID; // the super admin's profile id
  type: SuperAdminActionType;
  targetType: 'agent' | 'task' | 'approval' | 'escalation' | 'organization' | 'controller';
  targetId?: (UUID) | undefined;
  payload?: unknown;
  reason?: (string) | undefined;
  createdAt: ISODateTime;
}

export interface SuperAdminGateway {
  isSuperAdmin(userId: UUID): Promise<boolean>;
  act(action: Omit<SuperAdminAction, 'id' | 'createdAt'>): Promise<SuperAdminAction>;
  history(organizationId: UUID): Promise<SuperAdminAction[]>;
}

// ============================================================================
// Execution Economy — Deterministic First, Intelligent Second
// ============================================================================
// "Use the cheapest reliable reasoning necessary to complete the task, take
// the smallest number of actions necessary, and never repeat an action
// without new information." This section is the type contract for that
// principle: task classification decides how much machinery a request
// deserves, an ExecutionBudget bounds however much it gets, and error
// classification decides whether a failure is even worth retrying.
// ============================================================================

/** What kind of request this is — decides how much machinery it deserves. */
export type TaskComplexity =
  | 'trivial'              // answer directly, no tools
  | 'lookup'                // one deterministic retrieval, then answer
  | 'simple_action'         // one or a few deterministic tool calls
  | 'multi_step'            // short plan -> execute -> verify
  | 'complex_engineering';  // full plan -> delegate -> execute -> test -> report

/** The reasoning budget tier — most work should live at L0-L2. The system
 * earns the right to use L3/L4, it doesn't default to them. */
export type ReasoningLevel = 'L0' | 'L1' | 'L2' | 'L3' | 'L4';

export interface TaskClassification {
  complexity: TaskComplexity;
  reasoningLevel: ReasoningLevel;
  /** Short human-readable explanation of why this classification was chosen
   * — surfaced in audit logs so classification decisions are inspectable,
   * not opaque. */
  rationale: string;
  suggestedBudget: ExecutionBudget;
}

/** Hard limits for a single run. Every execution gets one; none of these
 * are optional in practice — a missing field just means "use the default
 * for this reasoning level," not "unlimited." */
export interface ExecutionBudget {
  maxSteps: number;
  maxToolCalls: number;
  maxModelCalls: number;
  maxWallTimeMs: number;
  maxTokens: number;
  maxCostUsd: number;
  maxRetries: number;
}

export interface BudgetUsage {
  steps: number;
  toolCalls: number;
  modelCalls: number;
  wallTimeMs: number;
  tokens: number;
  costUsd: number;
  retries: number;
}

export interface BudgetCheckResult {
  withinBudget: boolean;
  /** Which field tripped the limit, when withinBudget is false. */
  exceededField?: (keyof ExecutionBudget) | undefined;
  reason?: (string) | undefined;
}

/** Why a tool/model call failed, and what that implies about retrying —
 * matches the doc's error taxonomy exactly so classification and retry
 * policy can't drift apart. */
export type ErrorCategory =
  | 'transient'      // network blip, timeout — retry
  | 'rate_limit'     // provider rate limit — retry with backoff
  | 'auth'           // bad/missing credentials — stop, never retry
  | 'permission'     // not allowed — stop, never retry
  | 'invalid_input'  // bad arguments — fix or ask, don't blindly retry
  | 'not_found'      // target doesn't exist — change strategy, don't retry same call
  | 'logic_error'    // the approach itself is wrong — stop and reconsider
  | 'unknown';       // unclassified — escalate rather than loop

export interface ClassifiedError {
  category: ErrorCategory;
  retryable: boolean;
  backoffMs?: (number) | undefined;
  message: string;
}

/** Result of checking a proposed tool call against recent history before
 * executing it — the loop-prevention gate (doc rules 4 and 5). */
export interface LoopCheckResult {
  /** Exact same tool + same arguments already ran this turn with no new
   * information since — reuse the cached result instead of re-executing. */
  isDuplicate: boolean;
  cachedOutput?: unknown;
  /** A short alternating pattern (A->B->A->B...) was detected — the run
   * should change strategy or stop, not just keep going. */
  isCyclicLoop: boolean;
}
