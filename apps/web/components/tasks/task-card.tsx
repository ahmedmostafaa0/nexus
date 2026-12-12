'use client';

import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CalendarClock, CheckSquare, MessageSquare, Paperclip } from 'lucide-react';
import type { Task } from '@/lib/types';
import { PriorityBadge, LabelBadge } from '@/components/ui/badge';
import { AvatarStack } from '@/components/ui/avatar';
import { cn, isOverdue } from '@/lib/utils';

export function TaskCard({ task, onOpen, draggable = true }: { task: Task; onOpen: (id: string) => void; draggable?: boolean }) {
  const sortable = useSortable({ id: task.id, disabled: !draggable });
  const overdue = isOverdue(task.dueDate, task.status);
  const style = draggable ? { transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition, opacity: sortable.isDragging ? 0.5 : 1 } : undefined;

  return (
    <div
      ref={draggable ? sortable.setNodeRef : undefined}
      style={style}
      {...(draggable ? sortable.attributes : {})}
      {...(draggable ? sortable.listeners : {})}
      className={cn(
        'rounded-lg border bg-card p-3 shadow-card touch-manipulation',
        draggable && 'cursor-grab active:cursor-grabbing hover:shadow-pop',
      )}
    >
      <button type="button" className="block w-full text-left" onClick={() => onOpen(task.id)} aria-label={`Open task ${task.title}`}>
        <p className="text-sm font-medium leading-snug">{task.title}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <PriorityBadge priority={task.priority} />
          {(task.labels ?? []).slice(0, 2).map((l) => <LabelBadge key={l.id} name={l.name} color={l.color} />)}
        </div>
        <div className="mt-2.5 flex items-center gap-3 text-[11px] text-muted-foreground">
          {task.dueDate && (
            <span className={cn('flex items-center gap-1', overdue && 'font-semibold text-destructive')}>
              <CalendarClock className="size-3" /> {new Date(task.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            </span>
          )}
          {(task._count?.comments ?? 0) > 0 && <span className="flex items-center gap-1"><MessageSquare className="size-3" /> {task._count!.comments}</span>}
          {(task._count?.attachments ?? 0) > 0 && <span className="flex items-center gap-1"><Paperclip className="size-3" /> {task._count!.attachments}</span>}
          {(task.subtasks?.length ?? 0) > 0 && (
            <span className="flex items-center gap-1">
              <CheckSquare className="size-3" /> {task.subtasks!.filter((s) => s.done).length}/{task.subtasks!.length}
            </span>
          )}
          <span className="ml-auto"><AvatarStack users={task.assignees ?? []} max={3} /></span>
        </div>
      </button>
    </div>
  );
}
