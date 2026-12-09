# NFTA Match Simulator

A separate event-based football match simulator for Super League. This app lives in `match-simulator/` and does not replace the existing Super League results site.

## Current features
- Home/away match setup, competition, round and venue
- Starting XI and substitutes for both teams
- Formation, style, pressing, build-up and attacking-width settings
- Event-based match progression (no every-minute spam)
- Goals, assists, shots, saves, tackles, interceptions, cards, offsides, VAR and corners
- Injury stoppage with substitution selection; injury state is saved and restored
- Player match statistics, ratings and a Man of the Match selection
- Supabase match archive with load/restore

## Player input format

Enter one player per line:

```text
Player Name | POS | OVR | AGE | CONDITION | INJURY_RISK_BONUS
```

Example:

```text
Manuel Neuer | GK | 88 | 39 | 92
Virgil van Dijk | CB | 87 | 34 | 90
Declan Rice | DM | 87 | 26 | 95
```

Supported positions: GK, CB, LB, RB, LWB, RWB, DM, CDM, CM, AM, CAM, LM, RM, LW, RW, ST, CF.

OVR is treated as the player's base ability; the engine does not add a name-recognition bonus. Condition affects effective ability during the match. Age is used in the injury-risk calculation. Substitute players receive the configured reduction in injury risk.

## Match workflow
1. Create a new match.
2. Enter 11 starters and optional substitutes for both teams.
3. Apply both teams' tactics.
4. Kick off and advance by major moments.
5. At half-time, start the second half; if an injury occurs, choose a substitute before play resumes.
6. Finish the match and review the player report. Saved matches can be restored from the archive.

## Stack
- Vite
- Supabase JavaScript client
- Supabase tables: `live_matches`, `live_match_events`, `live_match_player_stats`

## Prototype and security notes
This is an evolving prototype. The current Supabase policies were configured for a private test environment and allow broad access through the public client. Do not use real private data or expose the app widely until authentication, per-user/team ownership and stricter Row Level Security policies are implemented and verified. The match engine is a heuristic simulation, not a validated professional performance model.
