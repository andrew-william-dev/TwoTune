import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { AvatarColor } from '@twotune/shared';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 45) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const AVATAR_COLOR_MAP: Record<AvatarColor, string> = {
  purple: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
  pink: 'bg-pink-500/20 text-pink-300 border-pink-500/40',
  green: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  indigo: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  amber: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  cyan: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
};

export function getAvatarClasses(color: AvatarColor | string): string {
  return AVATAR_COLOR_MAP[color as AvatarColor] ?? AVATAR_COLOR_MAP.purple;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}
