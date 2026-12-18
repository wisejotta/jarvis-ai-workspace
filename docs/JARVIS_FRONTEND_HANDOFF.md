# JARVIS frontend handoff

The reusable JARVIS orchestration core is available under
`src/lib/jarvis/`. It was synced from the existing `JARVIS-AIOS-repo` without
replacing this Lovable project's TanStack Start setup, Supabase integration,
or database files.

## Current boundary

The source workspace's API handlers use Next.js route handlers, while this
project uses TanStack Start. Those handlers were intentionally not copied
into the app: they will not become working endpoints merely by placing them
in this repository. The frontend and orchestration core still need a
TanStack-compatible server-side integration.

The current home route is a placeholder, and no UI currently invokes the
JARVIS Commander. Keep database access, provider credentials, and
side-effecting tool execution on the server. Do not import server-only JARVIS
modules into browser components.

## Suggested integration sequence

1. Build the responsive dashboard and objective-submission experience in
   `src/routes/`, using the existing Lovable auth and Supabase client.
2. Add server-side TanStack handlers for authenticated objective creation,
   activity, approvals, and agent status. Keep tenant identity derived from
   the authenticated session, not request-supplied organization or user IDs.
3. Before wiring project-backed context, have Lovable add or confirm a
   tenant-scoped projects data source with repository URL, deployment URL,
   and environment fields. Do not edit `drizzle/` or database migrations
   directly; follow this repository's Lovable database workflow.
4. Inject a server-side project loader into `seedContextRegistry`. The
   resolver already rejects invalid or cross-organization project IDs,
   treats unset fields as missing, and strips URL credentials, query strings,
   and fragments before values reach planner context.
5. Keep critical/high-risk actions behind the existing approval and audit
   flow. Context resolution informs planning; it does not authorize or
   execute tools.

The core modules preserve the source workspace's behavior, but the live
frontend/server integration and database wiring still need to be implemented
and tested in this TanStack application.
