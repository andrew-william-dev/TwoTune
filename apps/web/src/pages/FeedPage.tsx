import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  Disc3,
  FolderHeart,
  Plus,
  RefreshCw,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type {
  CollectionSummaryDto,
  FeedFilter,
  FeedItemDto,
  StatsResponseDto,
} from '@twotune/shared';
import { ShareCard } from '@/components/feed/ShareCard';
import { UserAvatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import { cn, formatRelativeTime } from '@/lib/utils';

export function FeedPage({
  onOpenQuickShare,
}: {
  onOpenQuickShare: () => void;
}) {
  const [filter, setFilter] = useState<FeedFilter>('all');

  const feedQuery = useInfiniteQuery({
    queryKey: ['feed', filter],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ filter, limit: '20' });
      if (pageParam) params.set('cursor', pageParam);
      return apiFetch<{ items: FeedItemDto[]; nextCursor: string | null }>(
        `/api/feed?${params.toString()}`,
      );
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const weekStatsQuery = useQuery({
    queryKey: ['stats', 'week'],
    queryFn: () => apiFetch<StatsResponseDto>('/api/stats?range=week'),
  });

  const collectionsQuery = useQuery({
    queryKey: ['collections'],
    queryFn: () =>
      apiFetch<{ collections: CollectionSummaryDto[] }>('/api/collections'),
  });

  const items = feedQuery.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-5">
        {/* Quick Share Bar */}
        <button
          type="button"
          onClick={onOpenQuickShare}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/10 bg-gradient-to-r from-[#171726] to-[#1A1424] px-4 py-3.5 text-left transition-all hover:border-violet-500/40 cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300">
              <Sparkles className="h-5 w-5" />
            </span>
            <span className="truncate text-sm text-[#C4C4D6]">
              Got a track stuck in your head? Drop it here...
            </span>
          </div>
          <span className="shrink-0 rounded-full bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white">
            <Plus className="mr-1 inline h-3.5 w-3.5" />
            Share
          </span>
        </button>

        {/* Filter Pills */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex gap-1.5">
            {(
              [
                { id: 'all', label: 'All Activity' },
                { id: 'shares', label: 'Songs' },
                { id: 'collections', label: 'Collections' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={cn(
                  'rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  filter === tab.id
                    ? 'border-violet-500/50 bg-violet-500/20 text-violet-200'
                    : 'border-white/8 bg-[#14141F] text-[#A1A1B5] hover:text-white',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => void feedQuery.refetch()}
            disabled={feedQuery.isFetching}
            aria-label="Refresh feed"
          >
            <RefreshCw
              className={cn('h-3.5 w-3.5', feedQuery.isFetching && 'animate-spin')}
            />
          </Button>
        </div>

        {/* Loading State */}
        {feedQuery.isLoading && (
          <div className="space-y-4">
            <Skeleton className="h-52 w-full rounded-2xl" />
            <Skeleton className="h-52 w-full rounded-2xl" />
          </div>
        )}

        {/* Error State */}
        {feedQuery.isError && (
          <Card className="p-6 text-center">
            <p className="text-sm font-medium text-red-200">
              Could not load your shared music feed.
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void feedQuery.refetch()}
            >
              Try Again
            </Button>
          </Card>
        )}

        {/* Empty State */}
        {!feedQuery.isLoading && !feedQuery.isError && items.length === 0 && (
          <Card className="border-dashed border-white/14 p-8 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/20 to-pink-500/20 text-violet-300">
              <Disc3 className="h-7 w-7" />
            </div>
            <h2 className="font-display text-xl font-bold">
              Your clubhouse is quiet
            </h2>
            <p className="mx-auto mt-1.5 max-w-sm text-sm text-[#A1A1B5]">
              {filter === 'all'
                ? 'Drop the very first track to kick off your shared music timeline.'
                : 'No activity in this filter yet — try switching back to All Activity.'}
            </p>
            <Button className="mt-5" onClick={onOpenQuickShare}>
              <Plus className="h-4 w-4" />
              Share Your First Song
            </Button>
          </Card>
        )}

        {/* Feed Stream */}
        <div className="space-y-4">
          {items.map((item) => {
            if (item.activityType === 'share') {
              return <ShareCard key={item.id} share={item.share} />;
            }
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/8 bg-[#11111A] px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserAvatar
                    displayName={item.actor.displayName}
                    avatarColor={item.actor.avatarColor}
                    size="sm"
                  />
                  <p className="truncate text-[#C4C4D6]">
                    <span className="font-semibold text-white">
                      {item.actor.displayName}
                    </span>{' '}
                    saved{' '}
                    <Link
                      to={`/shares/${item.shareId}`}
                      className="font-semibold text-violet-300 hover:underline"
                    >
                      {item.track.title}
                    </Link>{' '}
                    to{' '}
                    <Link
                      to={`/collections/${item.collection.id}`}
                      className="font-semibold text-pink-300 hover:underline"
                    >
                      {item.collection.emoji ? `${item.collection.emoji} ` : ''}
                      {item.collection.title}
                    </Link>
                  </p>
                </div>
                <span className="text-[#7D7D94]">
                  {formatRelativeTime(item.createdAt)}
                </span>
              </div>
            );
          })}
        </div>

        {feedQuery.hasNextPage && (
          <div className="flex justify-center pt-2">
            <Button
              variant="secondary"
              onClick={() => void feedQuery.fetchNextPage()}
              disabled={feedQuery.isFetchingNextPage}
            >
              {feedQuery.isFetchingNextPage ? 'Loading more...' : 'Load Older Activity'}
            </Button>
          </div>
        )}
      </div>

      {/* Desktop Contextual Panel */}
      <aside className="hidden space-y-5 xl:block">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <Trophy className="h-4 w-4 text-violet-400" />
                This Week Between Us
              </CardTitle>
              <Link to="/stats" className="text-xs text-violet-400 hover:underline">
                Full stats
              </Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {weekStatsQuery.data ? (
              <>
                {weekStatsQuery.data.memberComparison.map((m) => (
                  <div
                    key={m.userId}
                    className="flex items-center justify-between rounded-xl bg-[#0F0F17] px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <UserAvatar
                        displayName={m.displayName}
                        avatarColor={m.avatarColor}
                        size="sm"
                      />
                      <span className="text-xs font-semibold">{m.displayName}</span>
                    </div>
                    <span className="tabular-nums text-xs text-[#A1A1B5]">
                      <strong className="text-white">{m.sharesCount}</strong> shared
                    </span>
                  </div>
                ))}
                <p className="text-[11px] text-[#7D7D94]">
                  {weekStatsQuery.data.totals.totalReactions} reactions ·{' '}
                  {weekStatsQuery.data.totals.totalComments} comments this week
                </p>
              </>
            ) : (
              <Skeleton className="h-24 w-full" />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <FolderHeart className="h-4 w-4 text-pink-400" />
                Collections
              </CardTitle>
              <Link to="/collections" className="text-xs text-violet-400 hover:underline">
                View all
              </Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {(collectionsQuery.data?.collections ?? []).slice(0, 4).map((col) => (
              <Link
                key={col.id}
                to={`/collections/${col.id}`}
                className="flex items-center justify-between rounded-xl bg-[#0F0F17] px-3 py-2 text-xs hover:bg-[#1B1B28]"
              >
                <span className="truncate font-medium">
                  {col.emoji ?? '💿'} {col.title}
                </span>
                <span className="tabular-nums text-[#A1A1B5]">{col.itemCount}</span>
              </Link>
            ))}
            {(collectionsQuery.data?.collections.length ?? 0) === 0 && (
              <p className="text-xs text-[#7D7D94]">
                No collections yet. Create one to group your favorite finds.
              </p>
            )}
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
