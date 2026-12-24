/** Which part of the picture is visible: a cell (x, y) appears at (x * scale + left, y * scale + top) on the screen. */
export interface View {
  scale: number
  left: number
  top: number
}

export interface Size {
  width: number
  height: number
}

const MAX_SCALE = 64
const MARGIN = 16
/** At least this much of the picture stays visible, so that it cannot get lost. */
const KEEP_VISIBLE = 48

const between = (min: number, value: number, max: number): number => Math.max(min, Math.min(max, value))

const fittingScale = (picture: Size, area: Size): number =>
  Math.min((area.width - 2 * MARGIN) / picture.width, (area.height - 2 * MARGIN) / picture.height)

/** Shows the whole picture, as large as possible and in the middle. */
export function fit(picture: Size, area: Size): View {
  const largest = between(0.25, fittingScale(picture, area), MAX_SCALE)
  const scale = largest >= 2 ? Math.floor(largest) : largest
  return {
    scale,
    left: Math.round((area.width - picture.width * scale) / 2),
    top: Math.round((area.height - picture.height * scale) / 2),
  }
}

/** Moves the picture, but not out of sight. */
export function pan(view: View, dx: number, dy: number, picture: Size, area: Size): View {
  return {
    scale: view.scale,
    left: between(KEEP_VISIBLE - picture.width * view.scale, view.left + dx, area.width - KEEP_VISIBLE),
    top: between(KEEP_VISIBLE - picture.height * view.scale, view.top + dy, area.height - KEEP_VISIBLE),
  }
}

/** Zooms so that the cell under the point (x, y) of the screen stays there. */
export function zoom(view: View, factor: number, x: number, y: number, picture: Size, area: Size): View {
  const smallest = Math.min(1, fittingScale(picture, area))
  const scale = between(smallest, view.scale * factor, MAX_SCALE)
  const change = scale / view.scale
  const moved = { scale, left: x - (x - view.left) * change, top: y - (y - view.top) * change }
  return pan(moved, 0, 0, picture, area)
}

/** Moves the picture just enough to show a cell. */
export function reveal(view: View, x: number, y: number, picture: Size, area: Size): View {
  const [left, top] = [x * view.scale + view.left, y * view.scale + view.top]
  const correct = (start: number, end: number) =>
    Math.max(0, MARGIN - start) - Math.max(0, start + view.scale + MARGIN - end)
  return pan(view, correct(left, area.width), correct(top, area.height), picture, area)
}

/** The position in cells, with fractions. */
export function toCells(view: View, x: number, y: number): { x: number; y: number } {
  return { x: (x - view.left) / view.scale, y: (y - view.top) / view.scale }
}
