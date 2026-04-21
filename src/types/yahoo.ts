export interface YahooLeague {
  league_key: string;
  league_id: string;
  name: string;
  num_teams: number;
  scoring_type: string;
  current_week: number;
  start_week: number;
  end_week: number;
  season: string;
}

export interface YahooTeam {
  team_key: string;
  team_id: string;
  name: string;
  is_owned_by_current_login: boolean;
  team_logos?: { team_logo: { url: string } }[];
}

export interface YahooPlayer {
  player_key: string;
  player_id: string;
  name: {
    full: string;
    first: string;
    last: string;
  };
  editorial_team_abbr: string;
  display_position: string;
  position_type: string;
  selected_position: {
    position: string;
  };
  starting_status?: {
    is_starting: boolean;
    date: string;
  };
  opponent?: string;
  game_time?: string;
}

export interface YahooStatCategory {
  stat_id: number;
  name: string;
  display_name: string;
  sort_order: string; // "1" = higher is better, "0" = lower is better
}

export interface YahooTeamStats {
  team_key: string;
  team_name: string;
  stats: { stat_id: number; value: string }[];
}

export interface YahooMatchup {
  week: number;
  teams: YahooTeamStats[];
}

export interface BenchedPitcher {
  player: YahooPlayer;
  is_starting: boolean;
  opponent: string;
  game_time: string;
}

export interface WeeklyComparison {
  my_team: string;
  current_week: number;
  category_results: CategoryResult[];
  total_wins_against: { team_name: string; wins: number; losses: number; ties: number }[];
  overall_record: { beating: number; losing_to: number; tied_with: number };
}

export interface CategoryResult {
  category_name: string;
  my_value: string;
  rank: number;
  total_teams: number;
}
