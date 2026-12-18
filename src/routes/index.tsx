import {
  ArrowDown,
  ArrowRight,
  Activity,
  Check,
  Circle,
  GitBranch,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "JARVIS AIOS — Your AI operations, in control" },
      {
        name: "description",
        content:
          "A clear command center for planning, approvals, and accountable AI operations.",
      },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="min-h-screen overflow-hidden bg-[#080b12] text-white">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[34rem] bg-[radial-gradient(ellipse_at_50%_-20%,rgba(54,116,255,0.22),transparent_65%)]" />

      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <header className="flex h-20 items-center justify-between border-b border-white/10">
          <a href="#top" className="flex items-center gap-3" aria-label="JARVIS AIOS home">
            <span className="flex size-10 items-center justify-center rounded-xl border border-cyan-300/20 bg-cyan-300/10 text-cyan-200">
              <Sparkles aria-hidden="true" size={19} />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold tracking-[0.18em]">JARVIS</span>
              <span className="block text-[10px] tracking-[0.22em] text-white/45">AI OPERATING SYSTEM</span>
            </span>
          </a>
          <a
            href="#readiness"
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white/70 transition hover:border-cyan-300/30 hover:text-white"
          >
            <span className="size-1.5 rounded-full bg-amber-300" />
            Workspace preview
          </a>
        </header>

        <section id="top" className="grid gap-14 pb-20 pt-16 sm:pt-24 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:pb-28">
          <div>
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-cyan-200/15 bg-cyan-200/[0.06] px-3 py-1.5 text-xs text-cyan-100/80">
              <span className="size-1.5 animate-pulse rounded-full bg-cyan-300" />
              A more deliberate way to work with AI
            </div>
            <h1 className="max-w-3xl text-4xl font-semibold leading-[1.08] tracking-[-0.045em] sm:text-6xl lg:text-7xl">
              Your AI operations,
              <span className="mt-2 block bg-gradient-to-r from-cyan-200 via-blue-300 to-violet-300 bg-clip-text text-transparent">
                in control.
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-white/60 sm:text-lg sm:leading-8">
              JARVIS turns goals into coordinated work—with clear plans, human
              approval for sensitive actions, and an audit trail you can trust.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <a
                href="#platform"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-cyan-200 px-5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-100"
              >
                Explore the platform
                <ArrowRight aria-hidden="true" size={16} />
              </a>
              <a
                href="#readiness"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 px-5 text-sm font-medium text-white/80 transition hover:border-white/30 hover:bg-white/[0.04]"
              >
                Check workspace readiness
              </a>
            </div>
            <div className="mt-10 flex items-center gap-3 text-xs text-white/45">
              <ShieldCheck aria-hidden="true" className="text-cyan-200/80" size={16} />
              High-risk actions stay approval-gated by design.
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-xl">
            <div className="absolute -inset-5 rounded-[2rem] bg-blue-500/10 blur-3xl" />
            <div className="relative rounded-3xl border border-white/10 bg-[#0d121d]/90 p-4 shadow-2xl shadow-black/30 backdrop-blur sm:p-6">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
                <div>
                  <p className="text-sm font-medium">Objective flow</p>
                  <p className="mt-1 text-xs text-white/40">How JARVIS is designed to work</p>
                </div>
                <span className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] uppercase tracking-[0.15em] text-white/45">
                  Preview
                </span>
              </div>

              <div className="space-y-3 py-5">
                <FlowStep
                  number="01"
                  title="Describe the outcome"
                  detail="A goal becomes a structured objective"
                  icon={<Sparkles aria-hidden="true" size={16} />}
                  complete
                />
                <div className="ml-6 h-4 border-l border-dashed border-white/15" />
                <FlowStep
                  number="02"
                  title="Plan with context"
                  detail="Specialists and capabilities are matched"
                  icon={<GitBranch aria-hidden="true" size={16} />}
                  complete
                />
                <div className="ml-6 h-4 border-l border-dashed border-white/15" />
                <FlowStep
                  number="03"
                  title="Approve sensitive actions"
                  detail="Human oversight remains in the loop"
                  icon={<ShieldCheck aria-hidden="true" size={16} />}
                />
              </div>

              <div className="flex items-center justify-between rounded-xl border border-amber-200/10 bg-amber-100/[0.04] px-4 py-3">
                <div className="flex items-center gap-3">
                  <Circle aria-hidden="true" className="fill-amber-300 text-amber-300" size={9} />
                  <div>
                    <p className="text-xs font-medium text-white/80">Live execution</p>
                    <p className="mt-0.5 text-[11px] text-white/40">Server integration not connected yet</p>
                  </div>
                </div>
                <span className="text-[10px] uppercase tracking-[0.14em] text-amber-200/70">Setup needed</span>
              </div>
            </div>
          </div>
        </section>

        <section id="platform" className="border-t border-white/10 py-16 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-[0.22em] text-cyan-200/70">One system, clear boundaries</p>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
              Built to coordinate. Designed to stay accountable.
            </h2>
            <p className="mt-4 text-sm leading-6 text-white/55 sm:text-base">
              The JARVIS core is present in this workspace. These are the
              foundations the frontend can grow around—not claims that live
              services are already configured.
            </p>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            <FeatureCard
              icon={<GitBranch aria-hidden="true" size={18} />}
              eyebrow="Planning"
              title="Goals become coordinated work"
              description="Capability matching, specialist planning, and dependency-aware task execution live in the JARVIS core."
              tone="cyan"
            />
            <FeatureCard
              icon={<ShieldCheck aria-hidden="true" size={18} />}
              eyebrow="Governance"
              title="Keep people in the loop"
              description="Risk-aware approvals and organization controls are designed to remain authoritative before tools run."
              tone="violet"
            />
            <FeatureCard
              icon={<Activity aria-hidden="true" size={18} />}
              eyebrow="Observability"
              title="Make actions explainable"
              description="Audit events and verification checks provide a foundation for a trustworthy operations view."
              tone="blue"
            />
          </div>
        </section>

        <section id="readiness" className="pb-20 sm:pb-24">
          <div className="grid gap-8 rounded-3xl border border-white/10 bg-white/[0.025] p-6 sm:p-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-white/40">Workspace readiness</p>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight">The foundation is here. Connect the runtime next.</h2>
              <p className="mt-3 text-sm leading-6 text-white/50">
                This page is a frontend starting point. Objective submission
                and live operations should be enabled after authenticated
                server functions are wired to the JARVIS Commander.
              </p>
              <a href="#top" className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-cyan-200 hover:text-cyan-100">
                Back to top <ArrowDown aria-hidden="true" className="rotate-180" size={15} />
              </a>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <ReadinessItem label="Lovable UI workspace" status="Connected" connected />
              <ReadinessItem label="JARVIS orchestration core" status="Synced" connected />
              <ReadinessItem label="Authenticated server functions" status="Not wired" />
              <ReadinessItem label="Live tool execution" status="Not enabled" />
            </div>
          </div>
        </section>

        <footer className="flex flex-col gap-3 border-t border-white/10 py-6 text-xs text-white/35 sm:flex-row sm:items-center sm:justify-between">
          <span>JARVIS AIOS · Built for deliberate, accountable automation.</span>
          <span>Preview workspace · Live actions are not enabled.</span>
        </footer>
      </div>
    </main>
  );
}

function FlowStep({
  number,
  title,
  detail,
  icon,
  complete = false,
}: {
  number: string;
  title: string;
  detail: string;
  icon: ReactNode;
  complete?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 sm:gap-4 sm:p-4">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-cyan-100/80">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[10px] tracking-wider text-white/30">{number}</span>
          <p className="truncate text-sm font-medium text-white/90">{title}</p>
        </div>
        <p className="mt-1 truncate text-xs text-white/45">{detail}</p>
      </div>
      {complete ? (
        <Check aria-label="Core available" className="shrink-0 text-emerald-300" size={16} />
      ) : (
        <span className="size-2 shrink-0 rounded-full bg-amber-300/80" aria-label="Integration pending" />
      )}
    </div>
  );
}

function FeatureCard({
  icon,
  eyebrow,
  title,
  description,
  tone,
}: {
  icon: ReactNode;
  eyebrow: string;
  title: string;
  description: string;
  tone: "cyan" | "violet" | "blue";
}) {
  const toneClass = {
    cyan: "border-cyan-200/15 bg-cyan-200/[0.07] text-cyan-100",
    violet: "border-violet-200/15 bg-violet-200/[0.07] text-violet-100",
    blue: "border-blue-200/15 bg-blue-200/[0.07] text-blue-100",
  }[tone];

  return (
    <article className="rounded-2xl border border-white/10 bg-white/[0.025] p-5 transition hover:-translate-y-0.5 hover:border-white/20 sm:p-6">
      <span className={`inline-flex size-10 items-center justify-center rounded-xl border ${toneClass}`}>{icon}</span>
      <p className="mt-5 text-[10px] font-medium uppercase tracking-[0.2em] text-white/40">{eyebrow}</p>
      <h3 className="mt-2 text-lg font-semibold">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-white/50">{description}</p>
    </article>
  );
}

function ReadinessItem({
  label,
  status,
  connected = false,
}: {
  label: string;
  status: string;
  connected?: boolean;
}) {
  return (
    <div className="flex min-h-[4.25rem] items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-black/10 px-4 py-3">
      <span className="text-sm text-white/65">{label}</span>
      <span className={`shrink-0 text-xs ${connected ? "text-emerald-200/80" : "text-amber-200/80"}`}>
        {status}
      </span>
    </div>
  );
}
