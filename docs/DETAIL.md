# Agent map

A right-sidebar tab that draws the current session as a live map. It answers one
question at a glance: *what is the agent doing right now, and what did it just
finish?*

![The map in the right sidebar](preview.png)

The panel has one look, **Pulse**: a luminous core with light arcs sweeping around
it, tinted stations, and the session's route travelling around the ring. It follows
the app theme, so dark mode looks like this:

![Dark mode](preview-dark.png)

## What you see

- **Stations** — nine fixed points around a context core: you, files, shell, web,
  agents, skills, memory, tools, hooks. Every tool call travels to the station it
  belongs to, and hooks, commands and subagents light up their own, so you see the
  shape of the work rather than a flat log.
- **Pulses** — a call in flight sends a comet down its spoke. The spoke keeps
  flowing while the call runs, a dot flashes back to the core when the result
  lands, and the station ripples once on arrival.
- **Tinted stages** — a lit station and its spoke take their own hue (sky for
  files, violet for the shell, teal for the web, orange for agents…), so a busy
  session reads by colour as well as by shape.
- **The route** — a dashed line runs along the ring from station to station in
  the order the session visited them, with a slow travelling dot while the session
  runs: it is the path the turn took, not just the current pulse.
- **Wear** — spokes thicken with use, so a session that leans on the shell or on
  file edits looks different from one that mostly reads.
- **Clock hands** — two thin hands around a running station: the inner one sweeps
  once a minute, the outer one once every ten, so a long call reads as a longer
  arc.
- **Failures** — a failed call marks its station red, and the header keeps a
  count until your next message clears it.
- **Context core** — the number in the middle is the context the last model
  response occupied, with a ring when a window size is configured: amber past
  70%, red past 90%.
- **Tokens** — the header shows the tokens this session has used so far; hover it
  for the input/output split and the number of model calls.
- **Two pages** — a switch in the header picks **Map** (the radial map plus the
  activity feed) or **Flow** (the flow chart). Each page uses the whole pane, so
  a long turn has room to breathe.

![The flow page](preview-flow.png)

- **Flow chart** — on the Flow page, the current turn as a graph, not a list.
  Each thing appears exactly once: the prompt as a card across the top, the
  model in the middle, and every station it used in two columns beside it. A
  wire is one direction of travel between two nodes, so the turn reads as the
  model calling a station and the station answering, however many times that
  happens. Solid arrows are calls, dashed arrows are replies; a wire thickens
  with use and carries a `×N` count when the same trip happened again. Wires,
  arrowheads and a coloured rail inside each box share the station's own hue,
  so the chart stays readable at a glance in both light and dark themes. On a
  narrow pane the stations stack under the model and the wires run down two
  side buses instead of squeezing three columns. The node the turn is on right
  now has a dot and a halo, and the last wire used is drawn in the accent colour.
  Every box still says what happened in it — the station, the tools that ran, the
  last argument, a `×N` count and the time spent — and a failed box is red.

- **Feed** — under the map, one row per event with `●` running, `·` done, `✕`
  failed, `◆` model, plus the duration of each call and its token growth.

## How it works

The Host half registers one session projection unit (`agentMap`). It folds the
durable session log — turns, steps, tool calls and results, model selection,
compaction, background jobs, hooks, commands and subagents — into a compact,
bounded activity feed. The browser half subscribes to that projection through
the session service and renders it; it never rescans the session log itself.

State is plain JSON with a row cap (120 rows by default), so the projection
checkpoint stays small and the panel opens instantly on a long session. The
browser receives only the fields it renders.

## Where it lives

Open the right sidebar, press the **+** tab button and pick **Agent map** (the
guide card is also called *Agent map*). The tab is per session: each session
keeps its own map, and the pane remembers whether it was open.

The narrow layout holds up in a 360 px sidebar (`preview-narrow.png`).

## Configuration

The bundle patch accepts two options:

```yaml
- insert:
    - id: dsh-agent-map
      name: dsh-agent-map
      config:
        rows: 120          # activity rows kept in the projection
        contextWindow: 0   # token window for the context ring; 0 shows the raw count
```

## Motion

The pause button stops the motion for a calmer view: no pulses, no sweeps, and
the clock hands stay at the elapsed arc. The feed still updates as events arrive.
With the system's reduced-motion setting on, the panel starts paused. An idle
panel runs no timers and no animations at all.
