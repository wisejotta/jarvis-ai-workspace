# JARVIS web access layer

The Lovable web app uses TanStack Start, React and TypeScript with Lovable Cloud, rather than the unsupported Next.js/.NET deployment combination. It adapts the demo planner, runtime, approval engine and tool registry from wisejotta/JARVIS-AIOS-repo at commit 6775fbd. It does not rewrite or push to that repository.

The imported core lives under src/lib/jarvis. Hosted filesystem tools and real vendor adapters are not included. All demo results remain flagged simulated. Runtime state is per-request; objectives, tasks, approval checkpoints and audit records persist in Lovable Cloud, scoped by organization_id.

The GitHub connection belongs to the workspace. Approved users can inspect only the fixed JARVIS repository; it is not per-user GitHub access. The gateway key never reaches a browser.

Every account begins pending. Owner bootstrap is a separate, verified operation. Access roles remain in user_roles, and server functions verify approval and role before privileged writes. This is a JARVIS proof of concept, not the WiseWorks Platform system of record; platform identity and governance APIs remain future integration work.
