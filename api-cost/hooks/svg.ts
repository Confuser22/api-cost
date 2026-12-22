// The big total as an SVG, so it is drawn in a real font at any size and the
// falling amount moves smoothly (SMIL animation, no script).

export type MeterArgs = {
  /** The total before the latest amount; equal to `to` when nothing falls. */
  from: number
  /** The total now. */
  to: number
  /** The line under the total. */
  label: string
  /** An index into FONT_SIZES. */
  size: number
  /** How far the amount falls before it lands, in pixels. */
  fall: number
  /** The model the falling amount is for, drawn beside it. */
  name?: string
}

export type MeterSvg = { source: string; width: number; height: number; alt: string }

/** The total's font size in pixels, smallest to largest. */
export const FONT_SIZES = [30, 42, 58, 78, 104] as const

// EDIT HERE to change the typeface or the colours. The font must be one that
// is installed on the computer; the names after the first are fallbacks.
const FONT_FAMILY =
  "'Segoe UI Variable Display','Segoe UI','SF Pro Display','Inter',system-ui,sans-serif"
const TOTAL_COLOR = '#3fb950'
const FLASH_COLOR = '#ffd33d'
const DROP_COLOR = '#56d364'
const LABEL_COLOR = '#8b949e'

/** Seconds a new amount hangs at the top, to be read, before it falls. */
const HOLD = 1

/** Pixels per second squared: what makes the fall read as weight. */
const GRAVITY = 700

function escape(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

export function total(usd: number): string {
  return usd > 0 && usd < 0.01 ? '<$0.01' : `$${usd.toFixed(2)}`
}

export function increment(usd: number): string {
  if (usd < 0.0005) {
    return '+<$0.001'
  }

  return `+$${usd.toFixed(usd < 0.01 ? 3 : 2)}`
}

function round(n: number): number {
  return Math.round(n * 100) / 100
}

/** A rough width of `text` in a bold sans at `size`, to size the drawing by. */
function widthOf(text: string, size: number): number {
  let ems = 0

  for (const char of text) {
    ems += char === '.' || char === ',' || char === ' ' || char === '·' ? 0.3 : 0.6
  }

  return ems * size
}

export function meterSvg(args: MeterArgs): MeterSvg {
  const index = Math.max(0, Math.min(FONT_SIZES.length - 1, Math.round(args.size)))
  const font = FONT_SIZES[index] ?? 58
  const dropFont = Math.max(14, Math.round(font * 0.36))
  const labelFont = Math.max(12, Math.round(font * 0.24))
  const pad = Math.round(font * 0.12) + 4
  const fall = Math.max(0, Math.round(args.fall))
  const baseline = fall + Math.round(font * 0.92)
  const labelBaseline = baseline + Math.round(labelFont * 1.7)
  const height = labelBaseline + Math.round(labelFont * 0.6)
  const isFalling = args.to > args.from + 1e-9 && fall > 0
  const before = total(args.from)
  const after = total(args.to)
  const width = Math.ceil(
    pad * 2 +
      Math.max(
        widthOf(after, font),
        widthOf(before, font),
        widthOf(args.label, labelFont),
      ) *
        1.08,
  )

  // y = t squared, exactly: a body falling from rest.
  const seconds = round(Math.max(0.35, Math.sqrt((2 * fall) / GRAVITY)))
  const landing = round(baseline - font * 0.74)
  const start = Math.round(dropFont * 1.1)
  const landed = round(HOLD + seconds)

  const falling = isFalling
    ? `<text class="drop" x="${pad}" y="${start}" font-size="${dropFont}">${escape(increment(args.to - args.from))}${args.name === undefined ? '' : `<tspan class="who" dx="${Math.round(dropFont * 0.35)}">${escape(args.name)}</tspan>`}` +
      `<animate attributeName="y" values="${start};${landing}" keyTimes="0;1" calcMode="spline" keySplines="0.333 0 0.667 0.333" begin="${HOLD}s" dur="${seconds}s" fill="freeze"/>` +
      `<animate attributeName="opacity" values="1;0" begin="${landed}s" dur="0.12s" fill="freeze"/>` +
      `</text>`
    : ''
  const old = isFalling
    ? `<text class="total" font-size="${font}">${escape(before)}` +
      `<set attributeName="opacity" to="0" begin="${landed}s" fill="freeze"/></text>`
    : ''
  const now = isFalling
    ? `<text class="total" font-size="${font}" opacity="0">${escape(after)}` +
      `<set attributeName="opacity" to="1" begin="${landed}s" fill="freeze"/>` +
      `<animate attributeName="fill" values="${FLASH_COLOR};${TOTAL_COLOR}" begin="${landed}s" dur="0.7s" fill="freeze"/>` +
      `</text>`
    : `<text class="total" font-size="${font}">${escape(after)}</text>`
  // The landing: the total jumps a little larger, then settles.
  const pop = isFalling
    ? `<animateTransform attributeName="transform" type="scale" values="1;1.09;1" keyTimes="0;0.3;1" begin="${landed}s" dur="0.32s"/>`
    : ''

  const source =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<style>` +
    `text{font-family:${FONT_FAMILY};font-variant-numeric:tabular-nums}` +
    `.total{font-weight:700;fill:${TOTAL_COLOR};letter-spacing:-0.02em}` +
    `.drop{font-weight:700;fill:${DROP_COLOR}}` +
    `.who{font-weight:600;fill:${LABEL_COLOR}}` +
    `.label{font-weight:500;fill:${LABEL_COLOR}}` +
    `</style>` +
    falling +
    `<g transform="translate(${pad} ${baseline})"><g>${pop}${old}${now}</g></g>` +
    `<text class="label" x="${pad}" y="${labelBaseline}" font-size="${labelFont}">${escape(args.label)}</text>` +
    `</svg>`

  return {
    source,
    width,
    height,
    alt: `${after} estimated at API list prices. ${args.label}`,
  }
}
