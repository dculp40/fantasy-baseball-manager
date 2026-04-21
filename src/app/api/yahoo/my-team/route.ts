import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { yahooApiRequest } from "@/lib/yahoo";

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);

  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const leagueKey = request.nextUrl.searchParams.get("leagueKey");
  if (!leagueKey) {
    return NextResponse.json({ error: "leagueKey is required" }, { status: 400 });
  }

  try {
    const data = await yahooApiRequest(
      session.accessToken,
      `/league/${leagueKey}/teams?format=json`
    );

    const fantasy = (data as Record<string, unknown>).fantasy_content as Record<string, unknown>;
    const league = (fantasy.league as unknown[]);
    const teamsSection = league[1] as Record<string, unknown>;
    const teamsRaw = teamsSection.teams as Record<string, unknown>;

    const teams: { team_key: string; name: string; is_mine: boolean }[] = [];
    const count = teamsRaw.count as number;

    for (let i = 0; i < count; i++) {
      const teamWrapper = teamsRaw[String(i)] as Record<string, unknown>;
      const team = teamWrapper.team as unknown[];
      const info = team[0] as unknown[];

      let teamKey = "";
      let teamName = "";
      let isMine = false;

      for (const item of info) {
        if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          if ("team_key" in obj) teamKey = obj.team_key as string;
          if ("name" in obj) teamName = obj.name as string;
          if ("is_owned_by_current_login" in obj) {
            isMine = obj.is_owned_by_current_login === 1 || obj.is_owned_by_current_login === "1";
          }
        }
      }

      teams.push({ team_key: teamKey, name: teamName, is_mine: isMine });
    }

    const myTeam = teams.find((t) => t.is_mine);

    return NextResponse.json({
      teams,
      my_team: myTeam || null,
    });
  } catch (error) {
    console.error("Error fetching teams:", error);
    return NextResponse.json({ error: "Failed to fetch teams" }, { status: 500 });
  }
}
