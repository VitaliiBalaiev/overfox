# 🦊 Overfox

A stats overlay for **Dota 2**, in the spirit of Porofessor for League of Legends. When you load into a match, press a hotkey and Overfox shows every player's:

- winrate over the last **7 days, 30 days and 6 months**;
- most played heroes and their winrate on them;
- winrate on the hero they picked **this game**;
- **recent games** (win/loss, hero, KDA);
- the **Recent games** tab lists your last matches; click one to see the same stats for its players;
- click a player to expand their **recent matches** (KDA, duration, role) and **who in this lobby they played with** over the last 30 days;
- rank.

The panel opens and closes with **`Alt+Shift+D`** (configurable). Nothing is drawn over the game while it is closed.

## Safe by design: no injection

Overfox **does not inject into the game, does not read its memory and does not modify game files**. It only uses:

| What | Where from | How |
|---|---|---|
| Game state (draft, game, your hero) | Valve's official [Game State Integration](https://developer.valvesoftware.com/wiki/Counter-Strike:_Global_Offensive_Game_State_Integration) | Dota itself POSTs JSON to `127.0.0.1`. Overfox puts a config file into `cfg/gamestate_integration/` |
| The game server you are on | Dota's own `console.log` (`-condebug` launch option) | Reading a text file |
| All 10 players and heroes | Steam Web API `GetRealtimeStats` | Official Valve API |
| Player statistics | [OpenDota API](https://docs.opendota.com/) | Public match data |
| Double downs in your recent ranked games | Public replays on Valve's servers | The first 3 MB of each replay, once per match and never during a game |

The overlay is a separate transparent window on top of the game (like Discord or OBS overlays), not a render hook.

## Install

1. Download `Overfox-Setup-x.y.z.exe` from [Releases](../../releases/latest) and run it.
   Windows SmartScreen may say "Windows protected your PC" because the installer is not signed with a paid certificate: click **More info → Run anyway**.
2. In Dota: **Settings → Video → Display mode: Borderless Window**.
3. Steam → Dota 2 → Properties → Launch options: add `-condebug`.
4. Get a free [Steam Web API key](https://steamcommunity.com/dev/apikey) (any domain, e.g. `localhost`) and paste it in Overfox → **Settings**.
5. Restart Dota and press `Alt+Shift+D` in a match.

**Updates are automatic:** Overfox checks GitHub Releases on start and every 3 hours, downloads new versions in the background and installs them on the next restart.

Roles and parties are estimates. The role comes from the lane and last hits (only core/support until OpenDota parses the match). "Likely party" means two players on the same team now who were in a party together in at least two games and in at least half of their shared games of the last 30 days.

Players who have *Expose Public Match Data* turned off in Dota show up as private — nobody has their stats.

## Troubleshooting

The **Log** tab shows what Overfox sees. The same log is saved to `%APPDATA%\Overfox\overfox.log`, and the last game-state packet from Dota to `%APPDATA%\Overfox\last-gsi.json`.

## Development

```bash
npm install
npm run dev        # run with hot reload
npm run dev:web    # UI only, in a browser, with fake data
npm run typecheck
npm run dist       # build the installer locally → release/
```

Test instance next to an installed copy (GSI port 53099, never touches the Dota folder):

```powershell
$env:OVERFOX_TEST=1; npm run dev
```

Layout:

```
src/main/        Electron main: GSI server, log reader, Steam API, OpenDota, overlay, tray, updates
src/preload/     IPC bridge
src/renderer/    React UI: overlay.html (panel over the game), index.html (main window)
src/shared/      shared types
```

### Releasing

```bash
npm version patch          # 0.2.0 → 0.2.1, creates a commit and a tag
git push --follow-tags     # GitHub Actions builds the installer and publishes the Release
```

## License

MIT. Not affiliated with Valve Corporation. Dota 2 is a trademark of Valve Corporation.
