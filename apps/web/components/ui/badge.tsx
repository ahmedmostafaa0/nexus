import { cn } from '@/lib/utils';
import type { TaskPriority, TaskStatus } from '@/lib/types';

const priorityStyles: Record<TaskPriority, string> = {
  LOW: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20',
  MEDIUM: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20',
  HIGH: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
  URGENT: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25',
};

const statusStyles: Record<TaskStatus, string> = {
  BACKLOG: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20',
  TODO: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20',
  IN_PROGRESS: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20',
  IN_REVIEW: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20',
  DONE: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
};

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize', priorityStyles[priority])}>
      {priority.toLowerCase()}
    </span>
  );
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  const label = status.replace('_', ' ').toLowerCase();
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize', statusStyles[status])}>
      {label}
    </span>
  );
}

export function LabelBadge({ name, color }: { name: string; color: string }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium"
      style={{ borderColor: `${color}55`, backgroundColor: `${color}1f`, color }}
    >
      <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} />
      {name}
    </span>
  );
}
