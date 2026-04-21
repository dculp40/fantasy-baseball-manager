"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, CheckCircle, Calendar } from "lucide-react";

interface BenchedPitcher {
  name: { full: string };
  editorial_team_abbr: string;
  display_position: string;
  starting_status: { is_starting: boolean; date: string } | null;
}

interface UpcomingBenched {
  date: string;
  pitchers: BenchedPitcher[];
}

interface BenchAlertProps {
  teamKey: string | null;
}

function formatDateLabel(dateStr: string): string {
  const date = new Date(dateStr + "T12:00:00");
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  if (dateStr === formatYMD(today)) return "Today";
  if (dateStr === formatYMD(tomorrow)) return "Tomorrow";

  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatYMD(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function BenchAlert({ teamKey }: BenchAlertProps) {
  const [benchedStarters, setBenchedStarters] = useState<BenchedPitcher[]>([]);
  const [upcomingBenched, setUpcomingBenched] = useState<UpcomingBenched[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [teamName, setTeamName] = useState("");

  useEffect(() => {
    if (!teamKey) return;

    async function fetchRoster() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/yahoo/roster?teamKey=${encodeURIComponent(teamKey!)}`,
        );
        if (!res.ok) throw new Error("Failed to fetch roster");
        const data = await res.json();
        setBenchedStarters(data.benched_starters || []);
        setUpcomingBenched(data.upcoming_benched || []);
        setTeamName(data.team_name || "");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    }

    fetchRoster();
  }, [teamKey]);

  if (!teamKey) return null;

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Skeleton className="h-5 w-5 rounded-full" />
            <Skeleton className="h-5 w-48" />
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-16 w-full" />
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

  const hasToday = benchedStarters.length > 0;
  const hasUpcoming = upcomingBenched.length > 0;

  if (hasToday || hasUpcoming) {
    return (
      <Card
        className={
          hasToday
            ? "border-amber-500 bg-amber-50 dark:bg-amber-950/20"
            : "border-yellow-400/50 bg-yellow-50/50 dark:bg-yellow-950/10"
        }
      >
        <CardHeader className="pb-3">
          <CardTitle
            className={`flex items-center gap-2 text-lg ${hasToday ? "text-amber-700 dark:text-amber-400" : "text-yellow-700 dark:text-yellow-400"}`}
          >
            {hasToday ? (
              <AlertTriangle className="h-5 w-5" />
            ) : (
              <Calendar className="h-5 w-5" />
            )}
            {hasToday
              ? "Probable Starter on Your Bench!"
              : "Upcoming Starts on Your Bench"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {hasToday && (
            <div className="space-y-2">
              {benchedStarters.map((pitcher, i) => (
                <div
                  key={`today-${i}`}
                  className="flex items-center justify-between rounded-lg bg-white/60 dark:bg-white/5 p-3"
                >
                  <div>
                    <p className="font-semibold text-base">
                      {pitcher.name.full}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {pitcher.editorial_team_abbr} &middot;{" "}
                      {pitcher.display_position}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className="border-amber-500 text-amber-700 dark:text-amber-400"
                  >
                    Starting Today
                  </Badge>
                </div>
              ))}
              {hasUpcoming && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Consider moving{" "}
                  {benchedStarters.length === 1
                    ? "this pitcher"
                    : "these pitchers"}{" "}
                  into your active lineup.
                </p>
              )}
              {!hasUpcoming && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Consider moving{" "}
                  {benchedStarters.length === 1
                    ? "this pitcher"
                    : "these pitchers"}{" "}
                  into your active lineup.
                </p>
              )}
            </div>
          )}

          {hasUpcoming && (
            <div className="space-y-3">
              {hasToday && (
                <div className="border-t pt-3">
                  <p className="text-sm font-medium text-muted-foreground mb-2">
                    Upcoming
                  </p>
                </div>
              )}
              {upcomingBenched.map((day) => (
                <div key={day.date} className="space-y-2">
                  {day.pitchers.map((pitcher, j) => (
                    <div
                      key={`${day.date}-${j}`}
                      className="flex items-center justify-between rounded-lg bg-white/60 dark:bg-white/5 p-3"
                    >
                      <div>
                        <p className="font-semibold text-base">
                          {pitcher.name.full}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {pitcher.editorial_team_abbr} &middot;{" "}
                          {pitcher.display_position}
                        </p>
                      </div>
                      <Badge
                        variant="outline"
                        className="border-yellow-500 text-yellow-700 dark:text-yellow-400"
                      >
                        {formatDateLabel(day.date)}
                      </Badge>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-green-500/30 bg-green-50/50 dark:bg-green-950/10">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg text-green-700 dark:text-green-400">
          <CheckCircle className="h-5 w-5" />
          Pitching Lineup Looks Good
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">
          No probable starters are sitting on{" "}
          {teamName ? `${teamName}'s` : "your"} bench this week.
        </p>
      </CardContent>
    </Card>
  );
}
