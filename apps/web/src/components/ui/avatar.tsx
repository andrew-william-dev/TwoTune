import { cn, getAvatarClasses, getInitials } from '@/lib/utils';

export function UserAvatar({
  displayName,
  avatarColor,
  size = 'md',
  className,
}: {
  displayName: string;
  avatarColor: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const sizes = {
    sm: 'h-7 w-7 text-[11px]',
    md: 'h-9 w-9 text-xs',
    lg: 'h-12 w-12 text-sm',
  };

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full border font-semibold select-none',
        sizes[size],
        getAvatarClasses(avatarColor),
        className,
      )}
      aria-label={displayName}
    >
      {getInitials(displayName)}
    </span>
  );
}
