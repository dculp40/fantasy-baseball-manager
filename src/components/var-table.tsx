"use client";

import { Fragment, useEffect, useState } from "react";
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
import {
  AlertTriangle,
  ArrowUpDown,
  TrendingUp,
  TrendingDown,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";

interface CategoryScore {
  stat_id: string;
  display_name: string;
  value: number;
  z_score: number;
  replacement_value: number;
  replacement_z_score: number;
}

interface PlayerVAR {
  player_key: string;
  name: string;
  editorial_team_abbr: string;
  display_position: string;
  position_type: string;
  selected_position: string;
  composite_score: number;
  replacement_level: number;
  var_score: number;
  best_replacement: {
    name: string;
    composite_score: number;
  } | null;
  category_scores: CategoryScore[];
}

interface VARTableProps {
  leagueKey: string | null;
  teamKey: string | null;
}

type SortField = "var" | "composite" | "name" | "position";
type SortDir = "asc" | "desc";

function varBadgeVariant(
  varScore: number,
): "default" | "secondary" | "destructive" {
  if (varScore >= 1.5) return "default";
  if (varScore <= -0.5) return "destructive";
  return "secondary";
}

function varLabel(varScore: number): string {
  if (varScore >= 3) return "Elite";
  if (varScore >= 1.5) return "Strong";
  if (varScore >= 0.5) return "Solid";
  if (varScore >= -0.5) return "Marginal";
  return "Drop?";
}

function formatStatValue(value: number, displayName: string): string {
  const rateStats = [
    "ERA",
    "WHIP",
    "AVG",
    "OBP",
    "SLG",
    "OPS",
    "K/BB",
    "K/9",
    "BB/9",
  ];
  const isRate = rateStats.some(
    (r) =>
      displayName.toUpperCase() === r || displayName.toUpperCase().includes(r),
  );
  if (isRate) return value < 10 ? value.toFixed(3) : value.toFixed(2);
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export default function VARTable({ leagueKey, teamKey }: VARTableProps) {
  const [players, setPlayers] = useState<PlayerVAR[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sortField, setSortField] = useState<SortField>("var");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [expandedPlayer, setExpandedPlayer] = useState<string | null>(null);
  const [posFilter, setPosFilter] = useState<"all" | "B" | "P">("all");

  useEffect(() => {
    if (!leagueKey || !teamKey) return;

    async function fetchVAR() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/yahoo/var?leagueKey=${encodeURIComponent(leagueKey!)}&teamKey=${encodeURIComponent(teamKey!)}`,
        );
        if (!res.ok) throw new Error("Failed to fetch player values");
        const data = await res.json();
        setPlayers(data.players || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    }

    fetchVAR();
  }, [leagueKey, teamKey]);

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDir(field === "var" ? "asc" : "desc");
    }
  }

  if (!leagueKey || !teamKey) return null;

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-64" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-48 w-full" />
        </CardContent>
      </Card>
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

  if (players.length === 0) return null;

  // Filter
  const filtered =
    posFilter === "all"
      ? players
      : players.filter((p) => p.position_type === posFilter);

  // Sort
  const sorted = [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (sortField) {
      case "var":
        cmp = a.var_score - b.var_score;
        break;
      case "composite":
        cmp = a.composite_score - b.composite_score;
        break;
      case "name":
        cmp = a.name.localeCompare(b.name);
        break;
      case "position":
        cmp = a.display_position.localeCompare(b.display_position);
        break;
    }
    return sortDir === "asc" ? cmp : -cmp;
  });

  const SortButton = ({
    field,
    children,
  }: {
    field: SortField;
    children: React.ReactNode;
  }) => (
    <button
      onClick={() => toggleSort(field)}
      className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
    >
      {children}
      <ArrowUpDown className="h-3 w-3 opacity-50" />
    </button>
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-lg">Value Above Replacement</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Each player vs. the best free agent at their position
            </p>
          </div>
          <div className="flex gap-1">
            {(["all", "B", "P"] as const).map((f) => (
              <Button
                key={f}
                variant={posFilter === f ? "default" : "outline"}
                size="sm"
                onClick={() => setPosFilter(f)}
                className="text-xs h-7 px-2"
              >
                {f === "all" ? "All" : f === "B" ? "Bat" : "Pitch"}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8" />
              <TableHead>
                <SortButton field="name">Player</SortButton>
              </TableHead>
              <TableHead>
                <SortButton field="position">Pos</SortButton>
              </TableHead>
              <TableHead className="text-right">
                <SortButton field="var">VAR</SortButton>
              </TableHead>
              <TableHead className="text-right">
                <SortButton field="composite">Score</SortButton>
              </TableHead>
              <TableHead className="text-right hidden sm:table-cell">
                Repl.
              </TableHead>
              <TableHead className="hidden md:table-cell">Best FA</TableHead>
              <TableHead className="text-center">Verdict</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((player) => {
              const isExpanded = expandedPlayer === player.player_key;
              return (
                <Fragment key={player.player_key}>
                  <TableRow
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() =>
                      setExpandedPlayer(isExpanded ? null : player.player_key)
                    }
                  >
                    <TableCell className="pr-0">
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{player.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {player.editorial_team_abbr}
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="text-xs font-mono">
                        {player.display_position}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <span
                        className={`font-mono font-bold ${
                          player.var_score >= 1.5
                            ? "text-green-700 dark:text-green-400"
                            : player.var_score <= -0.5
                              ? "text-red-700 dark:text-red-400"
                              : "text-muted-foreground"
                        }`}
                      >
                        {player.var_score > 0 ? "+" : ""}
                        {player.var_score.toFixed(1)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {player.composite_score.toFixed(1)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm text-muted-foreground hidden sm:table-cell">
                      {player.replacement_level.toFixed(1)}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {player.best_replacement ? (
                        <span className="text-xs text-muted-foreground">
                          {player.best_replacement.name}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant={varBadgeVariant(player.var_score)}>
                        {varLabel(player.var_score)}
                      </Badge>
                    </TableCell>
                  </TableRow>
                  {isExpanded && (
                    <TableRow key={`${player.player_key}-detail`}>
                      <TableCell colSpan={8} className="bg-muted/30 px-6 py-3">
                        <div className="space-y-2">
                          <div className="flex items-center gap-2 text-sm font-medium">
                            {player.var_score >= 0 ? (
                              <TrendingUp className="h-4 w-4 text-green-600" />
                            ) : (
                              <TrendingDown className="h-4 w-4 text-red-600" />
                            )}
                            Category Breakdown vs.{" "}
                            {player.best_replacement?.name ?? "Replacement"}
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                            {player.category_scores.map((cat) => {
                              const diff =
                                cat.z_score - cat.replacement_z_score;
                              return (
                                <div
                                  key={cat.stat_id}
                                  className={`rounded-md border px-3 py-2 text-sm ${
                                    diff > 0.3
                                      ? "border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950/20"
                                      : diff < -0.3
                                        ? "border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950/20"
                                        : "border-border"
                                  }`}
                                >
                                  <div className="text-xs text-muted-foreground">
                                    {cat.display_name}
                                  </div>
                                  <div className="flex justify-between items-baseline mt-0.5">
                                    <span className="font-mono font-medium">
                                      {formatStatValue(
                                        cat.value,
                                        cat.display_name,
                                      )}
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                      vs{" "}
                                      {formatStatValue(
                                        cat.replacement_value,
                                        cat.display_name,
                                      )}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>

        {/* Summary footer */}
        <div className="mt-4 flex flex-wrap gap-4 text-sm text-muted-foreground border-t pt-3">
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-full bg-green-500" />
            <span>
              {players.filter((p) => p.var_score >= 1.5).length} core players
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-full bg-yellow-500" />
            <span>
              {
                players.filter((p) => p.var_score >= -0.5 && p.var_score < 1.5)
                  .length
              }{" "}
              solid/marginal
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded-full bg-red-500" />
            <span>
              {players.filter((p) => p.var_score < -0.5).length} drop candidates
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
