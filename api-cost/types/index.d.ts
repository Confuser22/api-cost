/** Token counts of one model's answered requests, since counting began. */
export type ModelTally = {
  model: string
  /** True for the requests sub-agents made; absent for the main chat's. */
  isSubagent?: boolean
  requests: number
  input: number
  output: number
  cacheRead: number
  cacheWrite5m: number
  cacheWrite1h: number
}

export type Tally = { models: ModelTally[] }

/** The total before and after the latest counted request, in dollars, and
 * the model that answered it. */
export type LatestDrop = { from: number; to: number; name?: string }

/** One counted request: its place in the count, its model's short name, and
 * what it cost at list prices. */
export type RecentRequest = { n: number; name: string; usd: number }

/** Every chat's requests on this computer, added up: dollars at list prices,
 * how many requests, and when the adding began (ms since the epoch). */
export type AllTime = { usd: number; requests: number; since: number }

declare module 'claude-code' {
  interface PluginState {
    'api-cost': {
      tally: Shaped<Tally>
      /** Claude Code's own estimate for the whole session, when it has one. */
      engineUsd: number | null
      /** The big total's size in the pane: an index into the font sizes. */
      scale: number
      /** The amount now falling in the pane; null once it has landed. */
      drop: LatestDrop | null
      /** The last few requests, oldest first: what falls beside the prompt. */
      recent: RecentRequest[]
      /** The all-time total as this chat last read or wrote it. */
      allTime: AllTime | null
    }
  }
}
