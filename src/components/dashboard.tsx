"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession, signIn, signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import BenchAlert from "@/components/bench-alert";
import LeagueComparison from "@/components/league-comparison";
import CategoryTrends, {
  type CategoryAverage,
} from "@/components/category-trends";
import WeeklyRankChart from "@/components/weekly-rank-chart";
import VARTable from "@/components/var-table";
import { LogOut, RefreshCw } from "lucide-react";

interface League {
  league_key: string;
  league_id: string;
  name: string;
  num_teams: number;
  current_week: number;
  season: string;
}

export default function Dashboard() {
  const { data: session, status } = useSession();
  const [leagues, setLeagues] = useState<League[]>([]);
  const [selectedLeague, setSelectedLeague] = useState<League | null>(null);
  const [teamKey, setTeamKey] = useState<string | null>(null);
  const [teamName, setTeamName] = useState<string>("");
  const [loadingLeagues, setLoadingLeagues] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [seasonAverages, setSeasonAverages] = useState<CategoryAverage[]>([]);
  const [dayOfWeek, setDayOfWeek] = useState(1);

  const handleTrendsLoaded = useCallback(
    (data: { categoryAverages: CategoryAverage[]; dayOfWeek: number }) => {
      setSeasonAverages(data.categoryAverages);
      setDayOfWeek(data.dayOfWeek);
    },
    [],
  );

  const fetchLeagues = useCallback(async () => {
    setLoadingLeagues(true);
    try {
      const res = await fetch("/api/yahoo/leagues");
      if (!res.ok) throw new Error("Failed to fetch leagues");
      const data = await res.json();
      setLeagues(data.leagues || []);

      // Auto-select first league
      if (data.leagues?.length > 0) {
        selectLeague(data.leagues[0]);
      }
    } catch (err) {
      console.error("Error fetching leagues:", err);
    } finally {
      setLoadingLeagues(false);
    }
  }, []);

  useEffect(() => {
    if (session?.accessToken) {
      fetchLeagues();
    }
  }, [session, fetchLeagues]);

  async function selectLeague(league: League) {
    setSelectedLeague(league);
    setTeamKey(null);
    try {
      const res = await fetch(
        `/api/yahoo/my-team?leagueKey=${encodeURIComponent(league.league_key)}`,
      );
      if (!res.ok) throw new Error("Failed to find your team");
      const data = await res.json();
      if (data.my_team) {
        setTeamKey(data.my_team.team_key);
        setTeamName(data.my_team.name);
      }
    } catch (err) {
      console.error("Error finding team:", err);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    if (selectedLeague) {
      setTeamKey(null);
      await selectLeague(selectedLeague);
    }
    setRefreshing(false);
  }

  // --- Unauthenticated ---
  if (status === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="space-y-4 text-center">
          <Skeleton className="h-12 w-12 rounded-full mx-auto" />
          <Skeleton className="h-4 w-48 mx-auto" />
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-50 to-blue-100 dark:from-gray-950 dark:to-gray-900">
        <Card className="w-full max-w-md mx-4">
          <CardHeader className="text-center space-y-2">
            <div className="text-4xl">⚾</div>
            <CardTitle className="text-2xl">La Liga Manager</CardTitle>
            <p className="text-sm text-muted-foreground">
              Connect your Yahoo account to manage your fantasy baseball team
            </p>
          </CardHeader>
          <CardContent>
            <Button
              onClick={() => signIn("yahoo")}
              className="w-full"
              size="lg"
            >
              Sign in with Yahoo
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (session.error === "RefreshAccessTokenError") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="w-full max-w-md mx-4">
          <CardHeader className="text-center">
            <CardTitle>Session Expired</CardTitle>
            <p className="text-sm text-muted-foreground">
              Your Yahoo session has expired. Please sign in again.
            </p>
          </CardHeader>
          <CardContent className="space-y-2">
            <Button onClick={() => signIn("yahoo")} className="w-full">
              Sign in again
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // --- Authenticated ---
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      {/* Header */}
      <header className="border-b bg-white dark:bg-gray-900 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-2xl">⚾</span>
            <h1 className="text-lg font-bold">
              La Liga Manager{teamName ? ` — ${teamName}` : ""}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground hidden sm:block">
              {session.user?.name}
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleRefresh}
              disabled={refreshing}
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => signOut()}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        {/* League Selector */}
        {loadingLeagues ? (
          <Skeleton className="h-10 w-full" />
        ) : leagues.length > 0 ? (
          <div className="flex gap-2 flex-wrap">
            {leagues.map((league) => (
              <Button
                key={league.league_key}
                variant={
                  selectedLeague?.league_key === league.league_key
                    ? "default"
                    : "outline"
                }
                size="sm"
                onClick={() => selectLeague(league)}
              >
                {league.name}
              </Button>
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground">
              No MLB fantasy leagues found for your account.
            </CardContent>
          </Card>
        )}

        {selectedLeague && (
          <>
            {/* Bench Alert */}
            <BenchAlert teamKey={teamKey} />

            <Separator />

            {/* Weekly Rank Chart */}
            <WeeklyRankChart
              leagueKey={selectedLeague.league_key}
              teamKey={teamKey}
            />

            <Separator />

            {/* League Comparison */}
            <LeagueComparison
              leagueKey={selectedLeague.league_key}
              teamKey={teamKey}
              seasonAverages={seasonAverages}
              dayOfWeek={dayOfWeek}
            />

            <Separator />

            {/* Category Trends & Punt Advisor */}
            <CategoryTrends
              leagueKey={selectedLeague.league_key}
              teamKey={teamKey}
              onDataLoaded={handleTrendsLoaded}
            />

            <Separator />

            {/* Value Above Replacement */}
            <VARTable leagueKey={selectedLeague.league_key} teamKey={teamKey} />
          </>
        )}
      </main>
    </div>
  );
}
