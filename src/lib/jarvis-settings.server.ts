import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { safetySettingsSchema, SettingsError, type SafetySettings } from './jarvis/safety/settings';

type Db = SupabaseClient<Database>;

/** Reads the organisation's safety settings from the database. Called for
 * every decision that depends on them; the result is never cached. */
export async function loadSafetySettings(db: Db, organizationId: string): Promise<SafetySettings> {
  const { data, error } = await db
    .from('organization_settings')
    .select('operating_mode,autonomy_level,emergency_stop,max_steps,max_tool_calls,max_tokens,max_cost_usd,tool_modes,version')
    .eq('organization_id', organizationId)
    .maybeSingle();
  if (error || !data) throw new Error('Safety settings could not be read.');
  const parsed = safetySettingsSchema.safeParse({
    operatingMode: data.operating_mode,
    autonomyLevel: data.autonomy_level,
    emergencyStop: data.emergency_stop,
    limits: {
      maxSteps: data.max_steps,
      maxToolCalls: data.max_tool_calls,
      maxTokens: data.max_tokens,
      maxCostUsd: Number(data.max_cost_usd),
    },
    toolModes: data.tool_modes,
    version: data.version,
  });
  if (!parsed.success) throw new Error('Stored safety settings are invalid.');
  return parsed.data;
}

/** Writes a new settings version. `admin` must be the privileged client and
 * the caller must already have verified that `userId` is the owner. The
 * version check stops two simultaneous changes from overwriting each other. */
export async function saveSafetySettings(
  admin: Db,
  organizationId: string,
  previousVersion: number,
  next: SafetySettings,
  userId: string,
  stopChanged: boolean,
): Promise<void> {
  const now = new Date().toISOString();
  const { data, error } = await admin
    .from('organization_settings')
    .update({
      operating_mode: next.operatingMode,
      autonomy_level: next.autonomyLevel,
      emergency_stop: next.emergencyStop,
      max_steps: next.limits.maxSteps,
      max_tool_calls: next.limits.maxToolCalls,
      max_tokens: next.limits.maxTokens,
      max_cost_usd: next.limits.maxCostUsd,
      tool_modes: next.toolModes,
      version: next.version,
      updated_at: now,
      updated_by: userId,
      ...(stopChanged ? { emergency_stop_changed_by: userId, emergency_stop_changed_at: now } : {}),
    })
    .eq('organization_id', organizationId)
    .eq('version', previousVersion)
    .select('organization_id');
  if (error) throw new Error('Safety settings could not be saved.');
  if (!data.length) throw new SettingsError('conflict', 'Settings were changed elsewhere. Reload and try again.');
}
