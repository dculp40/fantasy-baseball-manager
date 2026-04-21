import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  getTeamRosterWithStats,
  getFreeAgentsByPosition,
  getLeagueSettings,
  type PlayerWithStats,
} from "@/lib/yahoo";

// Positions to fetch free agents for
const ROSTER_POSITIONS = ["C", "1B", "2B", "3B", "SS", "OF", "SP", "RP"];

interface StatCategory {
  stat_id: string;
  name: string;
  display_name: string;
  sort_order: string;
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
  category_scores: {
    stat_id: string;
    display_name: string;
    value: number;
    z_score: number;
    replacement_value: number;
    replacement_z_score: number;
  }[];
}

function computeZScores(
  allPlayers: PlayerWithStats[],
  categories: StatCategory[],
): Map<string, Map<string, number>> {
  // For each category, compute mean and stddev across all players
  const zScores = new Map<string, Map<string, number>>();

  for (const cat of categories) {
    const statId = String(cat.stat_id);
    const values = allPlayers
      .map((p) => p.stats[statId])
      .filter((v) => v != null && !isNaN(v));

    if (values.length === 0) continue;

    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const variance =
      values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
    const stddev = Math.sqrt(variance);

    if (stddev === 0) continue;

    const lowerIsBetter = cat.sort_order === "0";

    for (const player of allPlayers) {
      const val = player.stats[statId];
      if (val == null || isNaN(val)) continue;

      let z = (val - mean) / stddev;
      // Flip sign for lower-is-better stats (ERA, WHIP)
      if (lowerIsBetter) z = -z;

      if (!zScores.has(player.player_key)) {
        zScores.set(player.player_key, new Map());
      }
      zScores.get(player.player_key)!.set(statId, z);
    }
  }

  return zScores;
}

function getCompositeScore(
  zScores: Map<string, Map<string, number>>,
  playerKey: string,
  categories: StatCategory[],
): number {
  const playerZ = zScores.get(playerKey);
  if (!playerZ) return 0;

  let total = 0;
  let count = 0;
  for (const cat of categories) {
    const z = playerZ.get(String(cat.stat_id));
    if (z != null) {
      total += z;
      count++;
    }
  }
  return count > 0 ? total : 0;
}

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);

  if (!session?.accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const teamKey = request.nextUrl.searchParams.get("teamKey");
  const leagueKey = request.nextUrl.searchParams.get("leagueKey");

  if (!teamKey || !leagueKey) {
    return NextResponse.json(
      { error: "teamKey and leagueKey are required" },
      { status: 400 },
    );
  }

  try {
    // Fetch roster stats, league settings, and free agents in parallel
    const [rosterData, settingsData, ...faResults] = await Promise.all([
      getTeamRosterWithStats(session.accessToken, teamKey),
      getLeagueSettings(session.accessToken, leagueKey),
      ...ROSTER_POSITIONS.map((pos) =>
        getFreeAgentsByPosition(session.accessToken!, leagueKey, pos, 5),
      ),
    ]);

    const categories: StatCategory[] = settingsData.stat_categories.map(
      (c: {
        stat_id: number;
        name: string;
        display_name: string;
        sort_order: string;
      }) => ({
        stat_id: String(c.stat_id),
        name: c.name,
        display_name: c.display_name,
        sort_order: c.sort_order,
      }),
    );

    // Filter out free agents without enough playing time.
    // Small-sample pitchers (e.g. 14 IP with 0.63 ERA) get artificially
    // elite z-scores on rate stats, dominating the replacement pool.
    // Yahoo stat IDs: 50 = IP, 60 = Games (batting)
    const MIN_IP = 15;
    const MIN_GAMES_BAT = 10;
    const scoringStatIds = new Set(categories.map((c) => c.stat_id));

    function hasEnoughSample(player: PlayerWithStats): boolean {
      const ip = player.stats["50"];
      const gamesBat = player.stats["60"];
      const isPitcher = player.position_type === "P";

      if (isPitcher) {
        // Require minimum innings pitched
        return ip != null && ip >= MIN_IP;
      }
      // Batters: require minimum games or at least 3 non-zero scoring stats
      if (gamesBat != null) return gamesBat >= MIN_GAMES_BAT;
      let nonZero = 0;
      for (const [id, val] of Object.entries(player.stats)) {
        if (scoringStatIds.has(id) && val !== 0) nonZero++;
      }
      return nonZero >= 3;
    }

    // Build a map of position -> free agents (filtered by sample size)
    const faByPosition = new Map<string, PlayerWithStats[]>();
    ROSTER_POSITIONS.forEach((pos, idx) => {
      faByPosition.set(pos, (faResults[idx] || []).filter(hasEnoughSample));
    });

    // Combine all players into one pool for z-score computation
    const allFreeAgents = faResults.flat().filter(hasEnoughSample);
    const allPlayers = [...rosterData.players, ...allFreeAgents];

    // Deduplicate by player_key (a FA might appear in multiple position searches)
    const seen = new Set<string>();
    const uniquePlayers = allPlayers.filter((p) => {
      if (seen.has(p.player_key)) return false;
      seen.add(p.player_key);
      return true;
    });

    // Compute z-scores
    const zScores = computeZScores(uniquePlayers, categories);

    // Compute composite scores for all players
    const composites = new Map<string, number>();
    for (const player of uniquePlayers) {
      composites.set(
        player.player_key,
        getCompositeScore(zScores, player.player_key, categories),
      );
    }

    // Determine replacement level per position
    // = best composite score among free agents eligible at that position
    const replacementByPosition = new Map<
      string,
      { score: number; player: PlayerWithStats | null }
    >();

    for (const pos of ROSTER_POSITIONS) {
      const fas = faByPosition.get(pos) || [];
      let bestScore = -Infinity;
      let bestPlayer: PlayerWithStats | null = null;
      for (const fa of fas) {
        const score = composites.get(fa.player_key) ?? 0;
        if (score > bestScore) {
          bestScore = score;
          bestPlayer = fa;
        }
      }
      replacementByPosition.set(pos, {
        score: bestScore === -Infinity ? 0 : bestScore,
        player: bestPlayer,
      });
    }

    // Calculate VAR for each rostered player
    const playerVARs: PlayerVAR[] = rosterData.players.map((player) => {
      const positions = player.display_position.split(",").map((p) => p.trim());
      const composite = composites.get(player.player_key) ?? 0;

      // Find the highest replacement level among positions this player is eligible for
      // (the toughest position to replace = where they're most valuable)
      let bestReplacementScore = 0;
      let bestReplacementPlayer: PlayerWithStats | null = null;

      for (const pos of positions) {
        const replacement = replacementByPosition.get(pos);
        if (replacement && replacement.score > bestReplacementScore) {
          bestReplacementScore = replacement.score;
          bestReplacementPlayer = replacement.player;
        }
      }

      // If no position match was found (e.g. DH, Util), use league-wide average
      if (bestReplacementPlayer === null) {
        // Fall back to the lowest replacement level across all positions
        let fallbackScore = Infinity;
        let fallbackPlayer: PlayerWithStats | null = null;
        for (const [, repl] of replacementByPosition) {
          if (repl.score < fallbackScore) {
            fallbackScore = repl.score;
            fallbackPlayer = repl.player;
          }
        }
        bestReplacementScore = fallbackScore === Infinity ? 0 : fallbackScore;
        bestReplacementPlayer = fallbackPlayer;
      }

      const varScore = composite - bestReplacementScore;

      // Per-category breakdown
      const playerZMap = zScores.get(player.player_key);
      const replacementZMap = bestReplacementPlayer
        ? zScores.get(bestReplacementPlayer.player_key)
        : null;

      const categoryScores = categories.map((cat) => {
        const statId = String(cat.stat_id);
        return {
          stat_id: statId,
          display_name: cat.display_name,
          value: player.stats[statId] ?? 0,
          z_score: playerZMap?.get(statId) ?? 0,
          replacement_value: bestReplacementPlayer?.stats[statId] ?? 0,
          replacement_z_score: replacementZMap?.get(statId) ?? 0,
        };
      });

      return {
        player_key: player.player_key,
        name: player.name,
        editorial_team_abbr: player.editorial_team_abbr,
        display_position: player.display_position,
        position_type: player.position_type,
        selected_position: player.selected_position,
        composite_score: Math.round(composite * 100) / 100,
        replacement_level: Math.round(bestReplacementScore * 100) / 100,
        var_score: Math.round(varScore * 100) / 100,
        best_replacement: bestReplacementPlayer
          ? {
              name: bestReplacementPlayer.name,
              composite_score:
                Math.round(
                  (composites.get(bestReplacementPlayer.player_key) ?? 0) * 100,
                ) / 100,
            }
          : null,
        category_scores: categoryScores,
      };
    });

    // Sort by VAR ascending (worst value first = drop candidates at top)
    playerVARs.sort((a, b) => a.var_score - b.var_score);

    return NextResponse.json({
      team_name: rosterData.team_name,
      players: playerVARs,
      categories: categories.map((c) => ({
        stat_id: c.stat_id,
        display_name: c.display_name,
        sort_order: c.sort_order,
      })),
    });
  } catch (error) {
    console.error("Error computing VAR:", error);
    return NextResponse.json(
      { error: "Failed to compute player values" },
      { status: 500 },
    );
  }
}
