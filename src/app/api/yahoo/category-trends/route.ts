import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getLeagueScoreboard, getLeagueSettings } from "@/lib/yahoo";

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);

  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const leagueKey = request.nextUrl.searchParams.get("leagueKey");
  const teamKey = request.nextUrl.searchParams.get("teamKey");

  if (!leagueKey || !teamKey) {
    return NextResponse.json(
      { error: "leagueKey and teamKey are required" },
      { status: 400 },
    );
  }

  try {
    // Fetch settings to get stat categories
    const settings = await getLeagueSettings(session.accessToken, leagueKey);

    // Fetch week 1 to discover the current week
    const week1 = await getLeagueScoreboard(session.accessToken, leagueKey, 1);
    const currentWeek = week1.current_week;

    if (currentWeek < 1) {
      return NextResponse.json({
        categories: [],
        weeks: [],
        current_week: 0,
        punt_candidates: [],
        target_categories: [],
      });
    }

    // Fetch all weeks in parallel (batched in groups of 4 to avoid rate limits)
    const weekNumbers = Array.from({ length: currentWeek }, (_, i) => i + 1);
    const scoreboards: {
      week: number;
      data: Awaited<ReturnType<typeof getLeagueScoreboard>>;
    }[] = [];

    // Week 1 already fetched
    scoreboards.push({ week: 1, data: week1 });

    const remaining = weekNumbers.filter((w) => w !== 1);
    const BATCH_SIZE = 4;
    for (let i = 0; i < remaining.length; i += BATCH_SIZE) {
      const batch = remaining.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(
        batch.map((w) =>
          getLeagueScoreboard(session.accessToken!, leagueKey, w).then(
            (data) => ({ week: w, data }),
          ),
        ),
      );
      scoreboards.push(...results);
    }

    scoreboards.sort((a, b) => a.week - b.week);

    // For each week, compute rank per category
    const weeklyRanks: {
      week: number;
      ranks: {
        stat_id: number;
        category_name: string;
        rank: number;
        value: number;
        total_teams: number;
      }[];
    }[] = [];

    for (const sb of scoreboards) {
      // Collect all teams from all matchups
      const allTeamStats: {
        team_key: string;
        stats: { stat_id: number; value: string }[];
      }[] = [];

      for (const matchup of sb.data.matchups) {
        for (const team of matchup.teams) {
          allTeamStats.push(team);
        }
      }

      const totalTeams = allTeamStats.length;
      const myTeam = allTeamStats.find((t) => t.team_key === teamKey);
      if (!myTeam) continue;

      const ranks = settings.stat_categories.map((cat) => {
        const values = allTeamStats.map((t) => {
          const stat = t.stats.find(
            (s) => String(s.stat_id) === String(cat.stat_id),
          );
          return {
            team_key: t.team_key,
            value: parseFloat(stat?.value || "0"),
          };
        });

        const ascending = cat.sort_order === "0";
        values.sort((a, b) =>
          ascending ? a.value - b.value : b.value - a.value,
        );

        // Competition ranking: tied values share the best rank
        const myEntry = values.find((v) => v.team_key === teamKey);
        const myValue = myEntry?.value || 0;

        // If all teams have the same value, rank is meaningless — use mid-pack
        const allSame = values.every((v) => v.value === values[0].value);
        const myRank = allSame
          ? Math.ceil(totalTeams / 2)
          : values.findIndex((v) => v.value === myValue) + 1;

        return {
          stat_id: cat.stat_id,
          category_name: cat.display_name || cat.name,
          rank: myRank,
          value: myValue,
          total_teams: totalTeams,
        };
      });

      weeklyRanks.push({ week: sb.week, ranks });
    }

    // Compute averages for punt/target analysis
    const completedWeeks = weeklyRanks.filter((w) => w.week < currentWeek);
    const weeksToAnalyze =
      completedWeeks.length > 0 ? completedWeeks : weeklyRanks;
    const numWeeks = weeksToAnalyze.length;

    const categoryAverages = settings.stat_categories.map((cat) => {
      const ranks = weeksToAnalyze.map(
        (w) => w.ranks.find((r) => r.stat_id === cat.stat_id)?.rank || 0,
      );
      const values = weeksToAnalyze.map(
        (w) => w.ranks.find((r) => r.stat_id === cat.stat_id)?.value || 0,
      );
      const avgRank = ranks.reduce((a, b) => a + b, 0) / numWeeks;
      const avgValue = values.reduce((a, b) => a + b, 0) / numWeeks;
      const totalTeams = weeksToAnalyze[0]?.ranks[0]?.total_teams || 1;
      const topThird = Math.ceil(totalTeams / 3);
      const bottomThird = Math.ceil((totalTeams * 2) / 3);

      // Count how many weeks in top/bottom third
      const weeksInTop = ranks.filter((r) => r <= topThird).length;
      const weeksInBottom = ranks.filter((r) => r > bottomThird).length;

      return {
        stat_id: cat.stat_id,
        category_name: cat.display_name || cat.name,
        avg_rank: Math.round(avgRank * 10) / 10,
        avg_value: Math.round(avgValue * 1000) / 1000,
        sort_order: cat.sort_order,
        total_teams: totalTeams,
        weeks_in_top: weeksInTop,
        weeks_in_bottom: weeksInBottom,
        total_weeks: numWeeks,
      };
    });

    // Punt candidates: consistently bottom third (>50% of weeks)
    const puntCandidates = categoryAverages
      .filter((c) => c.weeks_in_bottom > c.total_weeks / 2)
      .sort((a, b) => b.avg_rank - a.avg_rank);

    // Target categories: consistently top third (>50% of weeks)
    const targetCategories = categoryAverages
      .filter((c) => c.weeks_in_top > c.total_weeks / 2)
      .sort((a, b) => a.avg_rank - b.avg_rank);

    // Compute day of matchup week (assuming Mon–Sun matchups)
    const today = new Date();
    const jsDay = today.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
    const dayOfWeek = jsDay === 0 ? 7 : jsDay; // 1=Mon, ..., 7=Sun

    return NextResponse.json({
      categories: settings.stat_categories.map((c) => ({
        stat_id: c.stat_id,
        name: c.display_name || c.name,
      })),
      weekly_ranks: weeklyRanks,
      current_week: currentWeek,
      day_of_week: dayOfWeek,
      category_averages: categoryAverages,
      punt_candidates: puntCandidates,
      target_categories: targetCategories,
    });
  } catch (error) {
    console.error("Error fetching category trends:", error);
    return NextResponse.json(
      { error: "Failed to fetch category trends" },
      { status: 500 },
    );
  }
}
