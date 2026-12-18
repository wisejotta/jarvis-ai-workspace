// ============================================================================
// Context Registry Seed — v1
// ============================================================================
// The project ID is available directly from the objective. When a project
// data source is supplied, additional context comes only from persisted
// project fields; absent rows and unset values remain missing context.
// ============================================================================

import type { ContextRegistry } from './registry';
import type { ContextResolutionParams, ProjectContextData, ProjectContextLoader } from './types';

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function sanitizeProjectUrl(value: string): string | undefined {
  const scpUrl = value.includes('://') ? null : value.match(/^[^@\s]+@([^:\s]+):(.+)$/);
  const candidate = scpUrl ? `ssh://${scpUrl[1]}/${scpUrl[2]}` : value;
  try {
    const url = new URL(candidate);
    if (!['http:', 'https:', 'ssh:', 'git:'].includes(url.protocol)) return undefined;
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return undefined;
  }
}

export function seedContextRegistry(registry: ContextRegistry, loadProjectContext?: ProjectContextLoader): void {
  registry.registerResolver('project', (params) => {
    if (params.objective.projectId) {
      return { available: true, value: params.objective.projectId };
    }
    return { available: false, reason: 'Objective has no projectId set.' };
  });

  if (!loadProjectContext) return;

  const projectDataByParams = new WeakMap<ContextResolutionParams, Promise<ProjectContextData | null>>();
  const getProjectData = (params: ContextResolutionParams): Promise<ProjectContextData | null> => {
    let projectData = projectDataByParams.get(params);
    if (!projectData) {
      projectData = (async () => {
        if (!params.objective.projectId) {
          throw new Error('Objective has no projectId set.');
        }
        if (!isUuid(params.objective.projectId)) {
          throw new Error('Objective projectId is not a valid UUID.');
        }
        if (params.objective.organizationId !== params.organizationId) {
          throw new Error('Objective organization does not match the context organization.');
        }
        return loadProjectContext(params.organizationId, params.objective.projectId);
      })();
      projectDataByParams.set(params, projectData);
    }
    return projectData;
  };

  const resolveProjectField = async (
    params: ContextResolutionParams,
    field: keyof ProjectContextData
  ) => {
    const projectData = await getProjectData(params);
    if (!projectData) {
      return { available: false as const, reason: 'Project was not found in this organization.' };
    }
    const value = projectData[field];
    if (typeof value !== 'string' || value.trim().length === 0) {
      return { available: false as const, reason: `Project has no ${field} configured.` };
    }
    if (field === 'environment') return { available: true as const, value: value.trim() };
    const safeUrl = sanitizeProjectUrl(value.trim());
    if (!safeUrl) {
      return { available: false as const, reason: `Project ${field} is not a supported URL.` };
    }
    return { available: true as const, value: safeUrl };
  };

  registry.registerResolver('repository', (params) => resolveProjectField(params, 'repositoryUrl'));
  registry.registerResolver('deploymentTarget', (params) => resolveProjectField(params, 'deploymentUrl'));
  registry.registerResolver('environment', (params) => resolveProjectField(params, 'environment'));
}
