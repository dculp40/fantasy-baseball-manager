"use client";

import { useEffect, useState } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface WeekData {
  week: number;
  teams_beaten: number;
  result: "win" | "loss" | "tie";
}

const COLORS = {
  win: "hsl(142, 71%, 45%)",
  loss: "hsl(0, 72%, 51%)",
  tie: "hsl(var(--muted-foreground))",
};

function CustomDot(props: { cx?: number; cy?: number; payload?: WeekData }) {
  const { cx, cy, payload } = props;
  if (cx == null || cy == null || !payload) return null;
  const color = COLORS[payload.result];
  return (
    <circle cx={cx} cy={cy} r={5} fill={color} stroke="white" strokeWidth={2} />
  );
}

function CustomActiveDot(props: {
  cx?: number;
  cy?: number;
  payload?: WeekData;
}) {
  const { cx, cy, payload } = props;
  if (cx == null || cy == null || !payload) return null;
  const color = COLORS[payload.result];
  return (
    <circle cx={cx} cy={cy} r={7} fill={color} stroke="white" strokeWidth={2} />
  );
}

interface WeeklyRankChartProps {
  leagueKey: string | null;
  teamKey: string | null;
}

export default function WeeklyRankChart({
  leagueKey,
  teamKey,
}: WeeklyRankChartProps) {
  const [weeks, setWeeks] = useState<WeekData[]>([]);
  const [totalTeams, setTotalTeams] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!leagueKey || !teamKey) return;

    async function fetchWeeklyRank() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/yahoo/weekly-rank?leagueKey=${encodeURIComponent(leagueKey!)}&teamKey=${encodeURIComponent(teamKey!)}`,
        );
        if (!res.ok) throw new Error("Failed to fetch weekly rank");
        const data = await res.json();
        setWeeks(data.weeks || []);
        setTotalTeams(data.total_teams || 0);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    }

    fetchWeeklyRank();
  }, [leagueKey, teamKey]);

  if (!leagueKey || !teamKey) return null;

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-48" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-64 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (error || weeks.length === 0) return null;

  const maxBeaten =
    totalTeams > 0
      ? totalTeams - 1
      : Math.max(...weeks.map((w) => w.teams_beaten));
  const midpoint = maxBeaten / 2;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-lg">Weekly Performance</CardTitle>
        <p className="text-sm text-muted-foreground">
          Teams beaten (or would beat) each week
        </p>
      </CardHeader>
      <CardContent>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={weeks}
              margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
              <XAxis
                dataKey="week"
                tick={{ fontSize: 12 }}
                tickFormatter={(w) => `W${w}`}
              />
              <YAxis
                domain={[0, maxBeaten]}
                tick={{ fontSize: 12 }}
                allowDecimals={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: "8px",
                  border: "1px solid hsl(var(--border))",
                  backgroundColor: "hsl(var(--card))",
                  color: "hsl(var(--card-foreground))",
                  fontSize: "13px",
                }}
                formatter={(value) => [
                  `${value} / ${maxBeaten}`,
                  "Teams Beaten",
                ]}
                labelFormatter={(week) => `Week ${week}`}
              />
              <ReferenceLine
                y={midpoint}
                stroke="hsl(var(--muted-foreground))"
                strokeDasharray="4 4"
                strokeOpacity={0.5}
              />
              <Line
                type="monotone"
                dataKey="teams_beaten"
                stroke="hsl(var(--muted-foreground))"
                strokeWidth={2}
                dot={<CustomDot />}
                activeDot={<CustomActiveDot />}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
