import type { ClientModule } from 'claude-code'

// The small readout beside the message box. It draws itself and keeps its own
// clock: when the total it is handed grows, the difference falls from above
// the window as a small "+$0.03" and lands on the dollar sign, which takes it
// in. Resting the pointer on the readout lists what each model cost, the
// sub-agents' share apart. Nothing here is pressed: a click or a drag does
// nothing, and the full breakdown is /api-cost's.
// Each amount falls under the name of the model it was for, and is coloured
// by its size: green for small change, yellow for more, red for a dear one.

type Row = { name: string; usd: string; tokens: string }
/** One counted request: its place in the count, its model, its cost. */
type Request = { n: number; name: string; usd: number }
type Props = {
  usd: number
  label: string
  fall: number
  scale: number
  rows: Row[]
  /** The last few requests, oldest first. */
  events: Request[]
  /** What this whole session (this chat) has cost so far, as text. */
  session: string
  /** What every chat on this computer has cost, added up, as text. */
  allTime: string
  /** Rows above the readout that are sure to be drawn, where no cut is told. */
  safe: number
}
type Drop = {
  amount: number
  /** The model it was for. */
  name: string
  y: number
  v: number
  /** Milliseconds it still hangs at the top before it lets go. */
  wait: number
  /** The row it hangs on: amounts that wait together stack downward. */
  slot: number
}
type Live = {
  /** The total last handed in. */
  target: number
  /** The last few requests, as last handed in. */
  events: Request[]
  /** The place in the count of the last request that was let fall. */
  seen: number
  /** The total drawn at the bottom. */
  shown: number
  drops: Drop[]
  /** Milliseconds left of the landing flash. */
  flash: number
  fall: number
  /** The card's size, as last handed in. */
  scale: number
  /** The highest row of the fall's room that is drawn: where amounts hang. */
  top: number
  /** The start last reported to the hooks module, in rows above the readout. */
  told: number
  /** Whether the pointer rests on the readout or on its list. */
  isHovered: boolean
  /** Rows the list takes while shown, to tell when the pointer is on it. */
  listRows: number
  /** Columns the readout takes, the list included. */
  width: number
  /** When the frame clock last ran, where the time can be read. */
  at: number | undefined
}
type State = { live: Live; frame: number }

/** About sixty frames a second, where the surface can draw that often. */
const FRAME_MS = 16
/** Rows per second squared: a body falling from rest. */
const GRAVITY = 10.7
const FLASH_MS = 400
const NOTHING_YET = 'Nothing in this chat yet'
/** Columns a falling amount takes, about: the column its way down is in. */
const DROP_COLUMNS = 16
/** The longest a fall may take, however far it is. */
const FALL_SECONDS = 3.6
// EDIT HERE: how long a new amount hangs at the top, to be read, before it
// falls; and for how long at the end of that it trembles.
const HOLD_MS = 1500
const TREMBLE_MS = 300
/** The longest step one frame may take, so a stalled clock makes no jump. */
const MAX_STEP_MS = 50

/** The time, where the surface has a clock of its own to read. */
function clock(): number | undefined {
  try {
    const now = Date.now()

    return Number.isFinite(now) ? now : undefined
  } catch {
    return undefined
  }
}

function total(usd: number): string {
  return usd > 0 && usd < 0.01 ? '<$0.01' : `$${usd.toFixed(2)}`
}

// EDIT HERE: an amount under the first figure falls green, under the second
// yellow, and anything dearer red.
const SMALL_USD = 0.1
const LARGE_USD = 0.5

function shade(usd: number): string {
  return usd < SMALL_USD ? 'success' : usd < LARGE_USD ? 'warning' : 'error'
}

function increment(usd: number): string {
  if (usd < 0.0005) {
    return '+<$0.001'
  }

  return `+$${usd.toFixed(usd < 0.01 ? 3 : 2)}`
}

const Meter: ClientModule<Props, State> = (props, surface) => {
  const { Box, Text } = surface.elements
  let live = surface.state?.live

  if (live === undefined) {
    const started: Live = {
      target: props.usd,
      events: props.events ?? [],
      // What was counted before this readout began does not fall again.
      seen: (props.events ?? []).at(-1)?.n ?? 0,
      shown: props.usd,
      drops: [],
      flash: 0,
      fall: props.fall,
      scale: props.scale,
      top: 0,
      told: -1,
      isHovered: false,
      listRows: 0,
      width: 0,
      at: clock(),
    }
    live = started

    const redraw = () =>
      surface.setState({ live: started, frame: (surface.state?.frame ?? 0) + 1 })

    surface.every(FRAME_MS, () => {
      // The time since the last frame, or one frame's worth where no clock
      // can be read.
      const now = clock()
      const elapsed =
        now === undefined || started.at === undefined ? FRAME_MS : now - started.at
      const seconds = Math.min(MAX_STEP_MS, Math.max(0, elapsed)) / 1000
      started.at = now
      let isChanged = false

      const latest = started.events.at(-1)?.n ?? 0

      if (latest < started.seen || started.target < started.shown - 1e-9) {
        // The count was reset: nothing falls for a total that shrank.
        started.seen = latest
        started.shown = started.target
        started.drops = []
        isChanged = true
      }

      for (const event of started.events) {
        if (event.n > started.seen) {
          const slot = started.drops.filter(drop => drop.wait > 0).length
          started.drops.push({
            amount: event.usd,
            name: event.name,
            y: started.top + slot,
            v: 0,
            wait: HOLD_MS,
            slot,
          })
          started.seen = event.n
          isChanged = true
        }
      }

      if (
        started.drops.length === 0 &&
        Math.abs(started.shown - started.target) > 1e-9
      ) {
        // Nothing is on its way and the figures differ (more requests came at
        // once than the readout is handed): show the count as it stands.
        started.shown = started.target
        isChanged = true
      }

      const landing = started.fall - 1
      const isInstant = surface.isMotionReduced || landing < 2
      // A long way down falls harder, so that no fall outlasts FALL_SECONDS.
      const gravity = Math.max(GRAVITY, (2 * landing) / FALL_SECONDS ** 2)

      for (const drop of started.drops) {
        if (drop.wait > 0 && !isInstant) {
          // Hanging at the top; only its last moments need drawing again.
          // Held at the highest row that is drawn, which is only known once
          // the room has been laid out: it may move in the first frames.
          const at = started.top + drop.slot
          isChanged = isChanged || drop.y !== at || drop.wait < TREMBLE_MS
          drop.y = at
          drop.wait -= seconds * 1000
        } else {
          drop.v += gravity * seconds
          drop.y += drop.v * seconds
          isChanged = true
        }
      }

      const landed = started.drops.filter(drop => isInstant || drop.y >= landing)

      if (landed.length > 0) {
        for (const drop of landed) {
          started.shown += drop.amount
        }

        started.drops = started.drops.filter(drop => !landed.includes(drop))
        started.flash = FLASH_MS
      } else if (started.flash > 0) {
        started.flash = Math.max(0, started.flash - seconds * 1000)
        isChanged = true
      }

      const start = started.fall - started.top

      if (started.drops.length > 0 && start !== started.told) {
        started.told = start
        surface.post({ start })
      }

      if (isChanged) {
        redraw()
      }
    })

    // Moves in a row that found the pointer off the readout: one alone may
    // be a layout still settling, so it takes two to hide the list.
    let misses = 0
    const hover = (isOver: boolean) => {
      misses = isOver ? 0 : misses + 1

      if (isOver !== started.isHovered && (isOver || misses >= 2)) {
        started.isHovered = isOver
        redraw()

        if (isOver) {
          // The list is about to be read: ask for the all-time total as it
          // stands now, other chats' spending since included.
          surface.post({ refresh: true })
        }
      }
    }

    surface.onPointer(event => {
      // Counted from the bottom edge, which stays put while the region grows.
      const fromBottom = surface.rows - event.y

      if (event.type === 'leave') {
        misses = 2
        hover(false)

        return
      }

      if (event.type === 'move' || event.type === 'enter') {
        // The readout is the two bottom rows; its list, while shown, sits on
        // top of them. The tall room an amount falls through does not count.
        const top = 2 + (started.isHovered ? started.listRows : 0)
        hover(
          fromBottom >= 1 &&
            fromBottom <= top &&
            event.x >= 0 &&
            event.x < Math.max(1, started.width),
        )

        return
      }
      // A press, a drag and a release are left alone: the readout is only
      // looked at.
    })

    surface.setState({ live: started, frame: 0 })
  }

  // New props reach the clock through `live`; the next frame acts on them.
  live.target = props.usd
  live.events = props.events ?? []
  live.fall = props.fall
  live.scale = props.scale

  const text = total(live.shown)
  const rows = props.rows ?? []
  // Listed in a chat with nothing counted yet too: the all-time total is
  // worth reading there.
  const isListed = live.isHovered
  const isEmpty = rows.length === 0
  const nameWidth = Math.max(0, ...rows.map(row => row.name.length))
  const usdWidth = Math.max(0, ...rows.map(row => row.usd.length))
  const inner = Math.max(
    nameWidth + 2 + usdWidth,
    ...rows.map(row => row.tokens.length + 2),
  )
  // Two lines a model, the heading, this session's line, the all-time line, and
  // the border's two.
  const listRows = rows.length * 2 + 5 + (isEmpty ? 1 : 0)
  const width = Math.max(
    10,
    props.label.length,
    text.length,
    isListed
      ? Math.max(
          inner,
          13 + props.session.length,
          9 + (props.allTime ?? '').length,
          isEmpty ? NOTHING_YET.length : 0,
        ) + 4
      : 0,
    // An amount, a blank and its model's name, and a column to tremble in.
    ...live.drops.map(drop => increment(drop.amount).length + drop.name.length + 2),
  )
  live.listRows = isListed ? listRows : 0
  live.width = width
  const isFalling = live.drops.length > 0 && live.fall > 2
  const landingRow = Math.max(0, live.fall - 1)

  if (isFalling) {
    // Where the surface cuts the drawing over the amount's column: the room
    // past the float's reach, and anything a float may not paint over. The
    // amount starts on the highest row with a clear way down.
    const cuts = surface.beneath.filter(
      shape =>
        shape.kind === 'interface' &&
        shape.x < DROP_COLUMNS &&
        shape.x + shape.columns > 0,
    )
    const isCut = (row: number) =>
      cuts.some(shape => shape.y < row + 1 && shape.y + shape.rows > row)
    let top = Math.max(0, live.fall - props.safe)

    if (cuts.length > 0 && !isCut(landingRow)) {
      top = landingRow

      while (top > 0 && !isCut(top - 1)) {
        top -= 1
      }
    }

    live.top = top
  }
  const room = isFalling ? Math.max(live.fall, isListed ? listRows : 0) : listRows
  const color =
    live.flash > 0 ? 'warning' : live.shown > 0 ? 'success' : 'inactive'
  const landing = Math.max(0, live.fall - 1)

  return (
    <Box flexDirection="column" width={width}>
      {(isFalling || isListed) && (
        <Box position="relative" height={room} width={width}>
          {isListed && (
            <Box
              position="absolute"
              bottom={0}
              left={0}
              flexDirection="column"
              borderStyle="round"
              borderDimColor
              paddingX={1}
            >
              <Text dimColor>At API prices</Text>
              <Text>
                This session <Text color="success">{props.session}</Text>
              </Text>
              <Text>
                All time <Text color="success">{props.allTime ?? ''}</Text>
              </Text>
              {isEmpty && <Text dimColor>{NOTHING_YET}</Text>}
              {rows.map(row => (
                <Box flexDirection="column">
                  <Text bold>
                    {row.name.padEnd(nameWidth + 2)}
                    <Text color="success">{row.usd.padStart(usdWidth)}</Text>
                  </Text>
                  <Text dimColor>
                    {'  '}
                    {row.tokens}
                  </Text>
                </Box>
              ))}
            </Box>
          )}
          {live.drops.map(drop => (
            <Box
              position="absolute"
              top={Math.min(drop.y, landing) + (room - live.fall)}
              left={
                drop.wait > 0 && drop.wait < TREMBLE_MS
                  ? 0.5 + 0.5 * Math.sin(drop.wait / 14)
                  : 0
              }
            >
              <Text bold color={shade(drop.amount)}>
                {increment(drop.amount)} <Text bold={false}>{drop.name}</Text>
              </Text>
            </Box>
          ))}
        </Box>
      )}
      <Text bold color={color} wrap="clip">
        {text}
      </Text>
      <Text dimColor wrap="clip">
        {props.label}
      </Text>
    </Box>
  )
}

export default Meter
