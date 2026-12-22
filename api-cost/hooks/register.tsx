import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderElement } from 'claude-code'

import type { AllTime, ModelTally, Tally } from '../types'
import {
  add,
  costOf,
  costOfUsage,
  dollars,
  familyOf,
  labelOf,
  nameOf,
  sentOf,
  summarize,
  tokens,
} from './cost'
import { FONT_SIZES, meterSvg } from './svg'

const PANE = 'api-cost'
const TITLE = 'API cost estimate'
// The big number alone: a pane of its own, so that it is first shown as a
// small floating card (a surface only takes that seat when it first shows a
// pane), apart from the full breakdown.
const CARD = 'api-cost-card'
const CARD_TITLE = 'API cost'
/** Shown by /api-cost, so it is plain which copy of the mod is running. */
const VERSION = '0.19.2'
const EMPTY: Tally = { models: [] }

// Change the tag when a tally's fields change: it declines what an earlier
// version stored, which outlives a reload.
const tally = atom({ plugin: 'api-cost', key: 'tally' } as const, EMPTY, {
  shape: 'tally-1',
})
const engineUsd = atom({ plugin: 'api-cost', key: 'engineUsd' } as const, null)
const scale = atom({ plugin: 'api-cost', key: 'scale' } as const, 2)
const drop = atom({ plugin: 'api-cost', key: 'drop' } as const, null)
const recent = atom({ plugin: 'api-cost', key: 'recent' } as const, [])
const allTime = atom({ plugin: 'api-cost', key: 'allTime' } as const, null)

/** How many of the latest requests the readout is handed to let fall. */
const RECENT = 8

// EDIT HERE to change how far the amount falls beside the prompt: the room
// the surface reports, times this, and never more rows than the limit.
const FALL_TIMES = 1
/** Rows the prompt and what is stacked on it take, roughly: the float's reach
 * is counted from their top, the fall from the readout under them. */
const STACK_ROWS = 12
const FALL_LIMIT = 150

/** How long the pane's falling amount is given before the drawing rests. */
const LANDED_MS = 5000

// The count is saved after every request, in the mod's own small file, under
// the chat's id: a chat that is reopened, or whose app crashed, takes its count
// up where the last answered request left it.
const SAVED = 'chat:'
/** How many chats' counts are kept; the oldest go once there are more. */
const SAVED_CHATS = 200

type Saved = { tally: Tally; at: number }

function requestsOf(now: Tally): number {
  return now.models.reduce((sum, row) => sum + row.requests, 0)
}

/** A saved count as it should be, or nothing: the file is only JSON on disk. */
function tallyOf(saved: unknown): Tally | undefined {
  const models = (saved as Partial<Saved> | undefined)?.tally?.models

  if (!Array.isArray(models)) {
    return undefined
  }

  const fields = [
    'requests',
    'input',
    'output',
    'cacheRead',
    'cacheWrite5m',
    'cacheWrite1h',
  ] as const
  const isRow = (row: ModelTally | undefined) =>
    typeof row?.model === 'string' &&
    fields.every(field => Number.isFinite(row[field]) && row[field] >= 0)

  return models.every(isRow) ? { models } : undefined
}

// Every chat adds each request to one running total in the same file: what
// all of them have cost on this computer since the adding began.
const ALL_TIME = 'all-time'

function allTimeOf(value: unknown): AllTime | undefined {
  const held = value as Partial<AllTime> | undefined | null
  const isNumber = (n: unknown): n is number =>
    typeof n === 'number' && Number.isFinite(n) && n >= 0

  return isNumber(held?.usd) && isNumber(held.requests) && isNumber(held.since)
    ? { usd: held.usd, requests: held.requests, since: held.since }
    : undefined
}

/**
 * Adds one request to the running total and answers the total as it then
 * stands. Chats write it at the same moment, so each write holds only while
 * the total is as it was read, and is made again if another chat got in first.
 */
async function addToAllTime(
  $: Pick<EngineInterface, 'store'>,
  usd: number,
  stamp: number,
): Promise<AllTime | undefined> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const held = await $.store.get(ALL_TIME, { isVersioned: true })
    const before = allTimeOf(held.value) ?? { usd: 0, requests: 0, since: stamp }
    const after: AllTime = {
      usd: before.usd + usd,
      requests: before.requests + 1,
      since: before.since,
    }
    const { isSet } = await $.store.set(ALL_TIME, after, {
      ifVersion: held.version,
    })

    if (isSet) {
      return after
    }
  }

  return undefined
}

/** What the surface last said of the room beside the prompt, for /api-cost. */
let reach = ''
/** How high the readout found it may start an amount, once it has said. */
let measured: number | string = 'not measured yet'

function report(
  now: Tally,
  engine: number | null,
  grand: AllTime | null,
): string {
  const sum = summarize(now)

  if (sum.requests === 0) {
    return `API cost estimate (mod ${VERSION}): no requests counted yet.`
  }

  const lines = [
    `API cost estimate (mod ${VERSION}): ~${dollars(sum.usd)} at API list prices (${tokens(sum.input)} in, ${tokens(sum.output)} out, ${sum.requests} requests).`,
  ]

  for (const row of now.models) {
    const usd = costOf(row)
    lines.push(
      `- ${labelOf(row)}: ${usd === undefined ? 'no price on file' : `~${dollars(usd)}`}, ` +
        `${tokens(sentOf(row))} in, ${tokens(row.output)} out ` +
        `(plus ${tokens(row.cacheRead)} re-read from cache)`,
    )
  }

  if (engine !== null) {
    lines.push(`Claude Code's own estimate for the whole session: ~${dollars(engine)}.`)
  }

  if (grand !== null) {
    lines.push(
      `All time, every chat on this computer: ~${dollars(grand.usd)} over ${grand.requests} requests since ${new Date(grand.since).toISOString().slice(0, 10)}.`,
    )
  }

  lines.push('An estimate, not a bill.')

  if (reach !== '') {
    lines.push(`(layout: ${reach})`)
  }

  return lines.join('\n')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'api-cost',
      description: 'Show what this session would cost at API list prices',
    })
    // Nothing opens by itself: the readout beside the prompt is the whole of
    // it until /api-cost asks for the breakdown. A pane a chat was left with
    // is shut, so a reopened chat starts without one too.
    void $.ui.close({ id: PANE }).catch(() => undefined)
    void $.ui.close({ id: CARD }).catch(() => undefined)

    // Take the count up where this chat left it, if it was saved with more
    // requests than stand here now (a reload keeps the count; a restart of the
    // app or a crash does not).
    try {
      const id = await $.session.id()
      const saved = tallyOf(await $.store.get(SAVED + id))

      if (saved !== undefined) {
        let isRestored = false
        const now = await update($, tally, here => {
          isRestored = requestsOf(saved) > requestsOf(here)

          return isRestored ? saved : here
        })

        if (isRestored) {
          // Nothing to fall: it was all counted before the chat was reopened.
          await update($, recent, () => [])
          await update($, drop, () => null)
        }
      }

      // Counts of chats long gone: the file lists its keys oldest first.
      const chats = (await $.store.keys()).filter(
        key => key.startsWith(SAVED) && key !== SAVED + id,
      )

      // The running total of every chat. The first time, it begins with what
      // the saved chats come to, this one included, so nothing saved is lost.
      const held = await $.store.get(ALL_TIME, { isVersioned: true })
      let grand = allTimeOf(held.value)

      if (grand === undefined) {
        const stamp = await $.clock.now()
        const begun: AllTime = { usd: 0, requests: 0, since: stamp }

        for (const key of [...chats, SAVED + id]) {
          const one = tallyOf(await $.store.get(key))

          if (one !== undefined) {
            begun.usd += summarize(one).usd
            begun.requests += requestsOf(one)
          }
        }

        const { isSet } = await $.store.set(ALL_TIME, begun, {
          ifVersion: held.version,
        })
        // Another chat began it first: take what it wrote.
        grand = isSet ? begun : allTimeOf(await $.store.get(ALL_TIME))
      }

      if (grand !== undefined) {
        const standing = grand
        await update($, allTime, () => standing)
      }

      for (const key of chats.slice(0, Math.max(0, chats.length - SAVED_CHATS))) {
        await $.store.delete(key)
      }
    } catch {
      // The file could not be read: the count starts from here.
    }

    try {
      const usd = (await $.session.usage()).cost?.usd

      if (usd !== undefined) {
        await update($, engineUsd, () => usd)
      }
    } catch {
      // No ledger on this host: the pane shows the mod's own count alone.
    }

    return next(e)
  })

  on('command.run', { command: 'api-cost' }, async $ => {
    void $.ui.open({ id: PANE, title: TITLE })

    return {
      text: report(
        await read($, tally),
        await read($, engineUsd),
        await read($, allTime),
      ),
    }
  })

  // Every model request, the main loop's and each subagent's: forward the
  // stream untouched, then count what the API said the request used.
  on('turn.step', async function* ($, e, next) {
    const result = yield* next(e)
    const usage = result.usage

    if (usage) {
      try {
        let from = 0
        let to = 0
        await update($, tally, now => {
          const after = add(now, usage, e.agentId !== undefined)
          from = summarize(now).usd
          to = summarize(after).usd

          return after
        })

        // What falls beside the prompt: this request, under its model's name.
        const name = familyOf(usage.model)
        const usd = costOfUsage(usage)
        await update($, recent, list => [
          ...list.slice(-(RECENT - 1)),
          { n: (list.at(-1)?.n ?? 0) + 1, name, usd },
        ])

        // Saved at once, so that a crash loses nothing that was answered. A
        // save that fails (the file was busy) is made good by the next one.
        try {
          const counted = await read($, tally)
          const stamp = await $.clock.now()
          await $.store.set(SAVED + (await $.session.id()), {
            tally: counted,
            at: stamp,
          })

          const grand = await addToAllTime($, usd, stamp)

          if (grand !== undefined) {
            await update($, allTime, () => grand)
          }
        } catch {
          // Not saved this time.
        }

        if (to > from) {
          // The pane's drawing plays this once, then rests on the new total.
          const latest = { from, to, name }
          await update($, drop, () => latest)
          $.clock.after(LANDED_MS, () => {
            void update($, drop, now =>
              now?.from === latest.from && now.to === latest.to ? null : now,
            )
          })
        }
      } catch {
        // Counting must never cost the turn its answer.
      }
    }

    return result
  })

  on('session.measure', async ($, e, next) => {
    const usd = e.cost?.usd

    if (usd !== undefined && e.changed.includes('cost')) {
      await update($, engineUsd, () => usd)
    }

    return next(e)
  })

  // The readout beside the message box: a cell of no width, so it always fits,
  // with the meter floating from it up the gutter. The meter draws and
  // animates itself (./meter.tsx); this hook only hands it the figures.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'terminal' && e.surface !== 'desktop') {
      return next(e)
    }

    const { Box, Client } = $.ui.resolve(e)
    const now = await read($, tally)
    const sum = summarize(now)
    const size = await read($, scale)
    // Room for the whole height of the window. The readout itself finds the
    // highest row it is still drawn at (the surface tells it where a float is
    // cut) and starts the amount there; `safe` is the start it uses where the
    // surface does not say.
    const fall = Math.max(
      0,
      Math.min(
        FALL_LIMIT,
        FALL_TIMES *
          Math.max(Math.floor(e.props.floatRows) + STACK_ROWS, e.viewport?.rows ?? 0),
      ),
    )
    reach = `float ${e.props.floatRows} rows by ${e.props.floatColumns} columns, window ${e.viewport?.rows ?? '?'} rows by ${e.viewport?.columns ?? '?'} columns, room ${fall} rows, start ${measured} rows above the readout`
    // What a hover on the readout lists: each model, the main chat's and the
    // sub-agents' apart, dearest first.
    const breakdown = [...now.models]
      .sort((a, b) => (costOf(b) ?? 0) - (costOf(a) ?? 0))
      .map(row => {
        const usd = costOf(row)

        return {
          name: labelOf(row),
          usd: usd === undefined ? 'no price' : dollars(usd),
          tokens: `${tokens(sentOf(row))} in · ${tokens(row.output)} out`,
        }
      })

    return (
      <Box width={0} height={1}>
        <Box position="absolute" bottom={0} left={2}>
          <Client
            key="meter"
            module="./meter.tsx"
            props={{
              usd: sum.usd,
              label: `${tokens(sum.input)} in · ${tokens(sum.output)} out`,
              fall,
              scale: size,
              rows: breakdown,
              events: await read($, recent),
              session: dollars(sum.usd),
              allTime: dollars((await read($, allTime))?.usd ?? sum.usd),
              safe: Math.floor(e.props.floatRows) + STACK_ROWS,
            }}
          />
        </Box>
      </Box>
    )
  })

  // What the readout tells the hooks: where it found it may start an amount
  // (for /api-cost), and that the pointer has come to rest on it.
  on('ui.message', async ($, e, next) => {
    const data = e.data as { start?: unknown; refresh?: unknown } | null

    if (e.element === 'meter' && data?.refresh === true) {
      // The pointer came to rest on the readout: read the all-time total
      // again, so the list shows what other chats have added meanwhile.
      try {
        const grand = allTimeOf(await $.store.get(ALL_TIME))
        const shown = await read($, allTime)

        if (
          grand !== undefined &&
          (grand.usd !== shown?.usd || grand.requests !== shown.requests)
        ) {
          await update($, allTime, () => grand)
        }
      } catch {
        // The file was busy: the list shows the total as last read.
      }
    }

    if (e.element === 'meter' && typeof data?.start === 'number') {
      measured = data.start
    }


    return next(e)
  })

  // The floating card: the total alone, large, in a real font.
  on('ui.render', { component: 'Pane', requestId: CARD }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const sum = summarize(await read($, tally))
    const size = await read($, scale)
    const latest = await read($, drop)
    const label = `${tokens(sum.input)} in · ${tokens(sum.output)} out`

    if (e.surface === 'terminal') {
      return (
        <Box flexDirection="column">
          <Text bold size="title" color="success">
            ~{dollars(sum.usd)}
          </Text>
          <Text dimColor>{label}</Text>
        </Box>
      )
    }

    const { Svg } = $.ui.resolve(e)
    const isFalling = latest !== null && Math.abs(latest.to - sum.usd) < 1e-9
    const drawing = meterSvg({
      from: isFalling ? latest.from : sum.usd,
      to: sum.usd,
      label,
      size,
      fall: 130,
      name: isFalling ? latest.name : undefined,
    })

    return (
      <Box flexDirection="column">
        <Svg source={drawing.source} alt={drawing.alt} isInteractive />
      </Box>
    )
  }).catch(async ($, e) => {
    // The drawing was refused on this surface: the total as plain text.
    const { Box, Text } = $.ui.resolve(e)
    const sum = summarize(await read($, tally))

    return (
      <Box flexDirection="column">
        <Text bold size="title" color="success">
          ~{dollars(sum.usd)}
        </Text>
        <Text dimColor>
          {tokens(sum.input)} in · {tokens(sum.output)} out
        </Text>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const now = await read($, tally)
    const engine = await read($, engineUsd)
    const grand = await read($, allTime)
    const sum = summarize(now)
    const rows = [...now.models].sort(
      (a, b) => (costOf(b) ?? 0) - (costOf(a) ?? 0),
    )
    const size = await read($, scale)
    const latest = await read($, drop)
    const isWidget = e.props.placement === 'widget'
    const label = `${tokens(sum.input)} in · ${tokens(sum.output)} out`
    let head: RenderElement

    if (e.surface === 'terminal') {
      // No vector drawing in a terminal: the total as its largest text.
      head = (
        <Box flexDirection="column">
          <Text bold size="title" color={sum.requests === 0 ? 'inactive' : 'success'}>
            ~{dollars(sum.usd)}
          </Text>
          <Text dimColor>{label}</Text>
        </Box>
      )
    } else {
      const { Svg } = $.ui.resolve(e)
      const isFalling =
        latest !== null && Math.abs(latest.to - sum.usd) < 1e-9
      const drawing = meterSvg({
        from: isFalling ? latest.from : sum.usd,
        to: sum.usd,
        label,
        size,
        fall: isWidget ? 130 : 190,
        name: isFalling ? latest.name : undefined,
      })
      head = <Svg source={drawing.source} alt={drawing.alt} isInteractive />
    }

    if (isWidget) {
      return <Box flexDirection="column">{head}</Box>
    }

    const resize = (by: number) =>
      update($, scale, at =>
        Math.max(0, Math.min(FONT_SIZES.length - 1, Math.round(at) + by)),
      )

    return (
      <Box flexDirection="column">
        {head}
        <Text dimColor>
          if this session were billed at API list prices
        </Text>
        {e.surface !== 'terminal' && (
          <Box gap={1}>
            <Button key="smaller" label="Smaller" onPress={() => resize(-1)} />
            <Button key="bigger" label="Bigger" onPress={() => resize(1)} />
          </Box>
        )}
        <Text> </Text>

        {rows.length === 0 && (
          <Text dimColor>
            No requests counted yet. Send a message and the numbers appear here.
          </Text>
        )}

        {rows.map(row => {
          const usd = costOf(row)

          return (
            <Box flexDirection="column" marginBottom={1}>
              <Box justifyContent="space-between">
                <Text bold>{labelOf(row)}</Text>
                <Text bold color={usd === undefined ? 'warning' : 'text'}>
                  {usd === undefined ? 'no price' : `~${dollars(usd)}`}
                </Text>
              </Box>
              <Text dimColor>
                {tokens(sentOf(row))} in · {tokens(row.output)} out
              </Text>
              <Text dimColor>
                {tokens(row.cacheRead)} re-read from cache
              </Text>
              <Text dimColor>
                {row.requests} requests
              </Text>
            </Box>
          )
        })}

        {rows.length > 0 && (
          <Box justifyContent="space-between">
            <Text>Total</Text>
            <Text>
              {tokens(sum.input)} in · {tokens(sum.output)} out
            </Text>
          </Box>
        )}

        {grand !== null && (
          <Box justifyContent="space-between">
            <Text>All time, every chat</Text>
            <Text>~{dollars(grand.usd)}</Text>
          </Box>
        )}

        {engine !== null && (
          <Box justifyContent="space-between">
            <Text dimColor>Claude Code's estimate</Text>
            <Text dimColor>~{dollars(engine)}</Text>
          </Box>
        )}

        <Text> </Text>
        <Text dimColor>
          In and out are new tokens only; the cache re-reads are priced but
          not counted. Requests made before this mod was installed are not
          included. An estimate, not a bill: on a subscription nothing here is
          charged.
        </Text>
        {sum.unpriced.length > 0 && (
          <Text color="warning">
            No price on file for {sum.unpriced.map(nameOf).join(', ')}: counted
            as $0.
          </Text>
        )}
        <Text> </Text>
        <Box>
          <Button
            key="reset"
            label="Reset count"
            onPress={async () => {
              await update($, tally, () => EMPTY)
              await $.store.delete(SAVED + (await $.session.id()))
            }}
          />
        </Box>
      </Box>
    )
  }).catch(async ($, e) => {
    // The drawing above was refused on this surface: the total as plain text,
    // so the pane is never left empty.
    const { Box, Text } = $.ui.resolve(e)
    const sum = summarize(await read($, tally))

    return (
      <Box flexDirection="column">
        <Text bold size="title" color="success">
          ~{dollars(sum.usd)}
        </Text>
        <Text dimColor>
          {tokens(sum.input)} in · {tokens(sum.output)} out
        </Text>
        <Text dimColor>The large drawing could not be shown here.</Text>
      </Box>
    )
  })
}
