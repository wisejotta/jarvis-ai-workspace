import { describe, expect, it, vi } from "vitest";

import { ContextRegistry } from "@/lib/jarvis/context/registry";
import { seedContextRegistry } from "@/lib/jarvis/context/seed";
import type { Objective } from "@/lib/jarvis/types";

const PROJECT_ID = "123e4567-e89b-42d3-a456-426614174000";

function makeObjective(projectId?: string): Objective {
  const now = new Date(0).toISOString();
  return {
    id: "obj-context-test",
    organizationId: "org-context-test",
    ...(projectId ? { projectId } : {}),
    title: "Test objective",
    rawCommand: "Deploy the application",
    status: "pending",
    actualCostUsd: 0,
    createdAt: now,
    updatedAt: now,
  };
}

describe("JARVIS project context", () => {
  it("resolves stored project settings with one organization-scoped lookup", async () => {
    const loadProjectContext = vi.fn(async () => ({
      repositoryUrl: "https://user:pass@example.com/repo?token=hidden",
      deploymentUrl: "https://user:pass@example.com/app?token=hidden",
      environment: " staging ",
    }));
    const registry = new ContextRegistry();
    seedContextRegistry(registry, loadProjectContext);

    const result = await registry.resolveMany(
      ["repository", "deploymentTarget", "environment"],
      { organizationId: "org-context-test", objective: makeObjective(PROJECT_ID) },
    );

    expect(result.missing).toEqual([]);
    expect(result.resolved).toEqual({
      repository: "https://example.com/repo",
      deploymentTarget: "https://example.com/app",
      environment: "staging",
    });
    expect(loadProjectContext).toHaveBeenCalledTimes(1);
    expect(loadProjectContext).toHaveBeenCalledWith("org-context-test", PROJECT_ID);
  });

  it("leaves unconfigured project fields missing", async () => {
    const registry = new ContextRegistry();
    seedContextRegistry(registry, async () => ({
      repositoryUrl: null,
      deploymentUrl: "",
      environment: null,
    }));

    const result = await registry.resolveMany(
      ["repository", "deploymentTarget", "environment"],
      { organizationId: "org-context-test", objective: makeObjective(PROJECT_ID) },
    );

    expect(result.resolved).toEqual({});
    expect(result.missing.map(({ key }) => key)).toEqual([
      "repository",
      "deploymentTarget",
      "environment",
    ]);
  });

  it("does not query settings for an invalid or cross-organization project", async () => {
    const loadProjectContext = vi.fn(async () => ({
      repositoryUrl: null,
      deploymentUrl: null,
      environment: null,
    }));
    const registry = new ContextRegistry();
    seedContextRegistry(registry, loadProjectContext);

    const invalid = await registry.resolve("deploymentTarget", {
      organizationId: "org-context-test",
      objective: makeObjective("not-a-uuid"),
    });
    const crossOrganization = await registry.resolve("deploymentTarget", {
      organizationId: "org-other",
      objective: makeObjective(PROJECT_ID),
    });

    expect(invalid).toMatchObject({ available: false, reason: expect.stringContaining("valid UUID") });
    expect(crossOrganization).toMatchObject({
      available: false,
      reason: expect.stringContaining("organization"),
    });
    expect(loadProjectContext).not.toHaveBeenCalled();
  });

  it("keeps repository context available without a project-data loader", async () => {
    const registry = new ContextRegistry();
    seedContextRegistry(registry);

    await expect(
      registry.resolve("project", {
        organizationId: "org-context-test",
        objective: makeObjective(PROJECT_ID),
      }),
    ).resolves.toEqual({ available: true, value: PROJECT_ID });
  });
});
