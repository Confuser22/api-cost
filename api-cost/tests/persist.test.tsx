import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

// The count is saved after every request and taken up again when the same
// chat is reopened. Each hook here stands for the engine beneath the mod.

const CARD = {
  plugin: 'api-cost',
  component: 'Pane',
  requestId: 'api-cost-card',
  props: {
    title: 'API cost',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
  surface: 'terminal',
} as const

// 1M new input and 100K output on Fable 5.2: $8 + $4.
const SAVED = {
  tally: {
    models: [
      {
        model: 'claude-fable-5-2',
        requests: 7,
        input: 1_000_000,
        output: 100_000,
        cacheRead: 0,
        cacheWrite5m: 0,
        cacheWrite1h: 0,
      },
    ],
  },
  at: 1,
}

function engine(on: On, id: string) {
  on('command.register', () => ({ value: { command: 'api-cost' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('session.id', () => ({ value: id }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 1000 }, rateLimits: [] },
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
}

test('a reopened chat takes its saved count up again', async ($, on) => {
  mock.clock(on)
  mock.store(on, { 'chat:chat-1': SAVED })
  engine(on, 'chat-1')

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(CARD)
  expect((await ui.find({ type: 'Text', text: /\$/ }))?.text).toBe('~$12.00')
  await ui.unmount()
})

test('another chat does not get that count', async ($, on) => {
  mock.clock(on)
  mock.store(on, { 'chat:chat-1': SAVED })
  engine(on, 'chat-2')

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(CARD)
  expect((await ui.find({ type: 'Text', text: /\$/ }))?.text).toBe('~$0.00')
  await ui.unmount()
})

test('a saved file that is not a count is ignored', async ($, on) => {
  mock.clock(on)
  mock.store(on, {
    'chat:chat-1': { tally: { models: [{ model: 'x', requests: 'many' }] } },
  })
  engine(on, 'chat-1')

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(CARD)
  expect((await ui.find({ type: 'Text', text: /\$/ }))?.text).toBe('~$0.00')
  await ui.unmount()
})

test('each answered request is saved under the chat at once', async ($, on) => {
  const writes: { key?: unknown; value?: unknown }[] = []
  // Beside the mocked store, matched to this chat's key: it sees each write
  // of the count on its way down.
  on('store.set', { key: 'chat:chat-9' }, (_, e, next) => {
    writes.push(e as { key?: unknown; value?: unknown })

    return next(e)
  })
  mock.clock(on, { now: 5000 })
  mock.store(on)
  engine(on, 'chat-9')
  on('turn.step', async function* (_, e) {
    return {
      turnId: e.turnId,
      index: e.index,
      answer: 'ok',
      toolUses: [],
      stopReason: 'end_turn',
      usage: {
        model: 'claude-haiku-5-5',
        input_tokens: 1000,
        output_tokens: 10,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for await (const _ of $.turn.step({
    turnId: 't1',
    index: 0,
    model: 'claude-haiku-5-5',
    messageCount: 1,
  })) {
    // The request's chunks: none here.
  }

  const saved = writes.find(write => write.key === 'chat:chat-9')?.value as
    | { tally: { models: { model: string; requests: number; input: number }[] }; at: number }
    | undefined
  expect(saved?.tally.models[0]?.model).toBe('claude-haiku-5-5')
  expect(saved?.tally.models[0]?.requests).toBe(1)
  expect(saved?.tally.models[0]?.input).toBe(1000)
  expect(saved?.at).toBe(5000)
})

const FULL = { ...CARD, requestId: 'api-cost' } as const

test('the all-time total begins with what the saved chats come to', async ($, on) => {
  mock.clock(on, { now: 9000 })
  // Two saved chats of $12 each, and no running total yet.
  mock.store(on, { 'chat:chat-1': SAVED, 'chat:chat-2': SAVED })
  engine(on, 'chat-1')

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount(FULL)
  expect((await ui.find({ type: 'Text', text: /All time/ }))?.text).toBe(
    'All time, every chat',
  )
  expect((await ui.find({ type: 'Text', text: /24\.00/ }))?.text).toBe('~$24.00')
  await ui.unmount()
})

test('each request is added to the all-time total, which other chats keep', async ($, on) => {
  const totals: unknown[] = []
  on('store.set', { key: 'all-time' }, (_, e, next) => {
    totals.push((e as { value?: unknown }).value)

    return next(e)
  })
  mock.clock(on, { now: 9000 })
  // Other chats have already brought the total to $100 over 40 requests.
  mock.store(on, { 'all-time': { usd: 100, requests: 40, since: 1 } })
  engine(on, 'chat-5')
  on('turn.step', async function* (_, e) {
    return {
      turnId: e.turnId,
      index: e.index,
      answer: 'ok',
      toolUses: [],
      stopReason: 'end_turn',
      // 1M new input on Fable 5.2: $8.
      usage: {
        model: 'claude-fable-5-2',
        input_tokens: 1_000_000,
        output_tokens: 0,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
    }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for await (const _ of $.turn.step({
    turnId: 't1',
    index: 0,
    model: 'claude-fable-5-2',
    messageCount: 1,
  })) {
    // The request's chunks: none here.
  }

  expect(totals).toEqual([{ usd: 108, requests: 41, since: 1 }])

  const ui = await $.ui.mount(FULL)
  expect((await ui.find({ type: 'Text', text: /108\.00/ }))?.text).toBe('~$108.00')
  await ui.unmount()
})

test('resting the pointer on the readout reads the all-time total afresh', async ($, on) => {
  // What another chat has since written, once it has: a plain read of the
  // total is answered with it, as if the file had changed under this chat.
  let other: unknown
  on('store.get', { key: 'all-time' }, (_, e, next) =>
    other !== undefined && !(e as { isVersioned?: boolean }).isVersioned
      ? { value: other }
      : next(e),
  )
  mock.clock(on, { now: 9000 })
  mock.store(on, { 'all-time': { usd: 100, requests: 40, since: 1 } })
  engine(on, 'chat-7')

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  // Another chat spends $50 more.
  other = { usd: 150, requests: 55, since: 1 }

  let ui = await $.ui.mount(FULL)
  expect((await ui.find({ type: 'Text', text: /100\.00/ }))?.text).toBe('~$100.00')
  await ui.unmount()

  // The readout itself, as the desktop draws it. When the pointer comes to
  // rest on it, it posts this to the hooks.
  const beside = await $.ui.mount({
    plugin: 'api-cost',
    component: 'BesidePrompt',
    requestId: 'beside',
    surface: 'desktop',
    props: {
      maxColumns: 40,
      floatRows: 14,
      floatColumns: 100,
      isWorking: false,
      view: {},
    },
  })
  await beside.post({ refresh: true })
  await beside.unmount()

  ui = await $.ui.mount(FULL)
  expect((await ui.find({ type: 'Text', text: /150\.00/ }))?.text).toBe('~$150.00')
  await ui.unmount()
})

test('no pane opens by itself when a chat starts', async ($, on) => {
  const opened: unknown[] = []
  mock.clock(on)
  mock.store(on)
  on('command.register', () => ({ value: { command: 'api-cost' } }))
  on('ui.open', (_, e) => {
    opened.push(e)

    return { value: { isPlaced: true } }
  })
  on('ui.close', () => ({ value: undefined }))
  on('session.id', () => ({ value: 'chat-3' }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 1000 }, rateLimits: [] },
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  expect(opened).toEqual([])
})
