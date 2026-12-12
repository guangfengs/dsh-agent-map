# Changelog

All notable changes to `dsh-agent-map` are recorded here.

## 1.2.0

### Fixed

- **Pause really pauses.** The pause button stopped the clock but left the SMIL animations running, and `prefers-reduced-motion` could not reach them either. Paused (or reduced-motion) panels now draw a still picture: no pulses, no sweeps, and the clock hands stay at the elapsed arc.
- **Injected reminders no longer clear the failure count.** A system reminder arriving as a user turn reset the header's error badge; only a message you typed clears it now. A message that merely starts with `<` (pasted HTML, for example) is no longer mistaken for an injected reminder.
- **The hooks station lights up.** Hook, command and subagent rows were left out of the map's statistics, so the hooks station never showed activity. They now count, wear their spoke and appear in the flow page.
- **Overlapping hooks and commands close correctly.** Each bucket kind kept a single open row, so a second hook overwrote the first and left it running forever. Every kind now keeps a stack, closes by name when the result names one, and a turn end closes whatever never reported back.
- **A result that lands after the turn ended is no longer lost.** Such a row was marked interrupted and the late result was dropped; it now corrects its row.
- **Calls without a call id close in order** instead of staying open until the row cap trims them.
- **The panel keeps listening.** The subscription retried once after 1.2 s and gave up; it now keeps looking, with a growing gap, until the session binding is there.

### Changed

- **Idle panels do no work.** The clock only runs while something is in flight or still glowing, the flow graph is memoised, finished feed rows no longer re-render on every tick, and the core glow and route dot only animate while the session runs.
- **Smaller wire frames.** The browser half now receives only the fields it reads instead of the whole projection state.
- **MCP tools are routed by server.** Everything named `mcp__*` used to land on the memory station; a server is now matched by what it does (browser and search to web, git and filesystem to files, and so on).
- **Flow page.** The prompt hands off to the model with a straight vertical wire, and wire counts sit near the station end instead of piling up at the hub.
- **Accessibility.** The map is hidden from assistive technology (the feed and the live status line carry the same information), the status line is a polite live region, and the pause button uses an icon instead of a font glyph.
- **The crash fallback is localized.**
- **The language can change without a reload** when the host exposes its active locale.

### Added

- A cumulative token badge in the header, with the input/output split in its tooltip.
- Unit tests for the projection fold (`npm test`) and a CI workflow that runs them on Node 18, 20 and 22.
- This changelog.

### Removed

- About 3.5 KB of styles left over from retired skins, the single-skin switch, and copy for row kinds that were never emitted.

## 1.1.0

- Tighter narrow layout and a centred flow page.
- Documented the npm install command.

## 1.0.0

- First release: a live map of the session in the right sidebar.
