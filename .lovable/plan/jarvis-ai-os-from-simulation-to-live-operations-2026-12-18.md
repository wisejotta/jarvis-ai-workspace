# JARVIS AI OS: from simulation to live operations

## Goal

Take the JARVIS console from demo mode (scripted steps, simulated tools) to live operation that is safe to publish: real AI reasoning, real tools behind human approval, work that keeps running in the background, and production controls. Each phase ends at a gate; the next phase starts only when every acceptance criterion of the gate passes.

## Where things stand today (checked now)

- One approved owner account exists; no objectives or audit records are stored yet. The roadmap line "Grant first owner access" is out of date and will be closed.
- Reasoning is scripted: each specialist runs one fixed tool chosen in code; planning is a keyword heuristic.
- All 11 tools are simulated: searchWeb, queryCRM, createTask, createLead, createGitHubIssue, sendEmail, sendWhatsApp, scheduleMeeting, deployProduction, getLunoBalance, placeLunoOrder.
- Autonomy is fixed to "supervised" in code; there is no per-organization setting, budget or cost tracking.
- Objectives run inside the web request that submits them; there is no background execution.
- Available credentials: Lovable AI and the workspace GitHub connection. No email, messaging, search, calendar, deployment or exchange credentials.
- The app is not published and has no custom domain.

## Phases and acceptance gates

### Phase 0 - Baseline and safety switches

- Add an organization settings record: operating mode (demo / live), autonomy level, per-objective limits, and a per-tool switch (simulated / live / disabled).
- Add an owner-only emergency stop that halts all live tool execution.
- Show a clear DEMO or LIVE badge in the console and on every result.

Gate 0

- Owner can switch mode and autonomy; operators and members cannot (enforced on the server).
- Emergency stop blocks every live tool call within one request; the block is recorded in the audit trail.
- Existing 12 tests, lint and build stay green.

### Phase 1 - Live AI reasoning

- Add a live agent runtime beside the mock one, using Lovable AI: the model plans the objective across specialists, picks tools, reads results and iterates.
- The model may only call tools its specialist is allowed to use; inputs are validated before execution.
- Enforce limits per objective: maximum steps, tool calls, tokens and cost; record usage on each task.
- Approval checkpoints store the conversation so a run resumes exactly once after approval.

Gate 1

- In live mode, the same objective produces a model-written plan, visible in the console, with specialist and tool choices that pass roster and permission validation.
- A run that reaches any limit stops, is marked failed with the reason, and spends nothing further.
- A high-risk call pauses for approval; approving resumes once; a second attempt to resume is refused.
- Invalid or disallowed tool calls from the model are rejected and audited, never executed.
- Demo mode behaves exactly as today.

### Phase 2 - Background execution

- Move objective execution out of the web request into durable background runs: submitting returns immediately, the console shows progress, and runs survive page close, retries and restarts.
- Approval resolution triggers the resume in the background.
- Add cancel for a running objective.

Gate 2

- An objective with several multi-second steps completes after the browser tab is closed.
- A failed step is retried without repeating a tool call that already succeeded (idempotent per tool call).
- Cancel stops further steps and records who cancelled.
- Console status updates without a manual reload.

### Phase 3 - Live tools, lowest risk first

Each tool goes live only when its credential exists, its switch is set to live, and its gate passes. Until then it stays simulated and labelled so.


| Order | Tool                             | Live behaviour                                                 | Needs                             |
| ----- | -------------------------------- | -------------------------------------------------------------- | --------------------------------- |
| 1     | createTask, createLead, queryCRM | Stored and read in the app's own records                       | Nothing new                       |
| 2     | createGitHubIssue                | Real issue in the fixed JARVIS repository only                 | Existing GitHub connection        |
| 3     | searchWeb                        | Real web results with sources                                  | A search service connection       |
| 4     | sendEmail                        | Real email, always behind approval                             | Email sending set up              |
| 5     | scheduleMeeting                  | Real calendar event, behind approval                           | Calendar connection               |
| 6     | sendWhatsApp                     | Real message, behind approval                                  | Messaging provider account        |
| 7     | deployProduction                 | Triggers a named deployment, critical approval                 | Deployment target and credentials |
| 8     | getLunoBalance, placeLunoOrder   | Stay disabled unless explicitly approved as a separate project | Owner decision                    |


Gate 3 (per tool)

- Result is marked live only when the external service confirmed it; failures show the service's own error.
- High and critical tools never execute without a recorded human approval, at every autonomy level.
- A read-back check confirms the effect (for example, the issue exists) before the task is marked complete.
- No credential is ever sent to the browser or written to the audit trail.
- Recipients and targets are restricted to an owner-managed allowlist for email, messaging and deployment.

### Phase 4 - Governance and audit

- Autonomy policy per organization applied on every tool call; approvals expire after a set time.
- Audit trail made append-only, with a correlation id linking objective, tasks, tool calls and approvals; export for the owner.
- Role management screen: owner can change roles and revoke access.

Gate 4

- Every live action can be traced from objective to tool result to approver in one view.
- Audit records cannot be edited or deleted by any role through the app.
- Revoking a member blocks their next request; their running objectives are stopped.
- One organization can never read or act on another's records (tested for every server function).

### Phase 5 - Production hardening and launch

- Security review of the database rules and server functions; fix every finding.
- Friendly error and empty states; failed runs explain what happened and what to do.
- Health indicator for AI, GitHub and each live tool; owner alert when a run fails or a limit is reached.
- Sign-in checks end to end: email confirmation, password recovery, Google.
- Publish, connect the custom domain, confirm sign-in works on it.
- Operations guide: how to approve, stop, switch a tool back to simulated, and recover.

Gate 5 (launch)

- Security scan shows no open high or critical findings.
- Full live run on the published site: objective, model plan, low-risk live tool, approval, high-risk live tool, verified result, audit trace.
- Emergency stop and "switch back to simulated" both proven on the published site.
- Phone and desktop checks pass with no horizontal scroll.
- Owner signs off the operations guide.

## Master checklist

- 0.1 Organization settings: mode, autonomy, limits, per-tool switch
- 0.2 Emergency stop
- 0.3 DEMO / LIVE labelling
- 1.1 Live agent runtime with model planning
- 1.2 Tool permission and input validation for model calls
- 1.3 Step, token and cost limits with usage records
- 1.4 Approval pause and exactly-once resume for live runs
- 2.1 Background runs for objectives
- 2.2 Retry without duplicate tool calls
- 2.3 Cancel and live status updates
- 3.1 Internal tools live (tasks, leads, CRM)
- 3.2 GitHub issue creation live
- 3.3 Web search live
- 3.4 Email live
- 3.5 Calendar live
- 3.6 WhatsApp live
- 3.7 Deployment live
- 3.8 Exchange tools decision recorded
- 4.1 Autonomy policy and approval expiry
- 4.2 Append-only audit with correlation ids and export
- 4.3 Role management and revocation
- 4.4 Organization isolation tests
- 5.1 Security review and fixes
- 5.2 Error states, health indicator, owner alerts
- 5.3 Sign-in flows verified
- 5.4 Publish and custom domain
- 5.5 Operations guide and owner sign-off

## Decisions needed from the owner

1. Which tools go live in the first release (recommended: internal tools, GitHub issues, web search, email).
2. Limits per objective (recommended start: 12 steps, 8 tool calls, a small cost cap).
3. Whether deployment and the exchange tools are in scope at all.
4. Email sender domain, messaging provider and calendar account, when those tools are chosen.
5. The custom domain for launch.

## Technical details

- Runtime: new `LLMAgentRuntime` implementing the existing `AgentRuntime` interface, selected in `runtime-factory.ts` by organization mode; calls go through the Lovable AI Gateway from server code only. `ExecutionCheckpoint.runtime` already allows `'llm'`; its `runtimeState` carries the message history.
- Planning: model output parsed against a schema, then passed through the existing `validateSpecialistPlan`; the deterministic planner remains the demo path and the fallback.
- Tools: a `live-tools` module beside `demo-tools.ts` with the same `ToolDefinition` shape; the registry is built per request from the organization's per-tool switches. GitHub writes stay limited to the fixed repository, per the project rule.
- Background: App Workflows under `src/lib/workflows`, started from `submitObjective` and `resolveApproval`; `advance()` becomes step-based, with tool-call ids as idempotency keys. No tenant state cached on the worker.
- Data: new `organization_settings` table and tool-switch rows, organization-scoped with row-level rules; `jarvis_records` gains usage fields and a correlation id; audit rows get no update/delete policy.
- Authorization: every new server function uses `approvedMember` / `approvedOperator` / `approvedManager`; settings and emergency stop require owner.
- Tests: one test per rule (limits, approval gating by risk, exactly-once resume, isolation, emergency stop, allowlists), plus a browser check per gate.
- This remains the JARVIS access layer, not the WiseWorks Platform system of record; platform identity and governance integration is outside this plan.

&nbsp;

# JARVIS AI OS — PHASE 0 IMPLEMENTATION

## Baseline, Operating Modes & Safety Switches

**Project:** JARVIS AI Workspace  
**Objective:** Establish the production safety foundation required to transition JARVIS from simulated execution to controlled live operations.

### 1. IMPLEMENTATION RULES

Work directly within the existing JARVIS project.

- Inspect the current architecture before changing files.
- Preserve existing functionality and established design patterns.
- Do not create a separate application or replace the existing architecture.
- Do not implement Phase 1 or any subsequent phase.
- Do not introduce real external tool execution.
- Do not claim that a feature is complete without implementation and test evidence.
- Keep all changes typed, tenant-scoped, auditable and secure.

### 2. ORGANISATION SETTINGS

Create persistent organisation-level settings with the following configuration.

**Operating mode**

- `demo`
- `live`

Default: `demo`.

**Autonomy level**

- `manual`
- `assisted`
- `supervised`
- `autonomous`

Default: `supervised`.

**Emergency stop**

- Boolean: `emergency_stop`
- Default: `false`.

**Per-objective execution limits**

Implement configurable limits:

- Maximum execution steps.
- Maximum tool calls.
- Maximum model tokens.
- Maximum execution cost in USD.

All limits must have sensible server-enforced minimums and maximums. No unlimited execution configuration.

**Per-tool execution mode**

Support all eleven existing tools:

1. `searchWeb`
2. `queryCRM`
3. `createTask`
4. `createLead`
5. `createGitHubIssue`
6. `sendEmail`
7. `sendWhatsApp`
8. `scheduleMeeting`
9. `deployProduction`
10. `getLunoBalance`
11. `placeLunoOrder`

Each tool must support:

- `simulated`
- `live`
- `disabled`

Default every tool to `simulated`.

No tool may become live automatically.

### 3. DATABASE AND SECURITY

Create the necessary Drizzle migration and database structures.

Requirements:

- Every settings record belongs to an organisation.
- Enforce one settings record per organisation.
- Apply appropriate database permissions and tenant isolation.
- Derive organisation identity from the authenticated user's trusted profile.
- Never trust an organisation ID supplied by the client.
- Never expose service-role credentials.
- Validate all settings server-side.

Only an approved user with the explicit `owner` role may change operating mode, autonomy, execution limits, tool modes or emergency-stop settings.

Administrators, operators and members must not be able to change these settings.

Enforce this in server functions, not just by hiding frontend controls.

### 4. CENTRAL EXECUTION SAFETY GATE

Implement a central execution policy service.

Every future live tool executor must pass through this service immediately before execution.

A live execution is permitted only when all conditions are true:

1. Organisation operating mode is `live`.
2. Emergency stop is `false`.
3. The specific tool is configured as `live`.
4. The authenticated execution context is authorised.
5. The applicable execution limits have not been exceeded.

Otherwise, execution must be blocked.

The service must:

- Return a structured denial reason.
- Record the blocked attempt in the audit trail.
- Identify the organisation, tool, objective and actor where available.
- Never log secrets or sensitive credentials.
- Never silently fall back to simulated execution.

**Emergency-stop requirement:**

The emergency stop must be checked before every individual live tool invocation, not just when an objective starts.

If an emergency stop is activated during an objective, every subsequent live invocation must be blocked.

Do not cache organisation safety settings in a long-running runtime.

For Phase 0, all existing tools remain simulated. Introduce a fake live executor exclusively for testing the central safety gate.

### 5. OWNER SETTINGS INTERFACE

Add an owner-only Settings section to the existing JARVIS console.

Include:

**Operating mode**

- DEMO / LIVE selector.
- Explain the consequences of changing modes.

**Autonomy**

- Manual, Assisted, Supervised and Autonomous.

**Execution limits**

- Editable numeric configuration with validation.

**Tool configuration**

- Display all eleven tools.
- Show their current execution mode.
- Allow authorised owners to change modes.
- Do not permit a tool to become live while operating mode is DEMO.

**Emergency stop**

- Prominent, unmistakable emergency-stop control.
- Require confirmation before activation.
- Require a separate confirmation before clearing it.
- Display the current stop state clearly.

Explain that external credentials and live provider verification are still outstanding. Changing operating mode must not create the impression that integrations are operational.

### 6. DEMO / LIVE VISIBILITY

Show the organisation operating-mode badge in:

- Main console header.
- Command submission interface.
- Objective details.
- Execution results.
- Approval records.
- Activity and audit views.

Also distinguish between:

- Organisation operating mode.
- Individual tool execution mode.
- Actual execution outcome.

For example, an organisation may operate in LIVE mode while a particular tool remains SIMULATED.

Every result must report its actual execution mode.

Never display a simulated result as a successful live action.

### 7. ROADMAP UPDATE

Update the existing roadmap.

Close the obsolete item:

`Grant first owner access`

The owner account already exists.

Mark implementation items as completed only after verifying their actual implementation.

Do not mark Gate 0 as passed until every acceptance criterion below is demonstrated.

### 8. AUTOMATED TESTS

Add focused tests covering:

**Settings and permissions**

- Owner can read and update settings.
- Administrator cannot update settings.
- Operator cannot update settings.
- Member cannot update settings.
- Unauthenticated requests are rejected.
- Invalid limits are rejected.
- Organisation IDs cannot be spoofed.

**Defaults**

- Operating mode defaults to DEMO.
- Autonomy defaults to supervised.
- Emergency stop defaults to false.
- All eleven tools default to simulated.

**Execution policy**

- DEMO mode blocks live execution.
- Emergency stop blocks live execution.
- Disabled tools block live execution.
- Simulated tools cannot execute through live adapters.
- LIVE mode, emergency stop off and a live-enabled tool permit the fake live executor.
- Emergency stop activated during a multi-tool objective blocks every subsequent live call.
- Blocked calls generate audit events.
- No blocked live call silently falls back to simulation.

Preserve all existing tests.

### 9. QUALITY AND REGRESSION REQUIREMENTS

Run the actual project commands for:

- Tests.
- Lint.
- Type checking, if configured.
- Production build.

Fix regressions introduced by this implementation.

Do not fabricate test results. If a command cannot run, report the precise reason.

### 10. PHASE 0 ACCEPTANCE GATE

Gate 0 passes only when:

1. An owner can change operating mode and autonomy.
2. Operators and members cannot change settings, with server-side enforcement.
3. Emergency stop blocks all live tool execution, including subsequent calls within the same objective.
4. Emergency-stop blocks are recorded in the audit trail.
5. All eleven existing tools remain simulated.
6. DEMO/LIVE and individual execution modes are clearly distinguishable.
7. Existing 12 tests remain green.
8. New Phase 0 tests pass.
9. Lint passes.
10. Production build passes.
11. Database migration is successfully applied and verified.

If any criterion fails, Gate 0 remains BLOCKED.

### 11. COMPLETION REPORT

At the end, provide:

- Summary of implementation.
- All changed files.
- Database migration details.
- Security decisions.
- New and existing test results.
- Lint and build results.
- Outstanding issues.
- Explicit Gate 0 status: PASSED or BLOCKED.

**Do not begin Phase 1 until Gate 0 has passed.**

### FINAL INSTRUCTION

Implement Phase 0 in the existing JARVIS project now. Prioritise security, correctness, persistence and verifiable behaviour over visual polish. Do not simulate completion, skip acceptance criteria or weaken security to make tests pass.