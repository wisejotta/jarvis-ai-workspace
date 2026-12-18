// ============================================================================
// Context Engine — Types
// ============================================================================
// Fills in a gap that has existed since lib/capabilities/types.ts was
// written: CapabilityDefinition.requiredContext and CapabilityGapReason's
// 'missing_context' were both defined but NEVER checked by anything — the
// gap detector only ever looked at provider availability. This module is
// what actually resolves those context keys, and lib/capabilities/
// gap-detector.ts now consults it (optionally — see there) so a capability
// with an available provider but unresolvable required context correctly
// becomes a 'missing_context' gap instead of a false "covered."
//
// Context values come from the objective or an explicitly supplied data
// source. Missing rows and unset fields stay unresolvable rather than being
// filled with inferred or placeholder values.
// ============================================================================

import type { Objective, UUID } from '../types';

export interface ContextResolutionParams {
  organizationId: UUID;
  objective: Objective;
}

export interface ProjectContextData {
  repositoryUrl: string | null;
  deploymentUrl: string | null;
  environment: string | null;
}

export type ProjectContextLoader = (
  organizationId: UUID,
  projectId: UUID
) => Promise<ProjectContextData | null>;

export type ContextResolutionOutcome = { available: true; value: unknown } | { available: false; reason: string };

/** A resolver for exactly one context key. May be sync or async. */
export type ContextResolver = (params: ContextResolutionParams) => ContextResolutionOutcome | Promise<ContextResolutionOutcome>;

export interface MissingContextKey {
  key: string;
  reason: string;
}

export interface ContextBundle {
  resolved: Record<string, unknown>;
  missing: MissingContextKey[];
}
