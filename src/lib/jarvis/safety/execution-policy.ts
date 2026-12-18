// ============================================================================
// Central execution safety gate (Phase 0)
// ============================================================================
// Every live tool executor passes through ExecutionPolicy.executeLive
// immediately before it runs. Settings are read fresh for every invocation,
// so an emergency stop raised mid-objective blocks the very next call.
// A blocked call is audited and is never replaced by a simulated one.
// ============================================================================

import type { ToolExecutionContext, ToolExecutionResult } from '../types';
import type { AuditLogger } from '../audit/logger';
import { actorCanOperate, isToolSlug, type SafetyActor, type SafetySettings } from './settings';

export type DenialReason =
  | 'settings_unavailable'
  | 'emergency_stop_active'
  | 'operating_mode_demo'
  | 'tool_unknown'
  | 'tool_disabled'
  | 'tool_simulated'
  | 'actor_not_authorised'
  | 'limit_steps_exceeded'
  | 'limit_tool_calls_exceeded'
  | 'limit_tokens_exceeded'
  | 'limit_cost_exceeded'
  | 'live_adapter_unavailable';

export const DENIAL_MESSAGES: Record<DenialReason, string> = {
  settings_unavailable: 'Safety settings could not be read, so live execution is blocked.',
  emergency_stop_active: 'The emergency stop is active. Live execution is blocked.',
  operating_mode_demo: 'The workspace is in DEMO mode. Live execution is blocked.',
  tool_unknown: 'This tool has no safety configuration. Live execution is blocked.',
  tool_disabled: 'This tool is disabled by the workspace owner.',
  tool_simulated: 'This tool is configured as simulated and cannot run through a live adapter.',
  actor_not_authorised: 'This account is not authorised to run live tools.',
  limit_steps_exceeded: 'The objective reached its maximum number of steps.',
  limit_tool_calls_exceeded: 'The objective reached its maximum number of tool calls.',
  limit_tokens_exceeded: 'The objective reached its maximum number of model tokens.',
  limit_cost_exceeded: 'The objective reached its maximum cost.',
  live_adapter_unavailable: 'No live integration is connected for this tool yet.',
};

export interface ExecutionUsage {
  steps: number;
  toolCalls: number;
  tokens: number;
  costUsd: number;
}
export const NO_USAGE: ExecutionUsage = { steps: 0, toolCalls: 0, tokens: 0, costUsd: 0 };

export interface LiveExecutionRequest {
  toolSlug: string;
  objectiveId?: string | undefined;
  taskId?: string | undefined;
  agentId?: string | undefined;
  actor: SafetyActor | undefined;
}

export type LiveExecutor = (input: unknown, ctx: ToolExecutionContext) => Promise<ToolExecutionResult>;

export type ExecutionDecision =
  | { allowed: true }
  | { allowed: false; reason: DenialReason; message: string };

export interface ExecutionPolicyDeps {
  /** Must read from storage on every call. Never return a cached copy. */
  loadSettings: () => Promise<SafetySettings>;
  loadUsage: (objectiveId: string | undefined) => Promise<ExecutionUsage>;
  audit: AuditLogger;
}

function deny(reason: DenialReason): ExecutionDecision {
  return { allowed: false, reason, message: DENIAL_MESSAGES[reason] };
}

/** Pure decision over already-loaded state. */
export function decideLiveExecution(
  settings: SafetySettings,
  request: LiveExecutionRequest,
  usage: ExecutionUsage,
): ExecutionDecision {
  if (settings.emergencyStop) return deny('emergency_stop_active');
  if (settings.operatingMode !== 'live') return deny('operating_mode_demo');
  if (!isToolSlug(request.toolSlug)) return deny('tool_unknown');
  const toolMode = settings.toolModes[request.toolSlug];
  if (toolMode === 'disabled') return deny('tool_disabled');
  if (toolMode !== 'live') return deny('tool_simulated');
  if (!actorCanOperate(request.actor)) return deny('actor_not_authorised');
  if (usage.steps >= settings.limits.maxSteps) return deny('limit_steps_exceeded');
  if (usage.toolCalls >= settings.limits.maxToolCalls) return deny('limit_tool_calls_exceeded');
  if (usage.tokens >= settings.limits.maxTokens) return deny('limit_tokens_exceeded');
  if (usage.costUsd >= settings.limits.maxCostUsd) return deny('limit_cost_exceeded');
  return { allowed: true };
}

export class ExecutionPolicy {
  /** Live calls this policy instance has let through, per objective. The
   * instance lives for one request, so this is not cross-request state. */
  private permitted = new Map<string, number>();

  constructor(private deps: ExecutionPolicyDeps) {}

  async evaluate(request: LiveExecutionRequest): Promise<ExecutionDecision> {
    let settings: SafetySettings;
    let usage: ExecutionUsage;
    try {
      settings = await this.deps.loadSettings();
      usage = await this.deps.loadUsage(request.objectiveId);
    } catch {
      return deny('settings_unavailable');
    }
    const already = this.permitted.get(request.objectiveId ?? '') ?? 0;
    return decideLiveExecution(settings, request, { ...usage, toolCalls: usage.toolCalls + already });
  }

  /** Records a blocked attempt and returns the failed, non-simulated result.
   * The tool input is deliberately left out of the audit entry. */
  async block(request: LiveExecutionRequest, reason: DenialReason): Promise<ToolExecutionResult> {
    await this.deps.audit.logSystem('live_execution_blocked', {
      actor: request.actor?.userId ?? 'system',
      actorType: request.actor ? 'human' : 'system',
      status: 'blocked',
      toolSlug: request.toolSlug,
      ...(request.taskId ? { taskId: request.taskId } : {}),
      ...(request.agentId ? { agentId: request.agentId } : {}),
      metadata: {
        reason,
        executionMode: 'blocked',
        ...(request.objectiveId ? { objectiveId: request.objectiveId } : {}),
      },
    });
    return {
      success: false,
      error: DENIAL_MESSAGES[reason],
      isSimulated: false,
      executionMode: 'blocked',
      denialReason: reason,
    };
  }

  /** The only path to a live executor. */
  async executeLive(
    request: LiveExecutionRequest,
    input: unknown,
    ctx: ToolExecutionContext,
    executor: LiveExecutor | undefined,
  ): Promise<ToolExecutionResult> {
    const decision = await this.evaluate(request);
    if (!decision.allowed) return this.block(request, decision.reason);
    if (!executor) return this.block(request, 'live_adapter_unavailable');
    const key = request.objectiveId ?? '';
    this.permitted.set(key, (this.permitted.get(key) ?? 0) + 1);
    await this.deps.audit.logSystem('live_execution_authorised', {
      actor: request.actor?.userId ?? 'system',
      actorType: request.actor ? 'human' : 'system',
      toolSlug: request.toolSlug,
      ...(request.taskId ? { taskId: request.taskId } : {}),
      ...(request.agentId ? { agentId: request.agentId } : {}),
      metadata: { executionMode: 'live', ...(request.objectiveId ? { objectiveId: request.objectiveId } : {}) },
    });
    try {
      const result = await executor(input, { ...ctx, isDemoMode: false });
      return { ...result, isSimulated: false, executionMode: 'live' };
    } catch (error) {
      // A failed live call stays a failed live call; it is never simulated.
      return {
        success: false,
        error: error instanceof Error ? error.message : 'The live tool failed.',
        isSimulated: false,
        executionMode: 'live',
      };
    }
  }
}
