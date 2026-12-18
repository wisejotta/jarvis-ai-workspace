// ============================================================================
// Organisation safety settings (Phase 0)
// ============================================================================
// Pure, client-safe rules: defaults, bounds, validation and who may change
// them. No database or network access lives here, so every rule is testable.
// ============================================================================

import { z } from 'zod';
import { canConfigure, canOperate } from '../../access';

export const TOOL_SLUGS = [
  'searchWeb',
  'queryCRM',
  'createTask',
  'createLead',
  'createGitHubIssue',
  'sendEmail',
  'sendWhatsApp',
  'scheduleMeeting',
  'deployProduction',
  'getLunoBalance',
  'placeLunoOrder',
] as const;
export type ToolSlug = (typeof TOOL_SLUGS)[number];

export const TOOL_MODES = ['simulated', 'live', 'disabled'] as const;
export type ToolMode = (typeof TOOL_MODES)[number];

export const OPERATING_MODES = ['demo', 'live'] as const;
export type OperatingMode = (typeof OPERATING_MODES)[number];

export const AUTONOMY_LEVELS = ['manual', 'assisted', 'supervised', 'autonomous'] as const;
export type SafetyAutonomyLevel = (typeof AUTONOMY_LEVELS)[number];

/** What actually happened to one tool call. */
export type ExecutionMode = 'simulated' | 'live' | 'blocked';

/** Server-enforced bounds. There is no "unlimited" value. */
export const LIMIT_BOUNDS = {
  maxSteps: { min: 1, max: 50, fallback: 12, integer: true },
  maxToolCalls: { min: 1, max: 40, fallback: 8, integer: true },
  maxTokens: { min: 1000, max: 500000, fallback: 60000, integer: true },
  maxCostUsd: { min: 0.05, max: 25, fallback: 1, integer: false },
} as const;
export type LimitKey = keyof typeof LIMIT_BOUNDS;
export const LIMIT_KEYS: readonly LimitKey[] = ['maxSteps', 'maxToolCalls', 'maxTokens', 'maxCostUsd'];

export interface ExecutionLimits {
  maxSteps: number;
  maxToolCalls: number;
  maxTokens: number;
  maxCostUsd: number;
}

export interface SafetySettings {
  operatingMode: OperatingMode;
  autonomyLevel: SafetyAutonomyLevel;
  emergencyStop: boolean;
  limits: ExecutionLimits;
  toolModes: Record<ToolSlug, ToolMode>;
  version: number;
}

/** The person a request acts for, resolved on the server from their session. */
export interface SafetyActor {
  userId: string;
  accessStatus: string;
  roles: readonly string[];
}

export class SettingsError extends Error {
  constructor(
    readonly code: 'unauthenticated' | 'forbidden' | 'invalid' | 'conflict',
    message: string,
  ) {
    super(message);
    this.name = 'SettingsError';
  }
}

export function isToolSlug(value: string): value is ToolSlug {
  return TOOL_SLUGS.some((slug) => slug === value);
}

function allTools(mode: ToolMode): Record<ToolSlug, ToolMode> {
  return {
    searchWeb: mode,
    queryCRM: mode,
    createTask: mode,
    createLead: mode,
    createGitHubIssue: mode,
    sendEmail: mode,
    sendWhatsApp: mode,
    scheduleMeeting: mode,
    deployProduction: mode,
    getLunoBalance: mode,
    placeLunoOrder: mode,
  };
}

export function defaultSafetySettings(): SafetySettings {
  return {
    operatingMode: 'demo',
    autonomyLevel: 'supervised',
    emergencyStop: false,
    limits: {
      maxSteps: LIMIT_BOUNDS.maxSteps.fallback,
      maxToolCalls: LIMIT_BOUNDS.maxToolCalls.fallback,
      maxTokens: LIMIT_BOUNDS.maxTokens.fallback,
      maxCostUsd: LIMIT_BOUNDS.maxCostUsd.fallback,
    },
    toolModes: allTools('simulated'),
    version: 1,
  };
}

const limitsShape = {
  maxSteps: z.number().int().min(LIMIT_BOUNDS.maxSteps.min).max(LIMIT_BOUNDS.maxSteps.max),
  maxToolCalls: z.number().int().min(LIMIT_BOUNDS.maxToolCalls.min).max(LIMIT_BOUNDS.maxToolCalls.max),
  maxTokens: z.number().int().min(LIMIT_BOUNDS.maxTokens.min).max(LIMIT_BOUNDS.maxTokens.max),
  maxCostUsd: z.number().min(LIMIT_BOUNDS.maxCostUsd.min).max(LIMIT_BOUNDS.maxCostUsd.max),
};

/** A complete, valid settings record (used when reading stored settings). */
export const safetySettingsSchema = z.strictObject({
  operatingMode: z.enum(OPERATING_MODES),
  autonomyLevel: z.enum(AUTONOMY_LEVELS),
  emergencyStop: z.boolean(),
  limits: z.strictObject(limitsShape),
  toolModes: z.record(z.enum(TOOL_SLUGS), z.enum(TOOL_MODES)),
  version: z.number().int().min(1),
});

/** What an owner may send. Strict: unknown keys, such as an organisation id,
 * are rejected rather than ignored. */
export const settingsPatchSchema = z.strictObject({
  operatingMode: z.enum(OPERATING_MODES).optional(),
  autonomyLevel: z.enum(AUTONOMY_LEVELS).optional(),
  limits: z.strictObject(limitsShape).partial().optional(),
  toolModes: z.partialRecord(z.enum(TOOL_SLUGS), z.enum(TOOL_MODES)).optional(),
  expectedVersion: z.number().int().min(1).optional(),
});
export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

export const STOP_CONFIRMATION = 'ACTIVATE EMERGENCY STOP';
export const CLEAR_CONFIRMATION = 'CLEAR EMERGENCY STOP';
export const emergencyStopSchema = z.strictObject({
  active: z.boolean(),
  confirmation: z.string().max(40),
});

/** Only an approved account holding the explicit owner role may change
 * safety settings. Administrators, operators and members may not. */
export function assertCanConfigure(actor: SafetyActor | undefined): asserts actor is SafetyActor {
  if (!actor) throw new SettingsError('unauthenticated', 'Sign in to change safety settings.');
  if (!canConfigure(actor.accessStatus, actor.roles)) {
    throw new SettingsError('forbidden', 'Only the workspace owner can change safety settings.');
  }
}

export function actorCanOperate(actor: SafetyActor | undefined): boolean {
  return Boolean(actor && canOperate(actor.accessStatus, actor.roles));
}

function invalid(error: z.ZodError): SettingsError {
  const issue = error.issues[0];
  const where = issue?.path.join('.') ?? '';
  return new SettingsError('invalid', where ? `Invalid value for ${where}.` : 'Invalid settings.');
}

export interface SettingsChange {
  next: SafetySettings;
  changed: string[];
}

/** Applies an owner's change to the current settings. Throws SettingsError
 * when the actor is not the owner or the change is not allowed. */
export function applySettingsPatch(
  current: SafetySettings,
  rawPatch: unknown,
  actor: SafetyActor | undefined,
): SettingsChange {
  assertCanConfigure(actor);
  const parsed = settingsPatchSchema.safeParse(rawPatch);
  if (!parsed.success) throw invalid(parsed.error);
  const patch = parsed.data;
  if (patch.expectedVersion !== undefined && patch.expectedVersion !== current.version) {
    throw new SettingsError('conflict', 'Settings were changed elsewhere. Reload and try again.');
  }
  const changed: string[] = [];
  const operatingMode = patch.operatingMode ?? current.operatingMode;
  if (operatingMode !== current.operatingMode) changed.push('operatingMode');
  const autonomyLevel = patch.autonomyLevel ?? current.autonomyLevel;
  if (autonomyLevel !== current.autonomyLevel) changed.push('autonomyLevel');

  const limits: ExecutionLimits = { ...current.limits };
  for (const key of LIMIT_KEYS) {
    const value = patch.limits?.[key];
    if (value === undefined) continue;
    const rounded = key === 'maxCostUsd' ? Math.round(value * 100) / 100 : value;
    if (rounded !== limits[key]) changed.push(`limits.${key}`);
    limits[key] = rounded;
  }

  const toolModes: Record<ToolSlug, ToolMode> = { ...current.toolModes };
  for (const slug of TOOL_SLUGS) {
    const requested = patch.toolModes?.[slug];
    if (requested !== undefined) {
      if (requested === 'live' && operatingMode !== 'live') {
        throw new SettingsError('invalid', 'A tool cannot be set to live while the workspace is in DEMO mode.');
      }
      if (requested !== toolModes[slug]) changed.push(`toolModes.${slug}`);
      toolModes[slug] = requested;
    } else if (operatingMode === 'demo' && toolModes[slug] === 'live') {
      // Returning to DEMO takes every live tool back to simulated.
      toolModes[slug] = 'simulated';
      changed.push(`toolModes.${slug}`);
    }
  }

  return {
    next: { ...current, operatingMode, autonomyLevel, limits, toolModes, version: current.version + 1 },
    changed,
  };
}

/** Activating and clearing the emergency stop each need their own phrase. */
export function applyEmergencyStop(
  current: SafetySettings,
  rawInput: unknown,
  actor: SafetyActor | undefined,
): SafetySettings {
  assertCanConfigure(actor);
  const parsed = emergencyStopSchema.safeParse(rawInput);
  if (!parsed.success) throw invalid(parsed.error);
  const expected = parsed.data.active ? STOP_CONFIRMATION : CLEAR_CONFIRMATION;
  if (parsed.data.confirmation !== expected) {
    throw new SettingsError('invalid', 'The confirmation did not match.');
  }
  return { ...current, emergencyStop: parsed.data.active, version: current.version + 1 };
}
