/**
 * Host half of `dsh-agent-map`.
 *
 * One session projection unit folds the durable session log into a compact
 * activity feed: which station the agent is touching (model / files / shell /
 * web / agents / skills / memory / tools / hooks), when each call started and
 * ended, whether it failed, and how many tokens the turn used. The browser
 * half renders that feed as a live radial map beside the chat.
 *
 * Design rules taken from `docs/subsystems/session-projection.md`:
 * - the session log is the only source of truth; this state is a derived cache;
 * - `apply` is pure and synchronous and returns the SAME reference for events
 *   it ignores (Object.is gates the change feed);
 * - state is plain JSON so the projection checkpoint can persist it;
 * - readers tolerate a checkpoint written by an older version (a bucket used
 *   to hold one id, and calls had no fallback queue).
 *
 * The wire schema pair is a duck-typed `{ parse }` (the erased runtime shape the
 * projection registry uses), which keeps this bundle dependency-free.
 */

/** Per-tool station assignment. Unknown tools land on `tools`. */
const STATION_BY_TOOL = new Map([
  // files
  ['read', 'files'], ['write', 'files'], ['edit', 'files'], ['glob', 'files'],
  ['grep', 'files'], ['ls', 'files'], ['list', 'files'], ['notebook_read', 'files'],
  ['notebook_edit', 'files'], ['str_replace', 'files'], ['apply_patch', 'files'],
  ['office_read', 'files'], ['office_write', 'files'], ['office_render', 'files'],
  ['office_convert', 'files'], ['office_recalculate', 'files'],
  ['workspace_files', 'files'], ['workspace_dependencies', 'files'],
  // shell
  ['bash', 'shell'], ['shell', 'shell'], ['pwsh', 'shell'], ['powershell', 'shell'],
  ['job_output', 'shell'], ['job_kill', 'shell'], ['job_list', 'shell'],
  ['terminal_open', 'shell'], ['terminal_send', 'shell'], ['terminal_read', 'shell'],
  ['terminal_close', 'shell'], ['terminal_list', 'shell'], ['terminal_signal', 'shell'],
  ['user_terminal_list', 'shell'], ['user_terminal_read', 'shell'],
  // network
  ['web_search', 'web'], ['web_fetch', 'web'],
  // agents
  ['agent', 'agents'], ['subagent', 'agents'], ['subagent_fork', 'agents'],
  ['send_message', 'agents'], ['wait_agent', 'agents'], ['list_agents', 'agents'],
  ['workflow', 'agents'], ['subagent_control', 'agents'],
  // skills and commands
  ['skill', 'skills'], ['command', 'skills'], ['run_command', 'skills'],
  // memory / planning
  ['mnemon_recall', 'memory'], ['mnemon_remember', 'memory'], ['mnemon_forget', 'memory'],
  ['mnemon_link', 'memory'], ['mnemon_related', 'memory'], ['mnemon_status', 'memory'],
  ['mnemon_runtime_memory', 'memory'], ['mnemon_view_route', 'memory'],
  ['mnemon_view_action', 'memory'], ['mnemon_document_search', 'memory'],
  ['mnemon_document_create', 'memory'], ['mnemon_document_manage', 'memory'],
  ['mnemon_memory_bodies', 'memory'], ['mnemon_memory_body_create', 'memory'],
  ['mnemon_memory_body_update', 'memory'], ['mnemon_memory_body_merge', 'memory'],
  ['notes_list', 'memory'], ['notes_get', 'memory'], ['notes_create', 'memory'],
  ['notes_update', 'memory'], ['notes_delete', 'memory'], ['notes_set_pinned', 'memory'],
  ['todo_write', 'memory'], ['create_goal', 'memory'], ['update_goal', 'memory'],
  ['get_goal', 'memory'], ['schedule_create', 'memory'], ['schedule_edit', 'memory'],
  ['schedule_list', 'memory'], ['schedule_view', 'memory'],
  // everything else is a plain tool, hooks have their own station
  ['plugin_manager', 'tools'], ['present', 'tools'], ['ask_user_question', 'tools'],
  ['create_worktree', 'tools'], ['working_directory', 'tools'],
])

/** Field order used to build the short argument hint shown next to a call. */
const HINT_FIELDS = [
  'command', 'cmd', 'path', 'file_path', 'filePath', 'target', 'pattern', 'query',
  'url', 'name', 'description', 'prompt', 'skill', 'agent',
]

/** Row kinds the map panel renders. */
const MAX_ROWS_DEFAULT = 120
const HINT_MAX = 44

/** Erased schema shape the projection registry parses with. */
const passthrough = { parse: (value) => value }

/** One wire frame per state, so the same state always yields the same frame. */
const views = new WeakMap()

/** MCP tools are named `mcp__<server>__<tool>`; route them by what the server does. */
const MCP_SERVER_STATION = [
  [/(^|[-_])(browser|web|search|fetch|http|crawl)/, 'web'],
  [/(^|[-_])(shell|terminal|exec|bash|process)/, 'shell'],
  [/(^|[-_])(fs|filesystem|files|git|github|gitlab|repo|workspace)/, 'files'],
  [/(^|[-_])(memory|memories|mnemon|notes|knowledge|recall)/, 'memory'],
  [/(^|[-_])(agents?|subagent|workflow)/, 'agents'],
  [/(^|[-_])(skills?|commands?)/, 'skills'],
  [/(^|[-_])hooks?/, 'hooks'],
]

/** @returns the station of one MCP server name, from the words it is built from. */
function mcpStationOf(server) {
  for (const [pattern, station] of MCP_SERVER_STATION) {
    if (pattern.test(server)) return station
  }
  return 'tools'
}

/**
 * Resolve the station a tool call belongs to.
 * @param name - tool name from `tool/call`.
 * @returns station key understood by the browser half.
 */
function stationOf(name) {
  const key = String(name || '').toLowerCase()
  const exact = STATION_BY_TOOL.get(key)
  if (exact !== undefined) return exact
  if (key.startsWith('mcp__')) {
    const parts = key.split('__')
    return parts.length > 2 && parts[1] !== '' ? mcpStationOf(parts[1]) : 'tools'
  }
  if (key.includes('mnemon')) return 'memory'
  if (key.startsWith('job_') || key.includes('terminal')) return 'shell'
  if (key.startsWith('office_')) return 'files'
  if (key.startsWith('web_')) return 'web'
  if (key.includes('subagent') || key.includes('agent') || key.includes('workflow')) return 'agents'
  if (key.includes('hook')) return 'hooks'
  return 'tools'
}

/**
 * Build the one-line argument hint: the first recognized scalar field, clipped.
 * @param raw - the `tool/call` arguments JSON string.
 * @returns a short label, or undefined when nothing useful is present.
 */
function hintOf(raw) {
  if (typeof raw !== 'string' || raw === '') return undefined
  let value
  try {
    value = JSON.parse(raw)
  } catch {
    return raw.replace(/\s+/g, ' ').slice(0, HINT_MAX)
  }
  if (value === null || typeof value !== 'object') return undefined
  for (const field of HINT_FIELDS) {
    const candidate = value[field]
    if (typeof candidate === 'string' && candidate.trim() !== '') {
      return candidate.replace(/\s+/g, ' ').trim().slice(0, HINT_MAX)
    }
  }
  return undefined
}

/**
 * The plain text of a message payload, collapsed onto one line.
 * @param data - user/message event data.
 * @returns the text, or undefined when the message carries none.
 */
function messageTextOf(data) {
  const content = data && data.content
  if (!Array.isArray(content)) return undefined
  const text = content
    .map((part) => (part && part.type === 'text' && typeof part.text === 'string' ? part.text : ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text === '' ? undefined : text
}

/**
 * Text the host injected into the user turn rather than something the person
 * typed: a framework tag such as `<system-reminder>`. A plain tag like `<div>`
 * is left alone, so pasted HTML still shows in the feed.
 */
function isInjected(text) {
  return /^<(?:[a-z][a-z0-9]*(?:-[a-z0-9]+)+|system|env|context|instructions|reminder|attachment|file|tool-result|local-command|command-message)\b/i.test(text)
}

/**
 * Cut a string to `limit` characters, ending in an ellipsis when it does not fit.
 * @param value - source text.
 * @param limit - maximum length.
 * @returns the possibly shortened text.
 */
function truncate(value, limit = HINT_MAX) {
  return value.length <= limit ? value : `${value.slice(0, limit - 1)}\u2026`
}

/** The call id of a tool result rides on the tool message, not the envelope. */
function callIdOf(data) {
  if (data === null || typeof data !== 'object') return undefined
  if (typeof data.callId === 'string') return data.callId
  const message = data.message
  if (message === null || typeof message !== 'object') return undefined
  if (typeof message.toolCallId === 'string') return message.toolCallId
  const source = message.source
  if (source !== null && typeof source === 'object' && typeof source.callId === 'string') return source.callId
  return undefined
}

/**
 * Read a model name out of any of the selection/usage payload shapes.
 * @param data - event data.
 * @returns a display name, or undefined.
 */
function modelNameOf(data) {
  if (data === null || data === undefined) return undefined
  const candidate = data.model ?? data.name ?? data.id
  if (typeof candidate === 'string') return candidate
  if (candidate !== null && typeof candidate === 'object') {
    const inner = candidate.id ?? candidate.name ?? candidate.model
    if (typeof inner === 'string') return inner
  }
  return undefined
}

/** @returns the empty unit state. */
function initialState(maxRows) {
  return {
    max: maxRows,
    turn: 0,
    step: 0,
    running: false,
    turnStart: 0,
    turnRow: undefined,
    turnSeq: 0,
    model: '',
    next: 1,
    rows: [],
    jobs: 0,
    jobSince: 0,
    pending: {},
    queue: [],
    open: { model: [], compact: [], hook: [], cmd: [] },
    wear: {},
    errors: 0,
    usage: { input: 0, output: 0, calls: 0 },
    contextTokens: 0,
    window: 0,
  }
}

/** Copy-on-write header for one fold step. */
function begin(state) {
  return {
    ...state,
    rows: state.rows.slice(),
    pending: { ...state.pending },
    queue: Array.isArray(state.queue) ? state.queue.slice() : [],
    open: { ...state.open },
    wear: { ...state.wear },
    usage: { ...state.usage },
  }
}

/**
 * Append one row, trimming the oldest once the cap is reached.
 * @returns the new row id.
 */
function addRow(state, row) {
  const id = state.next
  state.next = id + 1
  state.rows.push({ ...row, id })
  if (state.rows.length > state.max) state.rows.splice(0, state.rows.length - state.max)
  return id
}

/**
 * Patch one row in place (copy-on-write: the array was already copied by begin).
 * @returns the patched row, or undefined when it was trimmed away.
 */
function patchRow(state, id, fields) {
  for (let i = state.rows.length - 1; i >= 0; i -= 1) {
    if (state.rows[i].id === id) {
      const next = { ...state.rows[i], ...fields }
      state.rows[i] = next
      return next
    }
  }
  return undefined
}

/** Row kinds that stay open until a matching event closes them. */
const BUCKET_KINDS = ['model', 'compact', 'hook', 'cmd']

/** @returns the row with this id, or undefined when it was trimmed away. */
function rowOf(state, id) {
  for (let i = state.rows.length - 1; i >= 0; i -= 1) {
    if (state.rows[i].id === id) return state.rows[i]
  }
  return undefined
}

/**
 * The ids opened for one bucket kind, oldest first. A checkpoint written
 * before 1.2.0 kept a single id here, so a number reads as a one-item stack.
 */
function stackOf(state, kind) {
  const open = state.open === null || typeof state.open !== 'object' ? undefined : state.open[kind]
  if (Array.isArray(open)) return open
  return typeof open === 'number' ? [open] : []
}

/** Remember a newly opened row for its kind. */
function pushOpen(state, kind, id) {
  state.open = { ...state.open, [kind]: [...stackOf(state, kind), id] }
}

/** Close one row only while it is still open; a row that already ended keeps its time. */
function closeRow(state, id, at, fields) {
  const row = rowOf(state, id)
  if (row === undefined || row.t1 !== undefined) return false
  patchRow(state, id, { t1: at, ...fields })
  return true
}

/** @returns the call row that carries this call id, even after it was closed. */
function findCallRow(state, callId) {
  for (let i = state.rows.length - 1; i >= 0; i -= 1) {
    const row = state.rows[i]
    if (row.k === 'call' && row.cid === callId) return row
  }
  return undefined
}

/** @returns the oldest call row that had no call id and is still open. */
function dequeue(state) {
  for (const id of Array.isArray(state.queue) ? state.queue : []) {
    const row = rowOf(state, id)
    if (row !== undefined && row.t1 === undefined) return id
  }
  return undefined
}

/** Open a bucket row (compaction, hook, command) and remember its id. */
function openBucket(state, kind, at, name) {
  const id = addRow(state, { k: kind, t0: at, n: name })
  pushOpen(state, kind, id)
  return id
}

/**
 * Close the oldest row opened for this bucket kind. When the result names the
 * bucket, the oldest row with that name wins, so overlapping hooks close right.
 * @returns whether a row was still open to close.
 */
function closeBucket(state, kind, at, fields, name) {
  const stack = stackOf(state, kind)
  if (stack.length === 0) return false
  let index = 0
  if (typeof name === 'string' && name !== '') {
    const named = stack.findIndex((id) => {
      const row = rowOf(state, id)
      return row !== undefined && row.n === name
    })
    if (named >= 0) index = named
  }
  state.open = { ...state.open, [kind]: stack.filter((_, i) => i !== index) }
  return closeRow(state, stack[index], at, fields)
}

/**
 * Fold one session event into the activity feed.
 * @param state - previous unit state.
 * @param event - durable session event envelope `{ type, seq, time, data }`.
 * @returns the next state, or the same reference when the event is ignored.
 */
function fold(state, event) {
  const data = event.data ?? {}
  const at = typeof event.time === 'number' ? event.time : Date.now()
  switch (event.type) {
    case 'turn/start': {
      const s = begin(state)
      s.turn = typeof data.turn === 'number' ? data.turn : s.turn
      s.step = 0
      s.running = true
      s.turnStart = at
      s.turnSeq = s.next
      s.turnRow = addRow(s, { k: 'turn', t0: at, n: s.turn })
      return s
    }
    case 'turn/end': {
      const queue = Array.isArray(state.queue) ? state.queue : []
      const buckets = BUCKET_KINDS.some((kind) => stackOf(state, kind).length > 0)
      if (!state.running && Object.keys(state.pending).length === 0 && queue.length === 0 && !buckets) return state
      const s = begin(state)
      s.running = false
      const ok = data.reason === undefined || data.reason === 'completed'
      if (s.turnRow !== undefined) patchRow(s, s.turnRow, { t1: at, ok })
      s.turnRow = undefined
      // whatever is still open when the turn ends never reported back
      for (const kind of BUCKET_KINDS) {
        for (const id of stackOf(s, kind)) {
          closeRow(s, id, at, kind === 'model' ? {} : { ok: false, e: 'interrupted' })
        }
      }
      s.open = { model: [], compact: [], hook: [], cmd: [] }
      for (const id of Object.values(s.pending)) closeRow(s, id, at, { ok: false, e: 'interrupted' })
      s.pending = {}
      for (const id of queue) closeRow(s, id, at, { ok: false, e: 'interrupted' })
      s.queue = []
      return s
    }
    case 'step/start': {
      const s = begin(state)
      s.step = typeof data.step === 'number' ? data.step : s.step
      pushOpen(s, 'model', addRow(s, {
        k: 'model', t0: at, n: s.model || '', turn: s.turn, step: s.step,
      }))
      return s
    }
    case 'step/end': {
      const stack = stackOf(state, 'model')
      if (stack.length === 0) return state
      const s = begin(state)
      s.open = { ...s.open, model: stack.slice(1) }
      closeRow(s, stack[0], at, {})
      return s
    }
    case 'assistant/message': {
      const usage = data.usage
      const stack = stackOf(state, 'model')
      const current = stack[stack.length - 1]
      if (current === undefined && usage === undefined) return state
      const s = begin(state)
      if (current !== undefined) {
        patchRow(s, current, {
          t1: at,
          ok: data.interrupted === true ? false : undefined,
          tok: usage === undefined ? undefined : (usage.inputTokens || 0) + (usage.outputTokens || 0),
        })
      }
      if (usage !== undefined) {
        s.usage.input += usage.inputTokens || 0
        s.usage.output += usage.outputTokens || 0
        s.usage.calls += 1
        s.contextTokens = (usage.inputTokens || 0) + (usage.cacheReadTokens || 0) + (usage.outputTokens || 0)
      }
      return s
    }
    case 'tool/call': {
      const name = typeof data.name === 'string' && data.name !== '' ? data.name : 'tool'
      const station = stationOf(name)
      const callId = typeof data.callId === 'string' && data.callId !== '' ? data.callId : undefined
      const s = begin(state)
      const id = addRow(s, { k: 'call', t0: at, n: name, s: station, a: hintOf(data.arguments), cid: callId })
      if (callId !== undefined) s.pending[callId] = id
      else s.queue.push(id)
      s.wear[station] = (s.wear[station] || 0) + 1
      return s
    }
    case 'tool/result': {
      const failed = data.error !== undefined && data.error !== null
      const callId = callIdOf(data)
      let known
      if (callId !== undefined) {
        known = state.pending[callId]
        if (known === undefined) {
          // a result that lands after the turn already ended still belongs to its row
          const late = findCallRow(state, callId)
          if (late !== undefined) known = late.id
        }
      } else {
        known = dequeue(state)
      }
      if (known === undefined && !failed) return state
      const s = begin(state)
      const error = data.error ?? {}
      const reason = String(error.reason ?? error.code ?? error.name ?? 'failed').slice(0, 80)
      if (known !== undefined) {
        patchRow(s, known, { t1: at, ok: !failed, e: failed ? reason : undefined })
        if (callId !== undefined) delete s.pending[callId]
        else s.queue = s.queue.filter((id) => id !== known)
      } else {
        const name = typeof data.name === 'string' && data.name !== '' ? data.name : 'tool'
        addRow(s, { k: 'call', t0: at, t1: at, n: name, s: stationOf(name), ok: false, e: reason })
      }
      if (failed) s.errors += 1
      return s
    }
    case 'user/message': {
      const source = data.source ?? {}
      const kind = typeof source.kind === 'string' ? source.kind : 'user'
      const text = messageTextOf(data)
      // system reminders and other injected messages are not things the person typed,
      // and they must not clear the failure count the way a real message does
      if (kind !== 'user' || text === undefined || isInjected(text)) return state
      const s = begin(state)
      s.errors = 0
      addRow(s, { k: 'user', t0: at, n: 'you', a: truncate(text) })
      return s
    }
    case 'model/selection': {
      const name = modelNameOf(data)
      if (name === undefined || name === state.model) return state
      const s = begin(state)
      s.model = name
      addRow(s, { k: 'mode', t0: at, t1: at, n: name })
      return s
    }
    case 'compaction/start': {
      const s = begin(state)
      openBucket(s, 'compact', at, 'compact')
      return s
    }
    case 'compaction/end': {
      if (stackOf(state, 'compact').length === 0) return state
      const s = begin(state)
      closeBucket(s, 'compact', at, { ok: true })
      return s
    }
    case 'job/registered': {
      const s = begin(state)
      s.jobs = state.jobs + 1
      if (state.jobs === 0) s.jobSince = at
      s.wear = { ...s.wear, shell: (s.wear.shell ?? 0) + 0.4 }
      return s
    }
    case 'job/settled': {
      if (state.jobs === 0) return state
      const s = begin(state)
      s.jobs = Math.max(0, state.jobs - 1)
      if (s.jobs === 0) s.jobSince = 0
      s.wear = { ...s.wear, shell: (s.wear.shell ?? 0) + 0.2 }
      return s
    }
    case 'hook/invoked': {
      const s = begin(state)
      openBucket(s, 'hook', at, typeof data.name === 'string' ? data.name : 'hook')
      s.wear.hooks = (s.wear.hooks || 0) + 1
      return s
    }
    case 'hook/result': {
      if (stackOf(state, 'hook').length === 0) return state
      const s = begin(state)
      closeBucket(s, 'hook', at, { ok: data.error === undefined }, data.name)
      return s
    }
    case 'command/run': {
      const s = begin(state)
      openBucket(s, 'cmd', at, typeof data.name === 'string' ? data.name : 'command')
      s.wear.skills = (s.wear.skills || 0) + 1
      return s
    }
    case 'command/done': {
      if (stackOf(state, 'cmd').length === 0) return state
      const s = begin(state)
      closeBucket(s, 'cmd', at, { ok: data.error === undefined }, data.name)
      return s
    }
    case 'subagent/descriptor': {
      const name = typeof data.name === 'string' ? data.name : 'subagent'
      const s = begin(state)
      addRow(s, { k: 'sub', t0: at, t1: at, n: name })
      s.wear.agents = (s.wear.agents || 0) + 1
      return s
    }
    default:
      return state
  }
}

/**
 * Build the projection definition.
 * @param options - bundle config from the patch row.
 * @param options.rows - row cap kept in the feed.
 */
function createDefinition(options = {}) {
  const contextWindow = Number.isFinite(options.contextWindow) && options.contextWindow > 0
    ? Math.floor(options.contextWindow)
    : 0
  const maxRows = Number.isFinite(options.rows) && options.rows > 4
    ? Math.floor(options.rows)
    : MAX_ROWS_DEFAULT
  return {
    key: 'agentMap',
    stateVersion: 6,
    stateSchema: passthrough,
    init: () => ({ ...initialState(maxRows), window: contextWindow }),
    apply: fold,
    wire: {
      viewSchema: passthrough,
      // the browser half reads these fields and nothing else, so a frame stays
      // small on a busy session. One frame per state, so a host that compares
      // frames by reference still sees an ignored event as no change.
      view: (state) => {
        const cached = views.get(state)
        if (cached !== undefined) return cached
        const frame = {
          turnSeq: state.turnSeq,
          running: state.running,
          model: state.model,
          jobs: state.jobs,
          jobSince: state.jobSince,
          errors: state.errors,
          usage: state.usage,
          contextTokens: state.contextTokens,
          window: state.window,
          wear: state.wear,
          rows: state.rows,
        }
        views.set(state, frame)
        return frame
      },
      summary: false,
    },
  }
}

/** Host half entry. */
export const name = 'dsh-agent-map'
export const inject = ['sessionProjections']

/**
 * Register the activity projection.
 * @param ctx - host context.
 * @param config - patch-row config (`rows`).
 */
export async function apply(ctx, config) {
  await ctx.sessionProjections.register(createDefinition(config ?? {}))
}
