import { cn, initials, avatarColor } from '@/lib/utils';

export function Avatar({ name, url, size = 'sm', className }: { name: string; url?: string | null; size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }) {
  const sizes = { xs: 'size-5 text-[9px]', sm: 'size-7 text-[11px]', md: 'size-9 text-xs', lg: 'size-12 text-base' };
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={url} alt={name} className={cn('rounded-full object-cover', sizes[size], className)} />
    );
  }
  return (
    <span
      title={name}
      className={cn('inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white', avatarColor(name), sizes[size], className)}
    >
      {initials(name)}
    </span>
  );
}

export function AvatarStack({ users, max = 4 }: { users: { id: string; name: string; avatarUrl?: string | null }[]; max?: number }) {
  if (!users.length) return null;
  return (
    <span className="flex -space-x-1.5">
      {users.slice(0, max).map((u) => (
        <span key={u.id} className="ring-2 ring-card rounded-full"><Avatar name={u.name} url={u.avatarUrl} size="sm" /></span>
      ))}
      {users.length > max && (
        <span className="inline-flex size-7 items-center justify-center rounded-full bg-muted text-[10px] font-medium ring-2 ring-card">
          +{users.length - max}
        </span>
      )}
    </span>
  );
}
