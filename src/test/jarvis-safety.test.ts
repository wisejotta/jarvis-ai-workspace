import { describe, it, expect } from 'vitest';
import {
  applyEmergencyStop,
  applySettingsPatch,
  CLEAR_CONFIRMATION,
  defaultSafetySettings,
  SettingsError,
  settingsPatchSchema,
  STOP_CONFIRMATION,
  TOOL_SLUGS,
  type SafetyActor,
  type SafetySettings,
} from '@/lib/jarvis/safety/settings';
import { ExecutionPolicy, NO_USAGE, type ExecutionUsage, type LiveExecutor } from '@/lib/jarvis/safety/execution-policy';
import { guardTool } from '@/lib/jarvis/safety/guarded-tools';
import { AuditLogger, InMemoryAuditSink } from '@/lib/jarvis/audit/logger';
import { InMemoryToolRegistry } from '@/lib/jarvis/tools/registry';
import { DEMO_TOOLS } from '@/lib/jarvis/tools/demo-tools';
import { MockAgentRuntime } from '@/lib/jarvis/agents/runtime';
import { buildAgentDefinitions } from '@/lib/jarvis/agents/demo-agents';
import { ApprovalEngine, InMemoryApprovalStore } from '@/lib/jarvis/approvals/engine';
import type { ToolDefinition } from '@/lib/jarvis/types';

const ORG = 'org-safety';
const actorWith = (role: string, accessStatus = 'approved'): SafetyActor => ({ userId: `user-${role}`, accessStatus, roles: [role] });
const owner = actorWith('owner');

function codeOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof SettingsError) return error.code;
    throw error;
  }
  return 'no-error';
}

function liveSettings(tools: readonly (typeof TOOL_SLUGS)[number][]): SafetySettings {
  const base = defaultSafetySettings();
  const toolModes = { ...base.toolModes };
  for (const slug of tools) toolModes[slug] = 'live';
  return { ...base, operatingMode: 'live', toolModes };
}

/** A gate wired to in-memory state, with a fake live executor used only here. */
function harness(initial: SafetySettings, usage: ExecutionUsage = NO_USAGE) {
  const state = { settings: initial, loads: 0, liveRuns: 0, simulatedRuns: 0 };
  const sink = new InMemoryAuditSink();
  const audit = new AuditLogger(sink, ORG);
  const loadSettings = async () => {
    state.loads += 1;
    return state.settings;
  };
  const policy = new ExecutionPolicy({ loadSettings, loadUsage: async () => usage, audit });
  const fakeLive: LiveExecutor = async () => {
    state.liveRuns += 1;
    return { success: true, isSimulated: false, output: 'fake live result' };
  };
  const blocked = async () => (await sink.list(ORG)).filter((entry) => entry.action === 'live_execution_blocked');
  return { state, sink, audit, policy, loadSettings, fakeLive, blocked };
}

const ctx = { organizationId: ORG, agentId: 'agent-research', isDemoMode: true };
const request = (toolSlug: string, actor: SafetyActor | undefined = owner) => ({ toolSlug, objectiveId: 'objective-1', actor });

describe('Safety settings defaults', () => {
  const settings = defaultSafetySettings();
  it('operating mode defaults to DEMO', () => expect(settings.operatingMode).toBe('demo'));
  it('autonomy defaults to supervised', () => expect(settings.autonomyLevel).toBe('supervised'));
  it('emergency stop defaults to off', () => expect(settings.emergencyStop).toBe(false));
  it('all eleven tools default to simulated', () => {
    expect(TOOL_SLUGS).toHaveLength(11);
    expect(DEMO_TOOLS.map((tool) => tool.slug).toSorted()).toEqual([...TOOL_SLUGS].toSorted());
    for (const slug of TOOL_SLUGS) expect(settings.toolModes[slug]).toBe('simulated');
  });
});

describe('Safety settings permissions and validation', () => {
  const current = defaultSafetySettings();
  it('owner can update operating mode and autonomy', () => {
    const { next, changed } = applySettingsPatch(current, { operatingMode: 'live', autonomyLevel: 'manual' }, owner);
    expect(next.operatingMode).toBe('live');
    expect(next.autonomyLevel).toBe('manual');
    expect(next.version).toBe(current.version + 1);
    expect(changed).toEqual(['operatingMode', 'autonomyLevel']);
  });
  it('administrator cannot update settings', () =>
    expect(codeOf(() => applySettingsPatch(current, { operatingMode: 'live' }, actorWith('administrator')))).toBe('forbidden'));
  it('operator cannot update settings', () =>
    expect(codeOf(() => applySettingsPatch(current, { autonomyLevel: 'autonomous' }, actorWith('operator')))).toBe('forbidden'));
  it('member cannot update settings', () =>
    expect(codeOf(() => applySettingsPatch(current, { autonomyLevel: 'autonomous' }, actorWith('member')))).toBe('forbidden'));
  it('an owner role on an unapproved account cannot update settings', () =>
    expect(codeOf(() => applySettingsPatch(current, { operatingMode: 'live' }, actorWith('owner', 'pending')))).toBe('forbidden'));
  it('unauthenticated requests are rejected', () => {
    expect(codeOf(() => applySettingsPatch(current, { operatingMode: 'live' }, undefined))).toBe('unauthenticated');
    expect(codeOf(() => applyEmergencyStop(current, { active: true, confirmation: STOP_CONFIRMATION }, undefined))).toBe('unauthenticated');
  });
  it('non-owners cannot change the emergency stop', () => {
    for (const role of ['administrator', 'operator', 'member']) {
      expect(codeOf(() => applyEmergencyStop(current, { active: true, confirmation: STOP_CONFIRMATION }, actorWith(role)))).toBe('forbidden');
    }
  });
  it('invalid limits are rejected', () => {
    const attempts = [
      { maxSteps: 0 },
      { maxSteps: 51 },
      { maxSteps: 2.5 },
      { maxToolCalls: 41 },
      { maxTokens: 999 },
      { maxTokens: 500001 },
      { maxCostUsd: 0 },
      { maxCostUsd: 25.01 },
      { maxCostUsd: Number.POSITIVE_INFINITY },
    ];
    for (const limits of attempts) expect(codeOf(() => applySettingsPatch(current, { limits }, owner))).toBe('invalid');
  });
  it('valid limits are saved', () => {
    const { next } = applySettingsPatch(current, { limits: { maxSteps: 20, maxCostUsd: 2.5 } }, owner);
    expect(next.limits).toEqual({ ...current.limits, maxSteps: 20, maxCostUsd: 2.5 });
  });
  it('an organisation id supplied by the caller is rejected, not trusted', () => {
    expect(settingsPatchSchema.safeParse({ operatingMode: 'live', organizationId: 'other-org' }).success).toBe(false);
    expect(settingsPatchSchema.safeParse({ organization_id: 'other-org' }).success).toBe(false);
    expect(codeOf(() => applySettingsPatch(current, { autonomyLevel: 'manual', organizationId: 'other-org' }, owner))).toBe('invalid');
  });
  it('unknown tools and unknown modes are rejected', () => {
    expect(codeOf(() => applySettingsPatch(current, { toolModes: { transferFunds: 'live' } }, owner))).toBe('invalid');
    expect(codeOf(() => applySettingsPatch(current, { toolModes: { searchWeb: 'auto' } }, owner))).toBe('invalid');
  });
  it('a tool cannot become live while the workspace is in DEMO', () => {
    expect(codeOf(() => applySettingsPatch(current, { toolModes: { searchWeb: 'live' } }, owner))).toBe('invalid');
    const disabled = applySettingsPatch(current, { toolModes: { searchWeb: 'disabled' } }, owner);
    expect(disabled.next.toolModes.searchWeb).toBe('disabled');
  });
  it('switching to LIVE does not make any tool live', () => {
    const { next } = applySettingsPatch(current, { operatingMode: 'live' }, owner);
    for (const slug of TOOL_SLUGS) expect(next.toolModes[slug]).toBe('simulated');
  });
  it('returning to DEMO takes live tools back to simulated', () => {
    const { next } = applySettingsPatch(liveSettings(['searchWeb']), { operatingMode: 'demo' }, owner);
    expect(next.toolModes.searchWeb).toBe('simulated');
  });
  it('activating and clearing the emergency stop need separate confirmations', () => {
    expect(codeOf(() => applyEmergencyStop(current, { active: true, confirmation: CLEAR_CONFIRMATION }, owner))).toBe('invalid');
    const stopped = applyEmergencyStop(current, { active: true, confirmation: STOP_CONFIRMATION }, owner);
    expect(stopped.emergencyStop).toBe(true);
    expect(codeOf(() => applyEmergencyStop(stopped, { active: false, confirmation: STOP_CONFIRMATION }, owner))).toBe('invalid');
    expect(applyEmergencyStop(stopped, { active: false, confirmation: CLEAR_CONFIRMATION }, owner).emergencyStop).toBe(false);
  });
});

describe('Central execution safety gate', () => {
  it('DEMO mode blocks live execution', async () => {
    const h = harness(defaultSafetySettings());
    const result = await h.policy.executeLive(request('searchWeb'), {}, ctx, h.fakeLive);
    expect(result).toMatchObject({ success: false, isSimulated: false, executionMode: 'blocked', denialReason: 'operating_mode_demo' });
    expect(h.state.liveRuns).toBe(0);
  });
  it('emergency stop blocks live execution', async () => {
    const h = harness({ ...liveSettings(['searchWeb']), emergencyStop: true });
    const result = await h.policy.executeLive(request('searchWeb'), {}, ctx, h.fakeLive);
    expect(result.denialReason).toBe('emergency_stop_active');
    expect(h.state.liveRuns).toBe(0);
  });
  it('disabled tools block live execution', async () => {
    const settings = liveSettings([]);
    const h = harness({ ...settings, toolModes: { ...settings.toolModes, searchWeb: 'disabled' } });
    const result = await h.policy.executeLive(request('searchWeb'), {}, ctx, h.fakeLive);
    expect(result.denialReason).toBe('tool_disabled');
    expect(h.state.liveRuns).toBe(0);
  });
  it('simulated tools cannot execute through live adapters', async () => {
    const h = harness(liveSettings([]));
    const result = await h.policy.executeLive(request('searchWeb'), {}, ctx, h.fakeLive);
    expect(result.denialReason).toBe('tool_simulated');
    expect(h.state.liveRuns).toBe(0);
  });
  it('LIVE mode, stop off and a live-enabled tool permit the fake live executor', async () => {
    const h = harness(liveSettings(['searchWeb']));
    const result = await h.policy.executeLive(request('searchWeb'), {}, ctx, h.fakeLive);
    expect(result).toMatchObject({ success: true, isSimulated: false, executionMode: 'live', output: 'fake live result' });
    expect(h.state.liveRuns).toBe(1);
    expect(await h.blocked()).toHaveLength(0);
  });
  it('an unauthorised or missing actor is blocked', async () => {
    const h = harness(liveSettings(['searchWeb']));
    expect((await h.policy.executeLive(request('searchWeb', actorWith('member')), {}, ctx, h.fakeLive)).denialReason).toBe('actor_not_authorised');
    expect((await h.policy.executeLive({ toolSlug: 'searchWeb', actor: undefined }, {}, ctx, h.fakeLive)).denialReason).toBe('actor_not_authorised');
    expect(h.state.liveRuns).toBe(0);
  });
  it('exceeded limits block live execution', async () => {
    const settings = liveSettings(['searchWeb']);
    const overCalls = harness(settings, { ...NO_USAGE, toolCalls: settings.limits.maxToolCalls });
    expect((await overCalls.policy.executeLive(request('searchWeb'), {}, ctx, overCalls.fakeLive)).denialReason).toBe('limit_tool_calls_exceeded');
    const overCost = harness(settings, { ...NO_USAGE, costUsd: settings.limits.maxCostUsd });
    expect((await overCost.policy.executeLive(request('searchWeb'), {}, ctx, overCost.fakeLive)).denialReason).toBe('limit_cost_exceeded');
    expect(overCalls.state.liveRuns + overCost.state.liveRuns).toBe(0);
  });
  it('the tool-call limit counts calls permitted earlier in the same run', async () => {
    const settings = liveSettings(['searchWeb']);
    const h = harness({ ...settings, limits: { ...settings.limits, maxToolCalls: 2 } });
    await h.policy.executeLive(request('searchWeb'), {}, ctx, h.fakeLive);
    await h.policy.executeLive(request('searchWeb'), {}, ctx, h.fakeLive);
    const third = await h.policy.executeLive(request('searchWeb'), {}, ctx, h.fakeLive);
    expect(third.denialReason).toBe('limit_tool_calls_exceeded');
    expect(h.state.liveRuns).toBe(2);
  });
  it('a live tool with no live integration is blocked, not simulated', async () => {
    const h = harness(liveSettings(['searchWeb']));
    const result = await h.policy.executeLive(request('searchWeb'), {}, ctx, undefined);
    expect(result).toMatchObject({ success: false, isSimulated: false, denialReason: 'live_adapter_unavailable' });
  });
  it('unreadable settings fail closed', async () => {
    const h = harness(liveSettings(['searchWeb']));
    const policy = new ExecutionPolicy({
      loadSettings: async () => {
        throw new Error('database unavailable');
      },
      loadUsage: async () => NO_USAGE,
      audit: h.audit,
    });
    expect((await policy.executeLive(request('searchWeb'), {}, ctx, h.fakeLive)).denialReason).toBe('settings_unavailable');
    expect(h.state.liveRuns).toBe(0);
  });
  it('blocked calls generate audit events without the tool input', async () => {
    const h = harness(defaultSafetySettings());
    await h.policy.executeLive({ ...request('sendEmail'), taskId: 'task-1' }, { to: 'person@example.com', apiKey: 'secret-value' }, ctx, h.fakeLive);
    const [entry] = await h.blocked();
    expect(entry).toMatchObject({ organizationId: ORG, toolSlug: 'sendEmail', taskId: 'task-1', actor: owner.userId, status: 'blocked' });
    expect(entry?.metadata).toMatchObject({ reason: 'operating_mode_demo', objectiveId: 'objective-1' });
    expect(JSON.stringify(entry)).not.toContain('secret-value');
  });
  it('settings are read again for every invocation', async () => {
    const h = harness(liveSettings(['searchWeb']));
    await h.policy.executeLive(request('searchWeb'), {}, ctx, h.fakeLive);
    const before = h.state.loads;
    await h.policy.executeLive(request('searchWeb'), {}, ctx, h.fakeLive);
    expect(h.state.loads).toBeGreaterThan(before);
  });
});

describe('Guarded tools inside an objective', () => {
  function objectiveRun(initial: SafetySettings, liveExecutor: (h: ReturnType<typeof harness>) => LiveExecutor) {
    const h = harness(initial);
    const agent = buildAgentDefinitions(ORG).get('research');
    if (!agent) throw new Error('Missing agent');
    const demo: ToolDefinition = {
      id: 'tool-search',
      slug: 'searchWeb',
      name: 'Search Web',
      description: 'Search',
      category: 'search',
      risk: 'read',
      allowedAgents: ['research'],
      execute: async () => {
        h.state.simulatedRuns += 1;
        return { success: true, isSimulated: true, output: 'simulated result' };
      },
    };
    const registry = new InMemoryToolRegistry();
    registry.register(
      guardTool(demo, { policy: h.policy, loadSettings: h.loadSettings, liveExecutors: new Map([['searchWeb', liveExecutor(h)]]), actor: owner }),
    );
    const runtime = new MockAgentRuntime({
      agent,
      registry,
      approvalEngine: new ApprovalEngine(new InMemoryApprovalStore()),
      audit: h.audit,
      orgAutonomy: 'supervised',
      toolPlan: [1, 2, 3].map((n) => ({ slug: 'searchWeb', input: { query: `step ${n}` } })),
    });
    const run = () => runtime.run({ taskId: 'task-1', objectiveId: 'objective-1', instruction: 'Three searches', context: {} });
    return { h, run };
  }

  it('an emergency stop activated during a multi-tool objective blocks every subsequent live call', async () => {
    const { h, run } = objectiveRun(liveSettings(['searchWeb']), (harnessState) => async () => {
      harnessState.state.liveRuns += 1;
      // The owner presses the emergency stop while the first call is running.
      harnessState.state.settings = { ...harnessState.state.settings, emergencyStop: true };
      return { success: true, isSimulated: false, output: 'fake live result' };
    });
    const result = await run();
    expect(h.state.liveRuns).toBe(1);
    expect(result.status).toBe('failed');
    expect(result.toolCalls.map((call) => call.executionMode)).toEqual(['live', 'blocked', 'blocked']);
    const blocked = await h.blocked();
    expect(blocked).toHaveLength(2);
    for (const entry of blocked) expect(entry.metadata).toMatchObject({ reason: 'emergency_stop_active', objectiveId: 'objective-1' });
  });
  it('no blocked live call silently falls back to simulation', async () => {
    const { h, run } = objectiveRun({ ...liveSettings(['searchWeb']), emergencyStop: true }, (harnessState) => harnessState.fakeLive);
    const result = await run();
    expect(h.state.simulatedRuns).toBe(0);
    expect(h.state.liveRuns).toBe(0);
    expect(result.status).toBe('failed');
    expect(result.toolCalls.every((call) => call.status === 'failed' && !call.isSimulated)).toBe(true);
  });
  it('a simulated tool runs the simulation and reports it as simulated', async () => {
    const { h, run } = objectiveRun(defaultSafetySettings(), (harnessState) => harnessState.fakeLive);
    const result = await run();
    expect(h.state.simulatedRuns).toBe(3);
    expect(h.state.liveRuns).toBe(0);
    expect(result.toolCalls.every((call) => call.executionMode === 'simulated' && call.isSimulated)).toBe(true);
  });
  it('a disabled tool neither simulates nor runs live', async () => {
    const base = defaultSafetySettings();
    const { h, run } = objectiveRun({ ...base, toolModes: { ...base.toolModes, searchWeb: 'disabled' } }, (harnessState) => harnessState.fakeLive);
    const result = await run();
    expect(h.state.simulatedRuns + h.state.liveRuns).toBe(0);
    expect(result.status).toBe('failed');
    expect(await h.blocked()).toHaveLength(3);
  });
});
