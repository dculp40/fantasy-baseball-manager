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
  const weekParam = request.nextUrl.searchParams.get("week");
  const week = weekParam ? parseInt(weekParam, 10) : undefined;

  if (!leagueKey || !teamKey) {
    return NextResponse.json(
      { error: "leagueKey and teamKey are required" },
      { status: 400 },
    );
  }

  try {
    const [scoreboard, settings] = await Promise.all([
      getLeagueScoreboard(session.accessToken, leagueKey, week),
      getLeagueSettings(session.accessToken, leagueKey),
    ]);

    // Collect all teams' stats from all matchups
    const allTeamStats: {
      team_key: string;
      team_name: string;
      stats: { stat_id: number; value: string }[];
    }[] = [];

    for (const matchup of scoreboard.matchups) {
      for (const team of matchup.teams) {
        allTeamStats.push(team);
      }
    }

    // Find my team
    const myTeam = allTeamStats.find((t) => t.team_key === teamKey);
    if (!myTeam) {
      return NextResponse.json(
        { error: "Team not found in scoreboard" },
        { status: 404 },
      );
    }

    // Find actual opponent from the matchup containing my team
    let actualOpponentKey: string | null = null;
    for (const matchup of scoreboard.matchups) {
      const inMatchup = matchup.teams.some(
        (t: { team_key: string }) => t.team_key === teamKey,
      );
      if (inMatchup) {
        const opp = matchup.teams.find(
          (t: { team_key: string }) => t.team_key !== teamKey,
        );
        if (opp) actualOpponentKey = opp.team_key;
        break;
      }
    }

    // For each stat category, rank all teams
    const categoryResults = settings.stat_categories.map((cat) => {
      const values = allTeamStats.map((t) => {
        const stat = t.stats.find(
          (s) => String(s.stat_id) === String(cat.stat_id),
        );
        return {
          team_key: t.team_key,
          team_name: t.team_name,
          value: parseFloat(stat?.value || "0"),
        };
      });

      // Sort: higher is better by default (sort_order "1"), lower is better for ERA/WHIP (sort_order "0")
      const ascending = cat.sort_order === "0";
      values.sort((a, b) =>
        ascending ? a.value - b.value : b.value - a.value,
      );

      const myEntry = values.find((v) => v.team_key === teamKey);
      const myValue = myEntry?.value || 0;

      // If all teams have the same value, rank is meaningless — use mid-pack
      const allSame = values.every((v) => v.value === values[0].value);
      const myRank = allSame
        ? Math.ceil(values.length / 2)
        : values.findIndex((v) => v.value === myValue) + 1;

      return {
        stat_id: cat.stat_id,
        category_name: cat.display_name || cat.name,
        my_value: String(myValue),
        rank: myRank,
        total_teams: values.length,
        sort_order: cat.sort_order,
        all_values: values,
      };
    });

    // Calculate head-to-head record against each team
    const otherTeams = allTeamStats.filter((t) => t.team_key !== teamKey);
    const headToHead = otherTeams.map((opponent) => {
      let wins = 0;
      let losses = 0;
      let ties = 0;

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

        if (myVal === oppVal) {
          ties++;
        } else if (ascending ? myVal < oppVal : myVal > oppVal) {
          wins++;
        } else {
          losses++;
        }
      }

      return {
        team_name: opponent.team_name,
        team_key: opponent.team_key,
        wins,
        losses,
        ties,
      };
    });

    const beating = headToHead.filter((h) => h.wins > h.losses).length;
    const losingTo = headToHead.filter((h) => h.losses > h.wins).length;
    const tiedWith = headToHead.filter((h) => h.wins === h.losses).length;

    // Build actual matchup detail
    let matchup = null;
    if (actualOpponentKey) {
      const opponent = allTeamStats.find(
        (t) => t.team_key === actualOpponentKey,
      );
      if (opponent) {
        let myWins = 0;
        let myLosses = 0;
        let myTies = 0;
        const categories = settings.stat_categories.map((cat) => {
          const myStat = myTeam.stats.find(
            (s) => String(s.stat_id) === String(cat.stat_id),
          );
          const oppStat = opponent.stats.find(
            (s) => String(s.stat_id) === String(cat.stat_id),
          );
          const myVal = parseFloat(myStat?.value || "0");
          const oppVal = parseFloat(oppStat?.value || "0");
          const ascending = cat.sort_order === "0";

          let result: "win" | "loss" | "tie" = "tie";
          if (myVal !== oppVal) {
            result = (ascending ? myVal < oppVal : myVal > oppVal)
              ? "win"
              : "loss";
          }
          if (result === "win") myWins++;
          else if (result === "loss") myLosses++;
          else myTies++;

          return {
            category_name: cat.display_name || cat.name,
            my_value: String(myVal),
            opp_value: String(oppVal),
            result,
          };
        });

        matchup = {
          opponent_name: opponent.team_name,
          opponent_key: actualOpponentKey,
          my_wins: myWins,
          my_losses: myLosses,
          my_ties: myTies,
          categories,
        };
      }
    }

    const selectedWeek = week || scoreboard.current_week;

    return NextResponse.json({
      my_team: myTeam.team_name,
      current_week: scoreboard.current_week,
      selected_week: selectedWeek,
      actual_opponent_key: actualOpponentKey,
      matchup,
      category_results: categoryResults,
      head_to_head: headToHead,
      overall: {
        beating,
        losing_to: losingTo,
        tied_with: tiedWith,
        total: otherTeams.length,
      },
    });
  } catch (error) {
    console.error("Error fetching scoreboard:", error);
    return NextResponse.json(
      { error: "Failed to fetch scoreboard" },
      { status: 500 },
    );
  }
}
