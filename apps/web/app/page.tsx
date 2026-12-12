import Link from 'next/link';
import {
  ArrowRight, Bell, CalendarDays, Check, FolderKanban, GanttChartSquare,
  KanbanSquare, ListChecks, Search, ShieldCheck, Users, Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';

const FEATURES = [
  { icon: KanbanSquare, title: 'Boards, lists, calendars, timelines', body: 'Every project in the view your brain wants today — same tasks, everywhere, always in sync.' },
  { icon: Zap, title: 'Real-time by default', body: 'Task moves, comments and mentions land instantly for the whole team. No refresh, no stale screens.' },
  { icon: Users, title: 'Workspaces with real RBAC', body: 'Owners, admins, managers, members and viewers — permissions enforced on the server, not hidden in the UI.' },
  { icon: Bell, title: 'An inbox that respects you', body: 'Assignments, mentions and deadlines — nothing else. Granular notification preferences included.' },
  { icon: Search, title: '⌘K everything', body: 'Projects, tasks, people and comments in one instant search. Your whole workspace, one keystroke away.' },
  { icon: ShieldCheck, title: 'Secure by construction', body: 'Hashed tokens, tenant isolation, rate limiting, validated uploads and full audit activity.' },
];

const PLANS = [
  { name: 'Free', price: 0, blurb: 'For personal projects and tiny teams.', features: ['Up to 5 members', '3 active projects', 'Board, list & calendar views', '100 MB file storage'] },
  { name: 'Pro', price: 12, blurb: 'For teams that ship every week.', features: ['Up to 50 members', '100 active projects', 'Timeline view', '100 GB storage', 'Priority support'] },
  { name: 'Business', price: 25, blurb: 'For organizations at scale.', features: ['Unlimited members & projects', 'Audit log & SSO-ready controls', '1 TB storage', 'Advanced permissions'] },
];

function BoardPreview() {
  const cols = [
    { name: 'In progress', cards: [{ t: 'Design new onboarding', p: 'High', c: 'bg-amber-500/15 text-amber-700 dark:text-amber-300', label: 'design' }, { t: 'API rate limiting', p: 'Medium', c: 'bg-sky-500/15 text-sky-700 dark:text-sky-300', label: 'backend' }] },
    { name: 'In review', cards: [{ t: 'Fix checkout validation', p: 'Urgent', c: 'bg-rose-500/15 text-rose-700 dark:text-rose-300', label: 'bug' }] },
    { name: 'Done', cards: [{ t: 'Launch landing page v2', p: 'High', c: 'bg-amber-500/15 text-amber-700 dark:text-amber-300', label: 'design' }, { t: 'Set up CI pipeline', p: 'Medium', c: 'bg-sky-500/15 text-sky-700 dark:text-sky-300', label: 'backend' }] },
  ];
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-pop" aria-hidden="true">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <span className="flex size-6 items-center justify-center rounded-md bg-primary text-[11px] font-bold text-primary-foreground">W</span>
        <span className="text-sm font-semibold">Website Redesign</span>
        <span className="ml-auto hidden items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[11px] text-muted-foreground sm:flex">
          <Search className="size-3" /> Search… <kbd className="rounded border bg-background px-1">⌘K</kbd>
        </span>
      </div>
      <div className="grid gap-3 bg-muted/40 p-4 sm:grid-cols-3">
        {cols.map((col) => (
          <div key={col.name}>
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <span className="size-2 rounded-full bg-primary/70" /> {col.name}
              <span className="ml-auto rounded-full bg-muted px-1.5 text-[10px]">{col.cards.length}</span>
            </p>
            <div className="space-y-2">
              {col.cards.map((card) => (
                <div key={card.t} className="rounded-lg border bg-card p-3 shadow-card">
                  <p className="text-sm font-medium leading-snug">{card.t}</p>
                  <div className="mt-2 flex items-center gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${card.c}`}>{card.p}</span>
                    <span className="rounded-full border px-2 py-0.5 text-[10px]">{card.label}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary font-bold text-primary-foreground">N</span>
            <span className="text-[15px] font-semibold tracking-tight">Nexus</span>
          </Link>
          <nav className="ml-6 hidden items-center gap-5 text-sm text-muted-foreground md:flex" aria-label="Marketing">
            <a href="#features" className="hover:text-foreground">Features</a>
            <a href="#views" className="hover:text-foreground">Views</a>
            <a href="#pricing" className="hover:text-foreground">Pricing</a>
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <ThemeToggle />
            <Link href="/login"><Button variant="ghost" size="sm">Sign in</Button></Link>
            <Link href="/register"><Button size="sm">Get started <ArrowRight className="size-3.5" /></Button></Link>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pb-14 pt-16 text-center sm:px-6 sm:pt-24">
          <p className="mx-auto inline-flex items-center gap-1.5 rounded-full border bg-muted/60 px-3 py-1 text-xs font-medium text-muted-foreground">
            <span className="size-1.5 rounded-full bg-emerald-500" /> Now in public beta
          </p>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold leading-[1.1] tracking-tight sm:text-6xl">
            Project management that feels as fast as you think.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            Nexus brings projects, tasks, files and conversations into one calm workspace —
            with the polish of Linear and the approachability your whole team actually needs.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link href="/register"><Button size="lg">Start free <ArrowRight className="size-4" /></Button></Link>
            <Link href="/login"><Button size="lg" variant="outline">Sign in to demo workspace</Button></Link>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Free forever for small teams · No credit card required</p>

          <div className="mx-auto mt-12 max-w-4xl text-left">
            <BoardPreview />
          </div>
        </section>

        <section id="features" className="border-t bg-muted/30">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <h2 className="text-center text-3xl font-semibold tracking-tight">Everything your team needs, nothing it doesn’t</h2>
            <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">Progressive disclosure: simple on day one, powerful when you need it.</p>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f) => (
                <div key={f.title} className="rounded-xl border bg-card p-5 shadow-card">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><f.icon className="size-5" /></span>
                  <h3 className="mt-3 font-semibold">{f.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="views" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-3xl font-semibold tracking-tight">One backlog. Every perspective.</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: KanbanSquare, name: 'Board', body: 'Drag tasks between Backlog, Todo, In Progress, In Review and Done.' },
              { icon: ListChecks, name: 'List', body: 'A sortable, filterable table with status, priority, assignees and due dates.' },
              { icon: CalendarDays, name: 'Calendar', body: 'See deadlines land on real days. Spot crunch weeks before they happen.' },
              { icon: GanttChartSquare, name: 'Timeline', body: 'Plan start-to-deadline spans and keep milestones honest.' },
            ].map((v) => (
              <div key={v.name} className="rounded-xl border p-5">
                <v.icon className="size-6 text-primary" />
                <h3 className="mt-3 font-semibold">{v.name} view</h3>
                <p className="mt-1 text-sm text-muted-foreground">{v.body}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
            <FolderKanban className="size-4 text-primary" /> Plus a personal <span className="font-medium text-foreground">My Tasks</span> view and a dashboard computed from your real data — not decorative metrics.
          </p>
        </section>

        <section id="pricing" className="border-t bg-muted/30">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <h2 className="text-center text-3xl font-semibold tracking-tight">Simple, honest pricing</h2>
            <p className="mx-auto mt-3 max-w-lg text-center text-muted-foreground">Start free. Upgrade when your workspace outgrows the limits — enforced fairly, never by surprise lock-outs of your data.</p>
            <div className="mt-12 grid gap-4 md:grid-cols-3">
              {PLANS.map((plan) => (
                <div key={plan.name} className={`rounded-2xl border bg-card p-6 shadow-card ${plan.name === 'Pro' ? 'ring-2 ring-primary' : ''}`}>
                  <h3 className="font-semibold">{plan.name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{plan.blurb}</p>
                  <p className="mt-4"><span className="text-4xl font-semibold tracking-tight">${plan.price}</span>
                    <span className="text-sm text-muted-foreground"> / member / month</span></p>
                  <ul className="mt-5 space-y-2.5 text-sm">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-500" /> {f}</li>
                    ))}
                  </ul>
                  <Link href="/register" className="mt-6 block">
                    <Button className="w-full" variant={plan.name === 'Pro' ? 'default' : 'outline'}>
                      {plan.price === 0 ? 'Start free' : `Start with ${plan.name}`}
                    </Button>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-20 text-center sm:px-6">
          <h2 className="text-3xl font-semibold tracking-tight">Bring your next project home.</h2>
          <p className="mx-auto mt-3 max-w-md text-muted-foreground">Create a workspace in under a minute. Invite your team. Ship calmer.</p>
          <Link href="/register" className="mt-6 inline-block"><Button size="lg">Get started free <ArrowRight className="size-4" /></Button></Link>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-6 text-sm text-muted-foreground sm:px-6">
          <span className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-md bg-primary text-[11px] font-bold text-primary-foreground">N</span>
            Nexus © {new Date().getFullYear()}
          </span>
          <span className="ml-auto flex gap-4">
            <a href="#features" className="hover:text-foreground">Features</a>
            <a href="#pricing" className="hover:text-foreground">Pricing</a>
            <Link href="/login" className="hover:text-foreground">Sign in</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
