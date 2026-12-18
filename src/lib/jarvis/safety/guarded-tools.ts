// Wraps a tool so that its configured mode decides what runs: the simulation,
// nothing (disabled), or the live executor behind the central safety gate.
import type { ToolDefinition } from '../types';
import type { ExecutionPolicy, LiveExecutor } from './execution-policy';
import { isToolSlug, type SafetyActor, type SafetySettings, type ToolMode } from './settings';

export interface GuardDeps {
  policy: ExecutionPolicy;
  /** Must read from storage on every call. */
  loadSettings: () => Promise<SafetySettings>;
  liveExecutors: ReadonlyMap<string, LiveExecutor>;
  actor: SafetyActor | undefined;
}

export function guardTool(tool: ToolDefinition, deps: GuardDeps): ToolDefinition {
  return {
    ...tool,
    execute: async (input, ctx) => {
      const request = {
        toolSlug: tool.slug,
        objectiveId: ctx.objectiveId,
        taskId: ctx.taskId,
        agentId: ctx.agentId,
        actor: deps.actor,
      };
      let mode: ToolMode;
      try {
        const settings = await deps.loadSettings();
        mode = isToolSlug(tool.slug) ? settings.toolModes[tool.slug] : 'disabled';
      } catch {
        return deps.policy.block(request, 'settings_unavailable');
      }
      if (mode === 'disabled') return deps.policy.block(request, 'tool_disabled');
      if (mode === 'live') return deps.policy.executeLive(request, input, ctx, deps.liveExecutors.get(tool.slug));
      const result = await tool.execute(input, ctx);
      return { ...result, isSimulated: true, executionMode: 'simulated' };
    },
  };
}
