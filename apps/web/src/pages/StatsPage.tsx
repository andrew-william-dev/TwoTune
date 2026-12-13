import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  Flame,
  HeartHandshake,
  Lock,
  Music,
  Sparkles,
  Trophy,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { StatsRange, StatsResponseDto } from '@twotune/shared';
import { UserAvatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/utils';

export function StatsPage() {
  const [range, setRange] = useState<StatsRange>('month');

  const query = useQuery({
    queryKey: ['stats', range],
    queryFn: () => apiFetch<StatsResponseDto>(`/api/stats?range=${range}`),
  });

  const stats = query.data;
  const members = stats?.memberComparison ?? [];
  const totalMemberShares = members.reduce((sum, m) => sum + m.sharesCount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">
            Clubhouse Stats & Awards
          </h1>
          <p className="mt-1 text-sm text-[#A1A1B5]">
            100% real data from the tracks, reactions, and collections you two have shared.
          </p>
        </div>

        <div className="flex rounded-full border border-white/10 bg-[#14141F] p-1">
          {(
            [
              { id: 'week', label: 'This week' },
              { id: 'month', label: 'This month' },
              { id: 'all', label: 'All time' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRange(item.id)}
              className={cn(
                'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                range === item.id
                  ? 'bg-violet-600 text-white shadow'
                  : 'text-[#A1A1B5] hover:text-white',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {query.isLoading && (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full" />
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        </div>
      )}

      {query.isError && (
        <Card className="p-6 text-center">
          <p className="text-sm text-red-200">Could not calculate statistics.</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => void query.refetch()}
          >
            Retry
          </Button>
        </Card>
      )}

      {stats && (
        <>
          {/* Hero Scoreboard */}
          <Card className="overflow-hidden bg-gradient-to-br from-[#171528] via-[#13131D] to-[#1D1320] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-violet-400" />
                <h2 className="font-display text-lg font-bold">
                  Who’s Running the Aux?
                </h2>
              </div>
              <div className="flex gap-3 text-xs text-[#A1A1B5] tabular-nums">
                <span>{stats.totals.totalShares} shares</span>
                <span>·</span>
                <span>{stats.totals.totalReactions} reactions</span>
                <span>·</span>
                <span>{stats.totals.totalComments} comments</span>
              </div>
            </div>

            {stats.totals.totalShares === 0 ? (
              <p className="mt-4 text-sm text-[#A1A1B5]">
                No songs shared in this window yet — drop a track to kick off the scoreboard!
              </p>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="flex h-4 w-full overflow-hidden rounded-full bg-white/8">
                  {members.map((m, idx) => {
                    const pct =
                      totalMemberShares > 0
                        ? Math.round((m.sharesCount / totalMemberShares) * 100)
                        : 50;
                    return (
                      <div
                        key={m.userId}
                        style={{ width: `${pct}%` }}
                        className={cn(
                          'h-full transition-all duration-500',
                          idx === 0 ? 'bg-violet-500' : 'bg-pink-500',
                        )}
                      />
                    );
                  })}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {members.map((m, idx) => (
                    <div
                      key={m.userId}
                      className="flex items-center justify-between rounded-2xl border border-white/8 bg-black/25 p-3.5"
                    >
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          displayName={m.displayName}
                          avatarColor={m.avatarColor}
                        />
                        <div>
                          <p className="text-sm font-bold">{m.displayName}</p>
                          <p className="text-xs text-[#A1A1B5]">
                            {m.reactionsReceived} reactions earned · {m.commentsWritten} replies
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <span
                          className={cn(
                            'font-display text-2xl font-extrabold tabular-nums',
                            idx === 0 ? 'text-violet-300' : 'text-pink-300',
                          )}
                        >
                          {m.sharesCount}
                        </span>
                        <span className="block text-[10px] uppercase tracking-wider text-[#7D7D94]">
                          tracks
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Charts & Top Artists Row */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Sharing Rhythm by Day</CardTitle>
                <CardDescription>
                  Which days of the week you two drop the most music.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stats.activityByWeekday}>
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                      <XAxis dataKey="day" stroke="#A1A1B5" fontSize={12} tickLine={false} />
                      <YAxis
                        stroke="#A1A1B5"
                        fontSize={12}
                        tickLine={false}
                        allowDecimals={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#1B1B28',
                          borderColor: 'rgba(255,255,255,0.12)',
                          borderRadius: '12px',
                          color: '#F4F4F8',
                        }}
                      />
                      <Bar dataKey="shares" fill="#8B5CF6" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Most Shared Artists</CardTitle>
                <CardDescription>
                  Artists dominating your clubhouse timeline.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {stats.topArtists.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[#7D7D94]">
                    Share a few tracks to see your top artists.
                  </p>
                ) : (
                  stats.topArtists.map((artist, idx) => {
                    const maxCount = stats.topArtists[0]?.count ?? 1;
                    const widthPct = Math.max(12, Math.round((artist.count / maxCount) * 100));
                    return (
                      <div key={artist.artistName} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium">
                            {idx + 1}. {artist.artistName}
                          </span>
                          <span className="tabular-nums text-[#A1A1B5]">
                            {artist.count} {artist.count === 1 ? 'share' : 'shares'}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-white/6">
                          <div
                            style={{ width: `${widthPct}%` }}
                            className="h-full rounded-full bg-gradient-to-r from-violet-500 to-pink-500"
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </div>

          {/* Taste Overlap & Reaction Magnets */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <HeartHandshake className="h-4 w-4 text-pink-400" />
                  Taste Overlap
                </CardTitle>
                <CardDescription>
                  Artists both of you have shared inside TwoTune.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {stats.artistOverlap.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#7D7D94]">
                    No shared artists in common yet in this range.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {stats.artistOverlap.map((item) => (
                      <Badge key={item.artistName} variant="pink" className="px-3 py-1">
                        {item.artistName}
                      </Badge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Flame className="h-4 w-4 text-amber-400" />
                  Most Reacted Recommendations
                </CardTitle>
                <CardDescription>
                  Shares that got the biggest reaction from the room.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {stats.topReactedShares.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#7D7D94]">
                    React to each other’s shares to crown top recommendations.
                  </p>
                ) : (
                  stats.topReactedShares.map((s) => (
                    <Link
                      key={s.id}
                      to={`/shares/${s.id}`}
                      className="flex items-center gap-3 rounded-xl border border-white/8 bg-[#0F0F17] p-2.5 hover:border-violet-500/40"
                    >
                      {s.track.artworkUrl ? (
                        <img
                          src={s.track.artworkUrl}
                          alt=""
                          className="h-11 w-11 rounded-lg object-cover"
                        />
                      ) : (
                        <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/8">
                          <Music className="h-4 w-4 text-[#A1A1B5]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{s.track.title}</p>
                        <p className="truncate text-xs text-[#A1A1B5]">
                          by {s.sharedBy.displayName} ·{' '}
                          {s.reactions.map((r) => `${r.emoji} ${r.count}`).join(' ')}
                        </p>
                      </div>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* Monthly Trend + Repeat Tracks + Top Collections */}
          <div className="grid gap-5 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Monthly Sharing Trend</CardTitle>
              </CardHeader>
              <CardContent>
                {stats.monthlyTrend.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[#7D7D94]">
                    Not enough monthly history yet.
                  </p>
                ) : (
                  <div className="h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={stats.monthlyTrend}>
                        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                        <XAxis dataKey="month" stroke="#A1A1B5" fontSize={12} tickLine={false} />
                        <YAxis stroke="#A1A1B5" fontSize={12} tickLine={false} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#1B1B28',
                            borderColor: 'rgba(255,255,255,0.12)',
                            borderRadius: '12px',
                            color: '#F4F4F8',
                          }}
                        />
                        <Bar dataKey="total" fill="#EC4899" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Top Collections</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {stats.topCollections.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#7D7D94]">
                    No collections created yet.
                  </p>
                ) : (
                  stats.topCollections.map((c) => (
                    <Link
                      key={c.id}
                      to={`/collections/${c.id}`}
                      className="flex items-center justify-between rounded-xl bg-[#0F0F17] px-3 py-2 text-xs hover:bg-[#1B1B28]"
                    >
                      <span className="truncate font-medium">
                        {c.emoji ?? '💿'} {c.title}
                      </span>
                      <span className="tabular-nums text-[#A1A1B5]">{c.itemCount}</span>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* Playful Achievements Shelf */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-violet-400" />
              <h2 className="font-display text-xl font-bold">Playful Achievements</h2>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {stats.achievements.map((ach) => (
                <Card
                  key={ach.id}
                  className={cn(
                    'p-4 transition-all',
                    ach.unlocked
                      ? 'border-violet-500/35 bg-gradient-to-br from-violet-500/12 to-pink-500/8'
                      : 'opacity-65',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'flex h-8 w-8 items-center justify-center rounded-xl',
                          ach.unlocked
                            ? 'bg-violet-500/25 text-violet-200'
                            : 'bg-white/8 text-[#7D7D94]',
                        )}
                      >
                        {ach.unlocked ? (
                          <Sparkles className="h-4 w-4" />
                        ) : (
                          <Lock className="h-4 w-4" />
                        )}
                      </span>
                      <div>
                        <h3 className="text-sm font-bold">{ach.title}</h3>
                        {ach.winnerDisplayName && (
                          <span className="text-[11px] font-semibold text-pink-300">
                            Awarded to {ach.winnerDisplayName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <p className="mt-2.5 text-xs text-[#A1A1B5]">{ach.description}</p>
                  <p className="mt-2 rounded-lg bg-black/25 px-2.5 py-1.5 text-[11px] font-medium text-[#D7D7E5]">
                    {ach.evidenceText}
                  </p>
                </Card>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
