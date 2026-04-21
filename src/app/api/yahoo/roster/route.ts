import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getTeamRoster } from "@/lib/yahoo";

export const dynamic = "force-dynamic";

function formatDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Normalize a player name for matching (lowercase, strip accents, remove suffixes)
function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s*\(.*\)\s*/, "")
    .toLowerCase()
    .trim();
}

// Fetch probable starters from MLB Stats API for a date range
async function getProbableStarters(
  startDate: string,
  endDate: string,
): Promise<Map<string, Set<string>>> {
  const url = `https://statsapi.mlb.com/api/v1/schedule?sportId=1&startDate=${startDate}&endDate=${endDate}&hydrate=probablePitcher`;
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return new Map();
    const data = await res.json();

    const starters = new Map<string, Set<string>>();
    for (const dateEntry of data.dates || []) {
      const dateStr = dateEntry.date;
      const names = new Set<string>();
      for (const game of dateEntry.games || []) {
        const away = game.teams?.away?.probablePitcher;
        const home = game.teams?.home?.probablePitcher;
        if (away?.fullName) names.add(normalizeName(away.fullName));
        if (home?.fullName) names.add(normalizeName(home.fullName));
      }
      if (names.size > 0) starters.set(dateStr, names);
    }
    return starters;
  } catch (e) {
    console.error("Error fetching MLB probable starters:", e);
    return new Map();
  }
}

function findBenchedProbableStarters(
  players: {
    name?: { full: string };
    selected_position?: { position: string };
    display_position?: string;
    position_type?: string;
  }[],
  probableNames: Set<string>,
) {
  return players.filter((player) => {
    const isBenched = player.selected_position?.position === "BN";
    const isPitcher =
      player.display_position?.includes("SP") || player.position_type === "P";
    const isStarting = player.name?.full
      ? probableNames.has(normalizeName(player.name.full))
      : false;
    return isBenched && isPitcher && isStarting;
  });
}

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);

  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const teamKey = request.nextUrl.searchParams.get("teamKey");
  if (!teamKey) {
    return NextResponse.json({ error: "teamKey is required" }, { status: 400 });
  }

  try {
    // Build date strings for today + next 6 days
    const today = new Date();
    const dates: string[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(d.getDate() + i);
      dates.push(formatDate(d));
    }

    // Fetch rosters for each day + probable starters from MLB Stats API in parallel
    const [probableStarters, ...dateRosters] = await Promise.all([
      getProbableStarters(dates[0], dates[dates.length - 1]),
      ...dates.map((date) =>
        getTeamRoster(session.accessToken!, teamKey, date),
      ),
    ]);

    // Debug: log tomorrow's pitchers with their positions
    if (dateRosters[1]) {
      for (const player of dateRosters[1].players) {
        if (
          player.position_type === "P" ||
          player.display_position?.includes("SP")
        ) {
          console.log(
            `[DEBUG] Tomorrow (${dates[1]}): ${player.name?.full}, pos=${player.selected_position?.position}, display=${player.display_position}`,
          );
        }
      }
    }

    // Today's benched starters
    const todayStarters = probableStarters.get(dates[0]);
    const benchedStarters = todayStarters
      ? findBenchedProbableStarters(dateRosters[0].players, todayStarters)
      : [];

    // Upcoming days (skip today)
    const upcoming: {
      date: string;
      pitchers: typeof benchedStarters;
    }[] = [];

    for (let i = 1; i < dateRosters.length; i++) {
      const dayStarters = probableStarters.get(dates[i]);
      if (!dayStarters) continue;
      const benched = findBenchedProbableStarters(
        dateRosters[i].players,
        dayStarters,
      );
      if (benched.length > 0) {
        upcoming.push({
          date: dates[i],
          pitchers: benched,
        });
      }
    }

    return NextResponse.json({
      team_name: dateRosters[0].team_name,
      players: dateRosters[0].players,
      benched_starters: benchedStarters,
      upcoming_benched: upcoming,
    });
  } catch (error) {
    console.error("Error fetching roster:", error);
    return NextResponse.json(
      { error: "Failed to fetch roster" },
      { status: 500 },
    );
  }
}
