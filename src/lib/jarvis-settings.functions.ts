import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { applyEmergencyStop, applySettingsPatch, emergencyStopSchema, settingsPatchSchema } from './jarvis/safety/settings';

// The organisation always comes from the signed-in account's own access
// record. Neither function accepts an organisation id from the caller.
export const updateSafetySettings = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(settingsPatchSchema)
  .handler(async ({ context, data }) => {
    const { memberWithRoles } = await import('./jarvis-access.server');
    const member = await memberWithRoles(context.supabase, context.userId);
    const actor = { userId: context.userId, accessStatus: member.access_status, roles: member.roles };
    const { loadSafetySettings, saveSafetySettings } = await import('./jarvis-settings.server');
    const current = await loadSafetySettings(context.supabase, member.organization_id);
    // Throws unless the caller is the approved owner and the change is valid.
    const { next, changed } = applySettingsPatch(current, data, actor);
    if (!changed.length) return { settings: current, changed };
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    await saveSafetySettings(supabaseAdmin, member.organization_id, current.version, next, context.userId, false);
    const { Records, PersistentAudit } = await import('./jarvis-records.server');
    await new PersistentAudit(new Records(supabaseAdmin, member.organization_id)).append({
      organizationId: member.organization_id,
      actor: context.userId,
      actorType: 'human',
      action: 'safety_settings_updated',
      status: 'completed',
      metadata: { changed, operatingMode: next.operatingMode, autonomyLevel: next.autonomyLevel, version: next.version },
    });
    return { settings: next, changed };
  });

export const setEmergencyStop = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(emergencyStopSchema)
  .handler(async ({ context, data }) => {
    const { memberWithRoles } = await import('./jarvis-access.server');
    const member = await memberWithRoles(context.supabase, context.userId);
    const actor = { userId: context.userId, accessStatus: member.access_status, roles: member.roles };
    const { loadSafetySettings, saveSafetySettings } = await import('./jarvis-settings.server');
    const current = await loadSafetySettings(context.supabase, member.organization_id);
    const next = applyEmergencyStop(current, data, actor);
    if (next.emergencyStop === current.emergencyStop) return { settings: current };
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    await saveSafetySettings(supabaseAdmin, member.organization_id, current.version, next, context.userId, true);
    const { Records, PersistentAudit } = await import('./jarvis-records.server');
    await new PersistentAudit(new Records(supabaseAdmin, member.organization_id)).append({
      organizationId: member.organization_id,
      actor: context.userId,
      actorType: 'human',
      action: next.emergencyStop ? 'emergency_stop_activated' : 'emergency_stop_cleared',
      status: 'completed',
      metadata: { version: next.version },
    });
    return { settings: next };
  });
