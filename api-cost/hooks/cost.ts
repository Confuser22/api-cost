import type { ModelTally, Tally } from '../types'

/** US dollars per million tokens, at Anthropic's first-party list prices. */
export type Rate = { input: number; output: number; cacheRead: number }

/**
 * EDIT HERE when prices change. Keys are matched inside the model id the API
 * reports, the longest match winning, so `claude-fable-5-2[1m]` or an id with a
 * date suffix still finds its row. Cache writes are derived: 1.25x input for a
 * five-minute write, 2x for a one-hour write.
 */
export const RATES: Record<string, Rate> = {
  'fable-5-2': { input: 8, output: 40, cacheRead: 0.2 },
  'mythos-5-2': { input: 8, output: 40, cacheRead: 0.2 },
  'fable-5-1': { input: 10, output: 50, cacheRead: 0.25 },
  'mythos-5-1': { input: 10, output: 50, cacheRead: 0.25 },
  'fable-5': { input: 10, output: 50, cacheRead: 1 },
  'mythos-5': { input: 10, output: 50, cacheRead: 1 },
  'opus-5-6': { input: 4, output: 20, cacheRead: 0.2 },
  'opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'opus-5': { input: 5, output: 25, cacheRead: 0.5 },
  'opus-4-1': { input: 15, output: 75, cacheRead: 1.5 },
  'opus-4': { input: 5, output: 25, cacheRead: 0.5 },
  'sonnet-5-6': { input: 2, output: 10, cacheRead: 0.1 },
  'sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'sonnet-5': { input: 2, output: 10, cacheRead: 0.2 },
  'sonnet-4': { input: 3, output: 15, cacheRead: 0.3 },
  'haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
  'haiku-4-5': { input: 1, output: 5, cacheRead: 0.1 },
}

const WRITE_5M = 1.25
const WRITE_1H = 2

export function rateOf(model: string): Rate | undefined {
  let best: string | undefined

  for (const key of Object.keys(RATES)) {
    if (model.includes(key) && (best === undefined || key.length > best.length)) {
      best = key
    }
  }

  return best === undefined ? undefined : RATES[best]
}

/** Dollars for one model's tally; `undefined` when the model has no row. */
export function costOf(row: ModelTally): number | undefined {
  const rate = rateOf(row.model)

  if (rate === undefined) {
    return undefined
  }

  return (
    (row.input * rate.input +
      row.output * rate.output +
      row.cacheRead * rate.cacheRead +
      row.cacheWrite5m * rate.input * WRITE_5M +
      row.cacheWrite1h * rate.input * WRITE_1H) /
    1_000_000
  )
}

export type Summary = {
  usd: number
  /** New tokens sent, across models (see `sentOf`). */
  input: number
  /** Tokens the models wrote. */
  output: number
  /** Tokens the cache served again: priced in `usd`, kept out of the counts. */
  cacheRead: number
  requests: number
  /** Models that answered and have no price row: their tokens cost $0 here. */
  unpriced: string[]
  /** The model with the most dollars (or tokens, when nothing is priced). */
  top?: string
}

/**
 * The input a person would call input: every token sent for the first time,
 * whether or not it was also saved to the cache. Tokens the cache served again
 * on later requests are left out: the same conversation re-read on every
 * request, which would swell the count many times over.
 */
export function sentOf(row: ModelTally): number {
  return row.input + row.cacheWrite5m + row.cacheWrite1h
}

export function summarize(tally: Tally): Summary {
  const out: Summary = {
    usd: 0,
    input: 0,
    output: 0,
    cacheRead: 0,
    requests: 0,
    unpriced: [],
  }
  let topScore = -1

  for (const row of tally.models) {
    const usd = costOf(row)
    out.input += sentOf(row)
    out.output += row.output
    out.cacheRead += row.cacheRead
    out.requests += row.requests

    if (usd === undefined) {
      out.unpriced.push(row.model)
    } else {
      out.usd += usd
    }

    const score = usd ?? 0

    if (score > topScore) {
      topScore = score
      out.top = row.model
    }
  }

  return out
}

/** What one answered request reported, in the API's own field names. */
export type Usage = {
  model: string
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
  ephemeral_5m_input_tokens?: number
  ephemeral_1h_input_tokens?: number
}

export function add(tally: Tally, usage: Usage, isSubagent = false): Tally {
  // A write that names no lifetime is priced as five minutes, as /cost does.
  const written = usage.cache_creation_input_tokens ?? 0
  const hour = Math.min(usage.ephemeral_1h_input_tokens ?? 0, written)
  const fiveMinutes = written - hour

  const isSame = (row: ModelTally) =>
    row.model === usage.model && (row.isSubagent ?? false) === isSubagent
  const before = tally.models.find(isSame) ?? {
    model: usage.model,
    requests: 0,
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite5m: 0,
    cacheWrite1h: 0,
  }
  const after: ModelTally = {
    model: usage.model,
    ...(isSubagent ? { isSubagent: true } : {}),
    requests: before.requests + 1,
    input: before.input + (usage.input_tokens ?? 0),
    output: before.output + (usage.output_tokens ?? 0),
    cacheRead: before.cacheRead + (usage.cache_read_input_tokens ?? 0),
    cacheWrite5m: before.cacheWrite5m + fiveMinutes,
    cacheWrite1h: before.cacheWrite1h + hour,
  }

  return {
    models: [...tally.models.filter(row => !isSame(row)), after],
  }
}

/** `claude-fable-5-2[1m]` to `Fable 5.2`. */
export function nameOf(model: string): string {
  const parts = model
    .replace(/\[.*\]$/, '')
    .replace(/^.*claude-/, '')
    .replace(/-\d{8}$/, '')
    .split('-')
    .filter(part => part !== '')
  const family = parts[0]

  if (family === undefined) {
    return model
  }

  const version = parts.slice(1).join('.')

  return `${family[0]?.toUpperCase()}${family.slice(1)}${version === '' ? '' : ` ${version}`}`
}

/** `claude-fable-5-2[1m]` to `Fable`: the model's family alone. */
export function familyOf(model: string): string {
  return nameOf(model).split(' ')[0] ?? model
}

/** What one request cost by itself; 0 where its model has no price row. */
export function costOfUsage(usage: Usage): number {
  const row = add({ models: [] }, usage).models[0]

  return row === undefined ? 0 : (costOf(row) ?? 0)
}

/** A row's name as shown: the model, and whether sub-agents ran it. */
export function labelOf(row: ModelTally): string {
  return `${nameOf(row.model)}${row.isSubagent ? ' · sub-agents' : ''}`
}

export function tokens(n: number): string {
  if (n < 1000) {
    return String(n)
  }

  if (n < 1_000_000) {
    return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}K`
  }

  return `${(n / 1_000_000).toFixed(2)}M`
}

export function dollars(usd: number): string {
  if (usd > 0 && usd < 0.01) {
    return '<$0.01'
  }

  return `$${usd.toFixed(2)}`
}
