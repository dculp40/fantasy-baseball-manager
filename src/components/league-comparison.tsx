"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Minus,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import type { CategoryAverage } from "@/components/category-trends";

// Rate stats don't accumulate over the week — compare value directly to avg
const RATE_STAT_PATTERNS = [
  "ERA",
  "WHIP",
  "AVG",
  "OBP",
  "SLG",
  "OPS",
  "K/BB",
  "K/9",
  "BB/9",
  "HR/9",
  "BAA",
  "GO/AO",
  "OBPA",
  "QS%",
];

function isRateStat(categoryName: string): boolean {
  const upper = categoryName.toUpperCase();
  return RATE_STAT_PATTERNS.some((p) => upper === p || upper.includes(p));
}

function formatAvg(value: number, categoryName: string): string {
  if (isRateStat(categoryName)) {
    // Rate stats: show 2-3 decimal places
    return value < 1 ? value.toFixed(3) : value.toFixed(2);
  }
  // Counting stats: show 1 decimal
  return value % 1 === 0 ? String(value) : value.toFixed(1);
}

interface CategoryResult {
  category_name: string;
  my_value: string;
  rank: number;
  total_teams: number;
}

interface HeadToHead {
  team_name: string;
  team_key: string;
  wins: number;
  losses: number;
  ties: number;
}

interface MatchupCategory {
  category_name: string;
  my_value: string;
  opp_value: string;
  result: "win" | "loss" | "tie";
}

interface Matchup {
  opponent_name: string;
  opponent_key: string;
  my_wins: number;
  my_losses: number;
  my_ties: number;
  categories: MatchupCategory[];
}

interface Overall {
  beating: number;
  losing_to: number;
  tied_with: number;
  total: number;
}

interface LeagueComparisonProps {
  leagueKey: string | null;
  teamKey: string | null;
  seasonAverages?: CategoryAverage[];
  dayOfWeek?: number;
}

export default function LeagueComparison({
  leagueKey,
  teamKey,
  seasonAverages = [],
  dayOfWeek = 1,
}: LeagueComparisonProps) {
  const [categoryResults, setCategoryResults] = useState<CategoryResult[]>([]);
  const [headToHead, setHeadToHead] = useState<HeadToHead[]>([]);
  const [overall, setOverall] = useState<Overall | null>(null);
  const [currentWeek, setCurrentWeek] = useState(0);
  const [selectedWeek, setSelectedWeek] = useState(0);
  const [myTeam, setMyTeam] = useState("");
  const [actualOpponentKey, setActualOpponentKey] = useState<string | null>(
    null,
  );
  const [matchup, setMatchup] = useState<Matchup | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isCurrentWeek = selectedWeek === currentWeek;

  useEffect(() => {
    if (!leagueKey || !teamKey) return;

    async function fetchScoreboard(week?: number) {
      setLoading(true);
      setError(null);
      try {
        const weekParam = week ? `&week=${week}` : "";
        const res = await fetch(
          `/api/yahoo/scoreboard?leagueKey=${encodeURIComponent(leagueKey!)}&teamKey=${encodeURIComponent(teamKey!)}${weekParam}`,
        );
        if (!res.ok) throw new Error("Failed to fetch scoreboard");
        const data = await res.json();
        setCategoryResults(data.category_results || []);
        setHeadToHead(data.head_to_head || []);
        setOverall(data.overall || null);
        setCurrentWeek(data.current_week || 0);
        if (!week)
          setSelectedWeek(data.selected_week || data.current_week || 0);
        setMyTeam(data.my_team || "");
        setActualOpponentKey(data.actual_opponent_key || null);
        setMatchup(data.matchup || null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    }

    fetchScoreboard(selectedWeek || undefined);
  }, [leagueKey, teamKey, selectedWeek]);

  if (!leagueKey || !teamKey) return null;

  if (loading) {
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-64" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-32 w-full" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-48" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-48 w-full" />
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

  if (!overall) return null;

  return (
    <div className="space-y-4">
      {/* Weekly Summary + Categories */}
      <Card className={matchup ? "border-blue-200 dark:border-blue-800" : ""}>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg">
                Week {selectedWeek} — {myTeam}
              </CardTitle>
              {matchup && (
                <p className="text-sm text-muted-foreground mt-1">
                  vs. {matchup.opponent_name}{" "}
                  <span
                    className={`font-mono font-bold ${
                      matchup.my_wins > matchup.my_losses
                        ? "text-green-700 dark:text-green-400"
                        : matchup.my_losses > matchup.my_wins
                          ? "text-red-700 dark:text-red-400"
                          : "text-muted-foreground"
                    }`}
                  >
                    {matchup.my_wins}-{matchup.my_losses}
                    {matchup.my_ties > 0 ? `-${matchup.my_ties}` : ""}
                  </span>
                </p>
              )}
            </div>
            {currentWeek > 0 && (
              <Select
                value={String(selectedWeek)}
                onValueChange={(val) => val && setSelectedWeek(Number(val))}
              >
                <SelectTrigger className="w-[130px]">
                  <SelectValue placeholder="Week" />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: currentWeek }, (_, i) => i + 1).map(
                    (w) => (
                      <SelectItem key={w} value={String(w)}>
                        Week {w}
                        {w === currentWeek ? " (Now)" : ""}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-3 gap-4 text-center">
            <div className="rounded-lg bg-green-50 dark:bg-green-950/20 p-4">
              <p className="text-3xl font-bold text-green-700 dark:text-green-400">
                {overall.beating}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                {overall.beating === 1 ? "Team" : "Teams"} You&apos;d{" "}
                {isCurrentWeek ? "Be Beating" : "Beat"}
              </p>
            </div>
            <div className="rounded-lg bg-red-50 dark:bg-red-950/20 p-4">
              <p className="text-3xl font-bold text-red-700 dark:text-red-400">
                {overall.losing_to}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                {overall.losing_to === 1 ? "Team" : "Teams"}{" "}
                {isCurrentWeek ? "Beating You" : "Beat You"}
              </p>
            </div>
            <div className="rounded-lg bg-gray-50 dark:bg-gray-900/20 p-4">
              <p className="text-3xl font-bold text-muted-foreground">
                {overall.tied_with}
              </p>
              <p className="text-sm text-muted-foreground mt-1">Tied</p>
            </div>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">You</TableHead>
                {matchup && <TableHead className="text-right">Opp</TableHead>}
                <TableHead className="text-right">Rank</TableHead>
                {seasonAverages.length > 0 && (
                  <TableHead className="text-right">Avg</TableHead>
                )}
                {seasonAverages.length > 0 && isCurrentWeek && (
                  <TableHead className="text-right">Pace</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {categoryResults.map((cat, i) => {
                const isTop = cat.rank <= Math.ceil(cat.total_teams / 3);
                const isBottom =
                  cat.rank > Math.ceil((cat.total_teams * 2) / 3);
                const matchupCat = matchup?.categories[i];
                const avg = seasonAverages.find(
                  (a) => a.category_name === cat.category_name,
                );

                // Pace calculation
                let paceDirection: "up" | "down" | "neutral" = "neutral";
                if (avg && isCurrentWeek) {
                  const currentVal = parseFloat(cat.my_value);
                  const avgVal = avg.avg_value;
                  const lowerIsBetter = avg.sort_order === "0";

                  if (isRateStat(cat.category_name)) {
                    // Rate stats: compare current directly to season avg
                    if (lowerIsBetter) {
                      paceDirection =
                        currentVal < avgVal
                          ? "up"
                          : currentVal > avgVal
                            ? "down"
                            : "neutral";
                    } else {
                      paceDirection =
                        currentVal > avgVal
                          ? "up"
                          : currentVal < avgVal
                            ? "down"
                            : "neutral";
                    }
                  } else {
                    // Counting stats: project to full week
                    const projected =
                      dayOfWeek > 0 ? currentVal * (7 / dayOfWeek) : currentVal;
                    if (lowerIsBetter) {
                      paceDirection =
                        projected < avgVal
                          ? "up"
                          : projected > avgVal
                            ? "down"
                            : "neutral";
                    } else {
                      paceDirection =
                        projected > avgVal
                          ? "up"
                          : projected < avgVal
                            ? "down"
                            : "neutral";
                    }
                  }
                }

                return (
                  <TableRow key={i}>
                    <TableCell className="font-medium">
                      {cat.category_name}
                    </TableCell>
                    <TableCell
                      className={`text-right font-mono ${
                        matchupCat?.result === "win"
                          ? "text-green-700 dark:text-green-400 font-semibold"
                          : matchupCat?.result === "loss"
                            ? "text-red-700 dark:text-red-400"
                            : ""
                      }`}
                    >
                      {cat.my_value}
                    </TableCell>
                    {matchupCat && (
                      <TableCell
                        className={`text-right font-mono ${
                          matchupCat.result === "loss"
                            ? "text-red-700 dark:text-red-400 font-semibold"
                            : matchupCat.result === "win"
                              ? "text-green-700 dark:text-green-400"
                              : ""
                        }`}
                      >
                        {matchupCat.opp_value}
                      </TableCell>
                    )}
                    <TableCell className="text-right">
                      <Badge
                        variant={
                          isTop
                            ? "default"
                            : isBottom
                              ? "destructive"
                              : "secondary"
                        }
                        className="font-mono"
                      >
                        {cat.rank}/{cat.total_teams}
                      </Badge>
                    </TableCell>
                    {avg && (
                      <TableCell className="text-right font-mono text-xs text-muted-foreground">
                        {formatAvg(avg.avg_value, cat.category_name)}
                      </TableCell>
                    )}
                    {avg && isCurrentWeek && (
                      <TableCell className="text-right">
                        {paceDirection === "up" && (
                          <span className="inline-flex items-center gap-0.5 text-green-700 dark:text-green-400">
                            <ArrowUp className="h-3.5 w-3.5" />
                          </span>
                        )}
                        {paceDirection === "down" && (
                          <span className="inline-flex items-center gap-0.5 text-red-700 dark:text-red-400">
                            <ArrowDown className="h-3.5 w-3.5" />
                          </span>
                        )}
                        {paceDirection === "neutral" && (
                          <span className="inline-flex items-center gap-0.5 text-muted-foreground">
                            <Minus className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Separator />

      {/* Head-to-Head Breakdown */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">
            vs. Every Team{" "}
            {isCurrentWeek ? "This Week" : `Week ${selectedWeek}`}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {headToHead
              .sort((a, b) => a.wins - a.losses - (b.wins - b.losses))
              .map((h2h, i) => {
                const won = h2h.wins > h2h.losses;
                const lost = h2h.losses > h2h.wins;
                const isActualOpponent = h2h.team_key === actualOpponentKey;
                return (
                  <div
                    key={i}
                    className={`flex items-center justify-between rounded-lg border p-3 ${
                      isActualOpponent
                        ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30 ring-1 ring-blue-500"
                        : ""
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {won && <TrendingUp className="h-4 w-4 text-green-600" />}
                      {lost && (
                        <TrendingDown className="h-4 w-4 text-red-600" />
                      )}
                      {!won && !lost && (
                        <Minus className="h-4 w-4 text-muted-foreground" />
                      )}
                      <span className="font-medium">
                        {h2h.team_name}
                        {isActualOpponent && (
                          <Badge
                            variant="outline"
                            className="ml-2 text-xs border-blue-500 text-blue-700 dark:text-blue-400"
                          >
                            This Week
                          </Badge>
                        )}
                      </span>
                    </div>
                    <span
                      className={`font-mono text-sm font-semibold ${
                        won
                          ? "text-green-700 dark:text-green-400"
                          : lost
                            ? "text-red-700 dark:text-red-400"
                            : "text-muted-foreground"
                      }`}
                    >
                      {h2h.wins}-{h2h.losses}
                      {h2h.ties > 0 ? `-${h2h.ties}` : ""}
                    </span>
                  </div>
                );
              })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
