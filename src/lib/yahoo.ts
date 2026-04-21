/* eslint-disable @typescript-eslint/no-explicit-any */
const YAHOO_API_BASE = "https://fantasysports.yahooapis.com/fantasy/v2";

export async function yahooApiRequest(
  accessToken: string,
  endpoint: string,
): Promise<unknown> {
  const url = `${YAHOO_API_BASE}${endpoint}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text();
    console.error(`Yahoo API error [${res.status}]: ${text}`);
    throw new Error(`Yahoo API error: ${res.status}`);
  }

  return res.json();
}

export async function getUserLeagues(accessToken: string) {
  // game_keys=mlb gets current MLB season
  const data = await yahooApiRequest(
    accessToken,
    "/users;use_login=1/games;game_keys=mlb/leagues?format=json",
  );
  return parseLeagues(data);
}

export async function getTeamRoster(
  accessToken: string,
  teamKey: string,
  date?: string,
) {
  const dateParam = date ? `;date=${date}` : "";
  const data = await yahooApiRequest(
    accessToken,
    `/team/${teamKey}/roster/players${dateParam}?format=json`,
  );
  return parseRoster(data);
}

export async function getLeagueScoreboard(
  accessToken: string,
  leagueKey: string,
  week?: number,
) {
  const weekParam = week ? `;week=${week}` : "";
  const data = await yahooApiRequest(
    accessToken,
    `/league/${leagueKey}/scoreboard${weekParam}?format=json`,
  );
  return parseScoreboard(data);
}

export async function getLeagueSettings(
  accessToken: string,
  leagueKey: string,
) {
  const data = await yahooApiRequest(
    accessToken,
    `/league/${leagueKey}/settings?format=json`,
  );
  return parseSettings(data);
}

export async function getLeagueStandings(
  accessToken: string,
  leagueKey: string,
) {
  const data = await yahooApiRequest(
    accessToken,
    `/league/${leagueKey}/standings?format=json`,
  );
  return parseStandings(data);
}

export interface PlayerWithStats {
  player_key: string;
  player_id: string;
  name: string;
  editorial_team_abbr: string;
  display_position: string;
  position_type: string;
  selected_position: string;
  stats: Record<string, number>;
}

export async function getTeamRosterWithStats(
  accessToken: string,
  teamKey: string,
): Promise<{ players: PlayerWithStats[]; team_name: string }> {
  const data = await yahooApiRequest(
    accessToken,
    `/team/${teamKey}/roster/players/stats;type=season?format=json`,
  );
  return parseRosterWithStats(data);
}

export async function getFreeAgentsByPosition(
  accessToken: string,
  leagueKey: string,
  position: string,
  count: number = 5,
): Promise<PlayerWithStats[]> {
  const data = await yahooApiRequest(
    accessToken,
    `/league/${leagueKey}/players;status=FA;position=${position};sort=AR;count=${count}/stats;type=season?format=json`,
  );
  return parseFreeAgents(data);
}

// --- Parsing helpers ---
// Yahoo's JSON format is deeply nested and inconsistent; these extract the data we need.

function parseLeagues(data: unknown): {
  league_key: string;
  name: string;
  num_teams: number;
  current_week: number;
  season: string;
  league_id: string;
  scoring_type: string;
}[] {
  try {
    const fantasy = (data as any).fantasy_content;
    const users = fantasy.users[0].user;
    const games = users[1].games;
    const leagues: any[] = [];

    for (let i = 0; i < games.count; i++) {
      const game = games[i].game;
      const gameLeagues = game[1]?.leagues;
      if (!gameLeagues) continue;
      for (let j = 0; j < gameLeagues.count; j++) {
        const league = gameLeagues[j].league[0];
        leagues.push({
          league_key: league.league_key,
          league_id: league.league_id,
          name: league.name,
          num_teams: league.num_teams,
          current_week: league.current_week,
          season: league.season,
          scoring_type: league.scoring_type,
        });
      }
    }
    return leagues;
  } catch (e) {
    console.error("Error parsing leagues:", e);
    return [];
  }
}

// Search a Yahoo player info array for a field by key name
function findField(info: any[], key: string): any {
  for (const item of info) {
    if (item && typeof item === "object" && key in item) {
      return item[key];
    }
  }
  return undefined;
}

function parseRoster(data: unknown): { players: any[]; team_name: string } {
  try {
    const fantasy = (data as any).fantasy_content;
    const team = fantasy.team;
    const teamInfo = team[0];
    const teamName = findField(teamInfo, "name") || "My Team";
    const roster = team[1]?.roster;
    const playersRaw = roster["0"]?.players || roster.players;
    const players: any[] = [];

    if (!playersRaw) return { players: [], team_name: teamName };

    for (let i = 0; i < playersRaw.count; i++) {
      const p = playersRaw[i]?.player;
      if (!p) continue;

      const info = p[0];

      // Parse selected_position from the position array
      const selectedPosArray = p[1]?.selected_position;
      let selectedPosition = "";
      if (Array.isArray(selectedPosArray)) {
        for (const item of selectedPosArray) {
          if (item?.position) {
            selectedPosition = item.position;
            break;
          }
        }
      }

      const nameData = findField(info, "name");
      const rawStartingStatus = findField(info, "starting_status");

      const player = {
        player_key: findField(info, "player_key") || "",
        player_id: findField(info, "player_id") || "",
        name: {
          full: nameData?.full || "",
          first: nameData?.first || "",
          last: nameData?.last || "",
        },
        editorial_team_abbr: findField(info, "editorial_team_abbr") || "",
        display_position: findField(info, "display_position") || "",
        position_type: findField(info, "position_type") || "",
        selected_position: {
          position: selectedPosition,
        },
        starting_status: rawStartingStatus
          ? {
              is_starting:
                rawStartingStatus.is_starting === "1" ||
                rawStartingStatus.is_starting === 1,
              date: rawStartingStatus.date || "",
            }
          : null,
      };

      players.push(player);
    }

    return { players, team_name: teamName };
  } catch (e) {
    console.error("Error parsing roster:", e);
    return { players: [], team_name: "My Team" };
  }
}

function parseScoreboard(data: unknown): {
  matchups: any[];
  current_week: number;
} {
  try {
    const fantasy = (data as any).fantasy_content;
    const league = fantasy.league;
    const leagueInfo = league[0];
    const scoreboard = league[1]?.scoreboard;
    const matchupsRaw = scoreboard["0"]?.matchups || scoreboard.matchups;
    const matchups: any[] = [];

    if (!matchupsRaw)
      return { matchups: [], current_week: leagueInfo.current_week };

    for (let i = 0; i < matchupsRaw.count; i++) {
      const m = matchupsRaw[i]?.matchup;
      if (!m) continue;

      const teams: any[] = [];
      const teamsRaw = m["0"]?.teams || m.teams;

      if (teamsRaw) {
        for (let j = 0; j < teamsRaw.count; j++) {
          const t = teamsRaw[j]?.team;
          if (!t) continue;
          const teamInfo = t[0];
          const teamStats = t[1]?.team_stats?.stats;

          teams.push({
            team_key: teamInfo[0]?.team_key,
            team_name: teamInfo[2]?.name,
            stats: (teamStats || []).map((s: any) => ({
              stat_id: s.stat?.stat_id,
              value: s.stat?.value,
            })),
          });
        }
      }

      matchups.push({
        week: m.week,
        teams,
      });
    }

    return { matchups, current_week: leagueInfo.current_week };
  } catch (e) {
    console.error("Error parsing scoreboard:", e);
    return { matchups: [], current_week: 0 };
  }
}

function parseSettings(data: unknown): { stat_categories: any[] } {
  try {
    const fantasy = (data as any).fantasy_content;
    const league = fantasy.league;
    const settings = league[1]?.settings;
    const cats = settings[0]?.stat_categories?.stats || [];

    const stat_categories = cats
      .map((s: any) => ({
        stat_id: s.stat?.stat_id,
        name: s.stat?.name,
        display_name: s.stat?.display_name,
        sort_order: s.stat?.sort_order,
        is_only_display_stat: s.stat?.is_only_display_stat === "1",
      }))
      .filter((s: any) => !s.is_only_display_stat);

    return { stat_categories };
  } catch (e) {
    console.error("Error parsing settings:", e);
    return { stat_categories: [] };
  }
}

function parseStandings(data: unknown): { teams: any[] } {
  try {
    const fantasy = (data as any).fantasy_content;
    const league = fantasy.league;
    const standings = league[1]?.standings;
    const teamsRaw = standings[0]?.teams || standings.teams;
    const teams: any[] = [];

    if (!teamsRaw) return { teams: [] };

    for (let i = 0; i < teamsRaw.count; i++) {
      const t = teamsRaw[i]?.team;
      if (!t) continue;
      const info = t[0];
      const teamStandings = t[1]?.team_standings;

      teams.push({
        team_key: info[0]?.team_key,
        team_id: info[1]?.team_id,
        name: info[2]?.name,
        is_owned_by_current_login:
          info.some?.(
            (item: any) =>
              item?.is_owned_by_current_login === "1" ||
              item?.is_owned_by_current_login === 1,
          ) || false,
        rank: teamStandings?.rank,
        wins: teamStandings?.outcome_totals?.wins,
        losses: teamStandings?.outcome_totals?.losses,
        ties: teamStandings?.outcome_totals?.ties,
      });
    }

    return { teams };
  } catch (e) {
    console.error("Error parsing standings:", e);
    return { teams: [] };
  }
}

function extractPlayerWithStats(p: any): PlayerWithStats | null {
  try {
    const info = p[0];
    const playerStats = p[1]?.player_stats?.stats || [];
    const selectedPos = p[1]?.selected_position?.[1]?.selected_position;

    const stats: Record<string, number> = {};
    for (const s of playerStats) {
      if (s.stat?.stat_id != null && s.stat?.value != null) {
        const raw = s.stat.value;
        // Yahoo returns "-" for players with no stats; skip those
        if (raw === "-" || raw === "") continue;
        const num = parseFloat(raw);
        if (!isNaN(num)) {
          stats[String(s.stat.stat_id)] = num;
        }
      }
    }

    let name = "";
    let displayPosition = "";
    let positionType = "";
    let editorialTeamAbbr = "";
    let playerKey = "";
    let playerId = "";

    for (const item of info) {
      if (!item || typeof item !== "object") continue;
      if ("player_key" in item) playerKey = item.player_key;
      if ("player_id" in item) playerId = String(item.player_id);
      if ("name" in item) name = item.name?.full || "";
      if ("display_position" in item) displayPosition = item.display_position;
      if ("position_type" in item) positionType = item.position_type;
      if ("editorial_team_abbr" in item)
        editorialTeamAbbr = item.editorial_team_abbr;
    }

    return {
      player_key: playerKey,
      player_id: playerId,
      name,
      editorial_team_abbr: editorialTeamAbbr,
      display_position: displayPosition,
      position_type: positionType,
      selected_position: selectedPos?.position || "",
      stats,
    };
  } catch {
    return null;
  }
}

function parseRosterWithStats(data: unknown): {
  players: PlayerWithStats[];
  team_name: string;
} {
  try {
    const fantasy = (data as any).fantasy_content;
    const team = fantasy.team;
    const teamInfo = team[0];
    const teamName = teamInfo[2]?.name || "My Team";
    const roster = team[1]?.roster;
    const playersRaw = roster["0"]?.players || roster.players;
    const players: PlayerWithStats[] = [];

    if (!playersRaw) return { players: [], team_name: teamName };

    for (let i = 0; i < playersRaw.count; i++) {
      const p = playersRaw[i]?.player;
      if (!p) continue;
      const player = extractPlayerWithStats(p);
      if (player) players.push(player);
    }

    return { players, team_name: teamName };
  } catch (e) {
    console.error("Error parsing roster with stats:", e);
    return { players: [], team_name: "My Team" };
  }
}

function parseFreeAgents(data: unknown): PlayerWithStats[] {
  try {
    const fantasy = (data as any).fantasy_content;
    const league = fantasy.league;
    const playersSection = league[1]?.players;
    const players: PlayerWithStats[] = [];

    if (!playersSection) return [];

    for (let i = 0; i < playersSection.count; i++) {
      const p = playersSection[i]?.player;
      if (!p) continue;
      const player = extractPlayerWithStats(p);
      if (player) players.push(player);
    }

    return players;
  } catch (e) {
    console.error("Error parsing free agents:", e);
    return [];
  }
}
