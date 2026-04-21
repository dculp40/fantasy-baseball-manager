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
    // Fetch settings and current week first
    const [initialScoreboard, settings] = await Promise.all([
      getLeagueScoreboard(session.accessToken, leagueKey),
      getLeagueSettings(session.accessToken, leagueKey),
    ]);

    const currentWeek = initialScoreboard.current_week;

    // Fetch all completed weeks in parallel (batched to avoid rate limits)
    const weekNumbers = Array.from({ length: currentWeek }, (_, i) => i + 1);
    const batchSize = 5;
    const weeklyData: {
      week: number;
      teams_beaten: number;
      result: "win" | "loss" | "tie";
    }[] = [];

    for (let i = 0; i < weekNumbers.length; i += batchSize) {
      const batch = weekNumbers.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map((w) =>
          getLeagueScoreboard(session.accessToken!, leagueKey, w),
        ),
      );

      for (let j = 0; j < batch.length; j++) {
        const scoreboard = results[j];
        const week = batch[j];

        // Collect all teams' stats
        const allTeamStats: {
          team_key: string;
          stats: { stat_id: number; value: string }[];
        }[] = [];

        for (const matchup of scoreboard.matchups) {
          for (const team of matchup.teams) {
            allTeamStats.push(team);
          }
        }

        const myTeam = allTeamStats.find((t) => t.team_key === teamKey);
        if (!myTeam) continue;

        // Determine actual matchup result
        let matchupResult: "win" | "loss" | "tie" = "tie";
        for (const matchup of scoreboard.matchups) {
          const inMatchup = matchup.teams.some(
            (t: { team_key: string }) => t.team_key === teamKey,
          );
          if (inMatchup) {
            const opp = matchup.teams.find(
              (t: { team_key: string }) => t.team_key !== teamKey,
            );
            if (opp) {
              let mWins = 0;
              let mLosses = 0;
              for (const cat of settings.stat_categories) {
                const myStat = myTeam.stats.find(
                  (s) => String(s.stat_id) === String(cat.stat_id),
                );
                const oppStat = opp.stats.find(
                  (s: { stat_id: number; value: string }) =>
                    String(s.stat_id) === String(cat.stat_id),
                );
                const myVal = parseFloat(myStat?.value || "0");
                const oppVal = parseFloat(oppStat?.value || "0");
                const ascending = cat.sort_order === "0";
                if (myVal !== oppVal) {
                  if (ascending ? myVal < oppVal : myVal > oppVal) mWins++;
                  else mLosses++;
                }
              }
              if (mWins > mLosses) matchupResult = "win";
              else if (mLosses > mWins) matchupResult = "loss";
            }
            break;
          }
        }

        // Count teams beaten via head-to-head category comparison
        const otherTeams = allTeamStats.filter((t) => t.team_key !== teamKey);
        let beating = 0;

        for (const opponent of otherTeams) {
          let wins = 0;
          let losses = 0;

          for (const cat of settings.stat_categories) {
            const myStat = myTeam.stats.find(
              (s) => String(s.stat_id) === String(cat.stat_id),
            );
            const oppStat = opponent.stats.find(
              (s) => String(s.stat_id) === String(cat.stat_id),
            );
            const myVal = parseFloat(myStat?.value || "0");
            const oppVal = parseFloat(oppStat?.value || "0");
            const ascending = cat.sort_order === "0";

            if (myVal !== oppVal) {
              if (ascending ? myVal < oppVal : myVal > oppVal) {
                wins++;
              } else {
                losses++;
              }
            }
          }

          if (wins > losses) beating++;
        }

        weeklyData.push({ week, teams_beaten: beating, result: matchupResult });
      }
    }

    weeklyData.sort((a, b) => a.week - b.week);

    return NextResponse.json({
      current_week: currentWeek,
      total_teams: initialScoreboard.matchups.reduce(
        (acc: number, m: { teams: unknown[] }) => acc + m.teams.length,
        0,
      ),
      weeks: weeklyData,
    });
  } catch (error) {
    console.error("Error fetching weekly rank:", error);
    return NextResponse.json(
      { error: "Failed to fetch weekly rank data" },
      { status: 500 },
    );
  }
}
