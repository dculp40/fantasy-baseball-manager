"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertTriangle,
  Target,
  Ban,
  TrendingUp,
  TrendingDown,
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";

interface Category {
  stat_id: number;
  name: string;
}

interface WeeklyRank {
  week: number;
  ranks: {
    stat_id: number;
    category_name: string;
    rank: number;
    value: number;
    total_teams: number;
  }[];
}

export interface CategoryAverage {
  stat_id: number;
  category_name: string;
  avg_rank: number;
  avg_value: number;
  sort_order: string;
  total_teams: number;
  weeks_in_top: number;
  weeks_in_bottom: number;
  total_weeks: number;
}

interface CategoryTrendsProps {
  leagueKey: string | null;
  teamKey: string | null;
  onDataLoaded?: (data: {
    categoryAverages: CategoryAverage[];
    dayOfWeek: number;
  }) => void;
}

// Distinct colors for chart lines
const CHART_COLORS = [
  "#2563eb", // blue
  "#dc2626", // red
  "#16a34a", // green
  "#d97706", // amber
  "#9333ea", // purple
  "#0891b2", // cyan
  "#e11d48", // rose
  "#65a30d", // lime
  "#c026d3", // fuchsia
  "#f97316", // orange
  "#6366f1", // indigo
  "#14b8a6", // teal
  "#a3a3a3", // gray
  "#84cc16", // yellow-green
];

export default function CategoryTrends({
  leagueKey,
  teamKey,
  onDataLoaded,
}: CategoryTrendsProps) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [weeklyRanks, setWeeklyRanks] = useState<WeeklyRank[]>([]);
  const [categoryAverages, setCategoryAverages] = useState<CategoryAverage[]>(
    [],
  );
  const [puntCandidates, setPuntCandidates] = useState<CategoryAverage[]>([]);
  const [targetCategories, setTargetCategories] = useState<CategoryAverage[]>(
    [],
  );
  const [totalTeams, setTotalTeams] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visibleCats, setVisibleCats] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!leagueKey || !teamKey) return;

    async function fetchTrends() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/yahoo/category-trends?leagueKey=${encodeURIComponent(leagueKey!)}&teamKey=${encodeURIComponent(teamKey!)}`,
        );
        if (!res.ok) throw new Error("Failed to fetch category trends");
        const data = await res.json();
        setCategories(data.categories || []);
        setWeeklyRanks(data.weekly_ranks || []);
        setCategoryAverages(data.category_averages || []);
        setPuntCandidates(data.punt_candidates || []);
        setTargetCategories(data.target_categories || []);

        // Show all categories by default
        const allIds = new Set<number>(
          (data.categories || []).map((c: Category) => c.stat_id),
        );
        setVisibleCats(allIds);

        // Get total teams from first available data
        if (
          data.weekly_ranks?.length > 0 &&
          data.weekly_ranks[0].ranks?.length > 0
        ) {
          setTotalTeams(data.weekly_ranks[0].ranks[0].total_teams);
        }

        // Notify parent with season averages for the main table
        onDataLoaded?.({
          categoryAverages: data.category_averages || [],
          dayOfWeek: data.day_of_week || 1,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    }

    fetchTrends();
  }, [leagueKey, teamKey, onDataLoaded]);

  function toggleCategory(statId: number) {
    setVisibleCats((prev) => {
      const next = new Set(prev);
      if (next.has(statId)) {
        next.delete(statId);
      } else {
        next.add(statId);
      }
      return next;
    });
  }

  if (!leagueKey || !teamKey) return null;

  if (loading) {
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-64" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-64 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>Error</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  if (weeklyRanks.length === 0) return null;

  // Transform data for Recharts: each data point is a week with rank per category
  const chartData = weeklyRanks.map((wr) => {
    const point: Record<string, number> = { week: wr.week };
    for (const r of wr.ranks) {
      point[`cat_${r.stat_id}`] = r.rank;
    }
    return point;
  });

  const topThird = Math.ceil(totalTeams / 3);
  const bottomThird = Math.ceil((totalTeams * 2) / 3);

  return (
    <div className="space-y-4">
      {/* Punt / Target Advisor */}
      {(targetCategories.length > 0 || puntCandidates.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {targetCategories.length > 0 && (
            <Card className="border-green-500/30 bg-green-50/50 dark:bg-green-950/10">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base text-green-700 dark:text-green-400">
                  <Target className="h-4 w-4" />
                  Your Strengths
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-xs text-muted-foreground mb-3">
                  Categories where you rank in the top third most weeks. Protect
                  these — they win you matchups.
                </p>
                {targetCategories.map((cat) => (
                  <div
                    key={cat.stat_id}
                    className="flex items-center justify-between rounded-lg bg-white/60 dark:bg-white/5 p-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <TrendingUp className="h-3.5 w-3.5 text-green-600" />
                      <span className="font-medium text-sm">
                        {cat.category_name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="font-mono text-xs">
                        Avg {cat.avg_rank}/{cat.total_teams}
                      </Badge>
                      <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300 text-xs">
                        Top {cat.weeks_in_top}/{cat.total_weeks} wks
                      </Badge>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {puntCandidates.length > 0 && (
            <Card className="border-red-500/30 bg-red-50/50 dark:bg-red-950/10">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base text-red-700 dark:text-red-400">
                  <Ban className="h-4 w-4" />
                  Punt Candidates
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-xs text-muted-foreground mb-3">
                  Categories where you consistently rank bottom third. Consider
                  punting these and trading for strengths.
                </p>
                {puntCandidates.map((cat) => (
                  <div
                    key={cat.stat_id}
                    className="flex items-center justify-between rounded-lg bg-white/60 dark:bg-white/5 p-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <TrendingDown className="h-3.5 w-3.5 text-red-600" />
                      <span className="font-medium text-sm">
                        {cat.category_name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="font-mono text-xs">
                        Avg {cat.avg_rank}/{cat.total_teams}
                      </Badge>
                      <Badge className="bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300 text-xs">
                        Bottom {cat.weeks_in_bottom}/{cat.total_weeks} wks
                      </Badge>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Category Trend Chart */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg">Category Rank Trends</CardTitle>
          <p className="text-xs text-muted-foreground">
            Lower rank is better (1st = best). Click categories below to
            show/hide.
          </p>
        </CardHeader>
        <CardContent>
          {/* Category toggles */}
          <div className="flex flex-wrap gap-1.5 mb-4">
            {categories.map((cat, i) => {
              const active = visibleCats.has(cat.stat_id);
              const color = CHART_COLORS[i % CHART_COLORS.length];
              return (
                <button
                  key={cat.stat_id}
                  onClick={() => toggleCategory(cat.stat_id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border transition-all ${
                    active
                      ? "border-current opacity-100"
                      : "border-gray-300 dark:border-gray-700 opacity-40"
                  }`}
                  style={{ color: active ? color : undefined }}
                >
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-full"
                    style={{
                      backgroundColor: color,
                      opacity: active ? 1 : 0.3,
                    }}
                  />
                  {cat.name}
                </button>
              );
            })}
          </div>

          <ResponsiveContainer width="100%" height={320}>
            <LineChart
              data={chartData}
              margin={{ top: 5, right: 10, left: 0, bottom: 5 }}
            >
              <XAxis
                dataKey="week"
                tickFormatter={(w) => `W${w}`}
                tick={{ fontSize: 12 }}
              />
              <YAxis
                reversed
                domain={[1, totalTeams]}
                tick={{ fontSize: 12 }}
                label={{
                  value: "Rank",
                  angle: -90,
                  position: "insideLeft",
                  style: { fontSize: 12 },
                }}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  fontSize: 12,
                  borderRadius: 8,
                  border: "1px solid #e5e7eb",
                }}
                labelFormatter={(w) => `Week ${w}`}
                formatter={(value: any, name: any) => {
                  const cat = categories.find(
                    (c) => `cat_${c.stat_id}` === name,
                  );
                  return [`${value}/${totalTeams}`, cat?.name || name];
                }}
              />
              {totalTeams > 0 && (
                <>
                  <ReferenceLine
                    y={topThird}
                    stroke="#16a34a"
                    strokeDasharray="4 4"
                    strokeOpacity={0.4}
                  />
                  <ReferenceLine
                    y={bottomThird}
                    stroke="#dc2626"
                    strokeDasharray="4 4"
                    strokeOpacity={0.4}
                  />
                </>
              )}
              {categories.map((cat, i) =>
                visibleCats.has(cat.stat_id) ? (
                  <Line
                    key={cat.stat_id}
                    type="monotone"
                    dataKey={`cat_${cat.stat_id}`}
                    stroke={CHART_COLORS[i % CHART_COLORS.length]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                    name={`cat_${cat.stat_id}`}
                  />
                ) : null,
              )}
              <Legend content={() => null} />
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}
