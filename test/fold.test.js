import test from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../index.js'

/** @returns the projection unit the bundle registers with the host. */
async function definition(config = {}) {
  let registered
  await apply({ sessionProjections: { register: async (unit) => { registered = unit } } }, config)
  return registered
}

const T = 1_700_000_000_000
const ev = (type, dt = 0, data = {}) => ({ type, seq: 0, time: T + dt, data })
const call = (dt, name, callId, args) => ev('tool/call', dt, { name, callId, arguments: JSON.stringify(args ?? {}) })
const result = (dt, callId, error) => ev('tool/result', dt, error === undefined ? { callId } : { callId, error })
const user = (dt, text, kind = 'user') => ev('user/message', dt, { source: { kind }, content: [{ type: 'text', text }] })

function run(unit, events, state = unit.init()) {
  for (const event of events) state = unit.apply(state, event)
  return state
}

const rowsOf = (state, kind) => state.rows.filter((row) => row.k === kind)
const lastRow = (state, kind) => rowsOf(state, kind).at(-1)

test('ignores events it does not fold and keeps the same reference', async () => {
  const unit = await definition()
  const state = unit.init()
  assert.equal(unit.apply(state, ev('something/else', 1, { a: 1 })), state)
  assert.equal(unit.apply(state, ev('step/end', 1)), state)
  assert.equal(unit.apply(state, result(1, 'never-seen')), state)
})

test('pairs a tool call with its result and records duration and station', async () => {
  const unit = await definition()
  const state = run(unit, [
    call(0, 'read', 'c1', { file_path: 'src/lib/upload.ts' }),
    result(1500, 'c1'),
  ])
  const row = lastRow(state, 'call')
  assert.equal(row.n, 'read')
  assert.equal(row.s, 'files')
  assert.equal(row.a, 'src/lib/upload.ts')
  assert.equal(row.t1 - row.t0, 1500)
  assert.equal(row.ok, true)
  assert.deepEqual(state.pending, {})
  assert.deepEqual(state.wear, { files: 1 })
})

test('marks a failed call, counts it, and clears the count on the next user message', async () => {
  const unit = await definition()
  let state = run(unit, [call(0, 'bash', 'c1', { command: 'npm test' }), result(10, 'c1', { reason: 'boom' })])
  assert.equal(lastRow(state, 'call').ok, false)
  assert.equal(lastRow(state, 'call').e, 'boom')
  assert.equal(state.errors, 1)
  state = unit.apply(state, user(20, 'try again'))
  assert.equal(state.errors, 0)
})

test('keeps the error count when an injected reminder arrives', async () => {
  const unit = await definition()
  const state = run(unit, [call(0, 'bash', 'c1'), result(10, 'c1', { reason: 'boom' })])
  const same = unit.apply(state, user(20, 'a reminder', 'system'))
  assert.equal(same, state)
  assert.equal(same.errors, 1)
  const tagged = unit.apply(state, user(30, '<system-reminder>injected</system-reminder>'))
  assert.equal(tagged, state)
  assert.equal(tagged.errors, 1)
})

test('drops injected reminder text but keeps a user message that starts with a tag', async () => {
  const unit = await definition()
  const state = run(unit, [
    user(0, '<system-reminder>injected</system-reminder>'),
    user(10, '<div>hello</div>'),
  ])
  const rows = rowsOf(state, 'user')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].a, '<div>hello</div>')
})

test('closes overlapping hooks, by name when the result names one', async () => {
  const unit = await definition()
  let state = run(unit, [
    ev('hook/invoked', 0, { name: 'a' }),
    ev('hook/invoked', 10, { name: 'b' }),
    ev('hook/result', 20, { name: 'b' }),
  ])
  let hooks = rowsOf(state, 'hook')
  assert.equal(hooks[0].t1, undefined)
  assert.equal(hooks[1].t1, T + 20)
  state = unit.apply(state, ev('hook/result', 30, {}))
  hooks = rowsOf(state, 'hook')
  assert.equal(hooks[0].t1, T + 30)
  assert.deepEqual(state.open.hook, [])
  assert.equal(state.wear.hooks, 2)
})

test('closes rows that never reported back when the turn ends', async () => {
  const unit = await definition()
  let state = run(unit, [
    ev('turn/start', 0, { turn: 1 }),
    ev('step/start', 10, { step: 1 }),
    ev('step/start', 20, { step: 2 }),
    call(25, 'bash', 'c1', { command: 'sleep 1' }),
    ev('hook/invoked', 30, { name: 'a' }),
    ev('compaction/start', 40, {}),
    ev('command/run', 50, { name: '/init' }),
  ])
  state = unit.apply(state, ev('turn/end', 100, { reason: 'aborted' }))
  for (const row of state.rows) assert.notEqual(row.t1, undefined, `${row.k} stayed open`)
  assert.deepEqual(state.open, { model: [], compact: [], hook: [], cmd: [] })
  assert.deepEqual(state.pending, {})
  assert.deepEqual(state.queue, [])
  assert.equal(lastRow(state, 'call').e, 'interrupted')
  assert.equal(lastRow(state, 'turn').ok, false)
})

test('lets a late result correct a row the turn end interrupted', async () => {
  const unit = await definition()
  let state = run(unit, [ev('turn/start', 0, { turn: 1 }), call(10, 'bash', 'c1', { command: 'sleep 1' })])
  state = unit.apply(state, ev('turn/end', 100, { reason: 'completed' }))
  assert.equal(lastRow(state, 'call').e, 'interrupted')
  state = unit.apply(state, result(200, 'c1'))
  const row = lastRow(state, 'call')
  assert.equal(row.ok, true)
  assert.equal(row.e, undefined)
  assert.equal(row.t1, T + 200)
})

test('closes calls that carry no call id, oldest first', async () => {
  const unit = await definition()
  let state = run(unit, [call(0, 'read', undefined, { path: 'a' }), call(5, 'read', undefined, { path: 'b' })])
  assert.equal(state.queue.length, 2)
  state = unit.apply(state, ev('tool/result', 10, {}))
  state = unit.apply(state, ev('tool/result', 20, {}))
  const rows = rowsOf(state, 'call')
  assert.equal(rows[0].t1, T + 10)
  assert.equal(rows[1].t1, T + 20)
  assert.deepEqual(state.queue, [])
})

test('records a failed result with an unknown call id under its tool name', async () => {
  const unit = await definition()
  const state = unit.apply(unit.init(), ev('tool/result', 10, { callId: 'ghost', name: 'bash', error: {} }))
  const row = lastRow(state, 'call')
  assert.equal(row.n, 'bash')
  assert.equal(row.s, 'shell')
  assert.equal(row.ok, false)
  assert.equal(row.e, 'failed')
  assert.equal(state.errors, 1)
})

test('keeps the feed within the row cap and ignores a config that is too small', async () => {
  const unit = await definition({ rows: 6 })
  const events = []
  for (let i = 0; i < 10; i += 1) events.push(call(i, 'read', `c${i}`, { path: `f${i}` }))
  const state = run(unit, events)
  assert.equal(state.rows.length, 6)
  assert.equal(state.rows[0].a, 'f4')
  assert.equal((await definition({ rows: 3 })).init().max, 120)
  assert.equal((await definition({ rows: '20' })).init().max, 120)
})

test('routes tools to stations, including MCP servers', async () => {
  const unit = await definition()
  const names = [
    'read', 'bash', 'web_search', 'subagent', 'skill', 'mnemon_recall', 'present',
    'mcp__mcode-browser__goto', 'mcp__github__create_issue', 'mcp__whatever__thing',
    'totally_unknown', 'run_hook',
  ]
  const state = run(unit, names.map((name, i) => call(i, name, `c${i}`)))
  assert.deepEqual(rowsOf(state, 'call').map((row) => row.s), [
    'files', 'shell', 'web', 'agents', 'skills', 'memory', 'tools',
    'web', 'files', 'tools', 'tools', 'hooks',
  ])
})

test('wears the hook, skill and agent stations', async () => {
  const unit = await definition()
  const state = run(unit, [
    ev('hook/invoked', 0, { name: 'a' }),
    ev('command/run', 10, { name: '/init' }),
    ev('subagent/descriptor', 20, { name: 'reviewer' }),
  ])
  assert.equal(state.wear.hooks, 1)
  assert.equal(state.wear.skills, 1)
  assert.equal(state.wear.agents, 1)
})

test('counts background jobs and wears the shell', async () => {
  const unit = await definition()
  let state = run(unit, [ev('job/registered', 0, {}), ev('job/registered', 10, {})])
  assert.equal(state.jobs, 2)
  assert.equal(state.jobSince, T)
  state = unit.apply(state, ev('job/settled', 20, {}))
  state = unit.apply(state, ev('job/settled', 30, {}))
  assert.equal(state.jobs, 0)
  assert.equal(state.jobSince, 0)
  assert.equal(unit.apply(state, ev('job/settled', 40, {})), state)
})

test('accumulates usage and tracks the last context size', async () => {
  const unit = await definition()
  const state = run(unit, [
    ev('turn/start', 0, { turn: 1 }),
    ev('step/start', 1, { step: 1 }),
    ev('assistant/message', 100, { usage: { inputTokens: 1000, cacheReadTokens: 200, outputTokens: 50 } }),
    ev('assistant/message', 200, { usage: { inputTokens: 1500, cacheReadTokens: 300, outputTokens: 80 } }),
  ])
  assert.deepEqual(state.usage, { input: 2500, output: 130, calls: 2 })
  assert.equal(state.contextTokens, 1880)
  assert.equal(lastRow(state, 'model').tok, 1580)
})

test('reads a checkpoint written in the previous state shape', async () => {
  const unit = await definition()
  const old = {
    ...unit.init(),
    running: true,
    open: { hook: 1, compact: 2 },
    rows: [
      { k: 'hook', t0: T, n: 'pre-commit', id: 1 },
      { k: 'compact', t0: T + 10, n: 'compact', id: 2 },
    ],
    next: 3,
  }
  delete old.queue
  let state = unit.apply(old, ev('hook/result', 100, {}))
  assert.equal(state.rows[0].t1, T + 100)
  state = unit.apply(state, ev('turn/end', 200, { reason: 'aborted' }))
  assert.equal(state.rows[1].t1, T + 200)
  assert.deepEqual(state.open, { model: [], compact: [], hook: [], cmd: [] })
})

test('sends the browser only the fields the panel reads', async () => {
  const unit = await definition({ contextWindow: 200000 })
  const state = run(unit, [ev('turn/start', 0, { turn: 1 }), call(10, 'read', 'c1', { path: 'a' })])
  assert.deepEqual(Object.keys(unit.wire.view(state)).sort(), [
    'contextTokens', 'errors', 'jobSince', 'jobs', 'model', 'rows',
    'running', 'turnSeq', 'usage', 'wear', 'window',
  ])
  assert.equal(unit.wire.view(state).window, 200000)
  assert.equal(unit.wire.view(state).rows, state.rows)
  assert.equal(unit.wire.view(state), unit.wire.view(state))
  assert.notEqual(unit.wire.view(state), unit.wire.view(unit.apply(state, call(20, 'read', 'c2'))))
})
