<script setup lang="ts">
import { type PixelDocument, type Position, toHex } from '@pixel-canvas/shared'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { fit, pan, reveal, type Size, toCells, type View, zoom } from './viewport'

/** Shows the picture and turns mouse, fingers and keys into positions on it. */
const props = defineProps<{
  document: PixelDocument
  /** Changes whenever the content of the document does. */
  version: number
  /** Size of the preview under the pointer, or 0 for none. */
  brush: number
  /** Dragging moves the picture instead of drawing. */
  moves: boolean
  cursors: { id: string; name: string; color: string; at: Position }[]
}>()

const emit = defineEmits<{
  start: [x: number, y: number]
  move: [x: number, y: number]
  end: []
  /** Position of the pointer in cells, or null outside. */
  hover: [at: Position | null]
}>()

/** A finger draws only after this time or distance, because it could be the first of two that zoom. */
const TOUCH_DELAY = 90
const TOUCH_DISTANCE = 6
const GRID_FROM_SCALE = 7

const frame = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const area = ref<Size>({ width: 0, height: 0 })
const view = ref<View>({ scale: 1, left: 0, top: 0 })
const pointerCell = ref<Position | null>(null)
const usesKeys = ref(false)
/** After a click the frame around the focused picture would only be in the way. */
const focusedByPointer = ref(false)
let touched = false

/** Pointers that are down, in the coordinates of the screen. */
const pointers = new Map<number, Position>()
let mode: 'idle' | 'waiting' | 'drawing' | 'moving' = 'idle'
let waiting: { timer: ReturnType<typeof setTimeout>; path: Position[] } | null = null

const status = computed(() => {
  void props.version
  const at = pointerCell.value
  if (!at || !props.document.contains(at.x, at.y)) return `${props.document.width} × ${props.document.height}`
  return `Column ${at.x + 1}, row ${at.y + 1}, ${toHex(props.document.colorAt(at.x, at.y))}`
})

// ---- Drawing on the screen, once per frame at most ----

let request = 0
const image = shallowRef<HTMLCanvasElement | null>(null)

function redraw(): void {
  request ||= requestAnimationFrame(() => {
    request = 0
    paint()
  })
}

function paintImage(): void {
  const { width, height, pixels } = props.document
  let target = image.value
  if (target?.width !== width || target.height !== height) {
    target = document.createElement('canvas')
    target.width = width
    target.height = height
    image.value = target
  }
  const context = target.getContext('2d')!
  const data = context.createImageData(width, height)
  // Four bytes at once. All current devices store them in the order alpha, blue, green, red.
  const rgba = new Uint32Array(data.data.buffer)
  for (let i = 0; i < pixels.length; i++) {
    const color = pixels[i]!
    rgba[i] = 0xff000000 | ((color & 255) << 16) | (color & 0xff00) | (color >> 16)
  }
  context.putImageData(data, 0, 0)
}

let imageIsOld = true

function paint(): void {
  const context = canvas.value?.getContext('2d')
  if (!context || !canvas.value) return
  if (imageIsOld) paintImage()
  imageIsOld = false
  const ratio = window.devicePixelRatio || 1
  const { width, height } = area.value
  canvas.value.width = Math.round(width * ratio)
  canvas.value.height = Math.round(height * ratio)
  const { scale, left, top } = view.value
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.imageSmoothingEnabled = false
  const [w, h] = [props.document.width * scale, props.document.height * scale]
  context.drawImage(image.value!, left, top, w, h)

  if (scale >= GRID_FROM_SCALE) {
    context.fillStyle = 'rgb(90 110 135 / 28%)'
    const from = { x: Math.max(0, Math.floor(-left / scale)), y: Math.max(0, Math.floor(-top / scale)) }
    const to = {
      x: Math.min(props.document.width, Math.ceil((width - left) / scale)),
      y: Math.min(props.document.height, Math.ceil((height - top) / scale)),
    }
    for (let x = from.x; x <= to.x; x++) context.fillRect(Math.round(left + x * scale), top, 1, h)
    for (let y = from.y; y <= to.y; y++) context.fillRect(left, Math.round(top + y * scale), w, 1)
  }

  const at = pointerCell.value
  if (at && (props.brush > 0 || usesKeys.value)) {
    const brush = Math.max(1, props.brush)
    const start = Math.floor((brush - 1) / 2)
    const box = [left + (at.x - start) * scale, top + (at.y - start) * scale, brush * scale, brush * scale] as const
    // Two colours, so that it is visible on everything.
    context.lineWidth = 3
    context.strokeStyle = '#ffffff'
    context.strokeRect(...box)
    context.lineWidth = 1.5
    context.strokeStyle = '#14243b'
    context.strokeRect(...box)
  }
}

watch(
  () => [props.document, props.version],
  () => {
    imageIsOld = true
    redraw()
  },
)
watch([view, pointerCell, () => props.brush], redraw)

// ---- View ----

function showAll(): void {
  touched = false
  view.value = fit(props.document, area.value)
}

function zoomBy(factor: number, x = area.value.width / 2, y = area.value.height / 2): void {
  touched = true
  view.value = zoom(view.value, factor, x, y, props.document, area.value)
}

function panBy(dx: number, dy: number): void {
  touched = true
  view.value = pan(view.value, dx, dy, props.document, area.value)
}

// The document is not reactive, only its version is.
const sizeOf = (side: keyof Size) => () => props.version >= 0 && props.document[side]
watch([sizeOf('width'), sizeOf('height')], showAll)
defineExpose({ showAll, zoomBy, focus: () => canvas.value?.focus() })

const observer = new ResizeObserver(([entry]) => {
  const { width, height } = entry!.contentRect
  area.value = { width, height }
  // Someone who has chosen a part of the picture keeps it.
  if (touched) panBy(0, 0)
  else showAll()
  redraw()
})
onMounted(() => observer.observe(frame.value!))
onBeforeUnmount(() => {
  observer.disconnect()
  cancelAnimationFrame(request)
  stopWaiting()
})

function wheel(event: WheelEvent): void {
  const { x, y } = position(event)
  // Touchpads report pinching as a wheel with the control key.
  if (event.ctrlKey || event.metaKey) zoomBy(Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.01)), x, y)
  else if (event.deltaMode || (Math.abs(event.deltaY) >= 100 && event.deltaX === 0))
    zoomBy(event.deltaY < 0 ? 1.25 : 0.8, x, y)
  else panBy(-event.deltaX, -event.deltaY)
}

// ---- Mouse, pen and fingers ----

function position(event: MouseEvent): Position {
  const { left, top } = canvas.value!.getBoundingClientRect()
  return { x: event.clientX - left, y: event.clientY - top }
}

function cellOf(at: Position): Position {
  const { x, y } = toCells(view.value, at.x, at.y)
  return { x: Math.floor(x), y: Math.floor(y) }
}

function hover(at: Position | null): void {
  usesKeys.value = false
  pointerCell.value = at && cellOf(at)
  const cells = at && toCells(view.value, at.x, at.y)
  const { width, height } = props.document
  const isInside = cells && cells.x >= 0 && cells.y >= 0 && cells.x <= width && cells.y <= height
  emit('hover', isInside ? cells : null)
}

function send(type: 'start' | 'move', at: Position): void {
  const { x, y } = cellOf(at)
  if (type === 'start') emit('start', x, y)
  else emit('move', x, y)
}

function stopWaiting(): Position[] {
  if (waiting) clearTimeout(waiting.timer)
  const path = waiting?.path ?? []
  waiting = null
  return path
}

function startDrawing(): void {
  const path = stopWaiting()
  mode = 'drawing'
  path.forEach((at, i) => send(i === 0 ? 'start' : 'move', at))
}

function pointerDown(event: PointerEvent): void {
  if (event.pointerType === 'mouse' && event.button > 1) return
  event.preventDefault()
  focusedByPointer.value = true
  canvas.value!.focus({ preventScroll: true })
  canvas.value!.setPointerCapture(event.pointerId)
  const at = position(event)
  pointers.set(event.pointerId, at)

  if (pointers.size > 1) {
    // A second finger: zoom and move from here on.
    if (mode === 'drawing') emit('end')
    stopWaiting()
    mode = 'moving'
    hover(null)
  } else if (props.moves || event.button === 1) {
    mode = 'moving'
  } else if (event.pointerType === 'touch') {
    mode = 'waiting'
    waiting = { timer: setTimeout(startDrawing, TOUCH_DELAY), path: [at] }
  } else {
    mode = 'drawing'
    hover(at)
    send('start', at)
  }
}

function pointerMove(event: PointerEvent): void {
  const at = position(event)
  const before = pointers.get(event.pointerId)
  if (!before) {
    hover(at)
    return
  }
  if (mode === 'moving') {
    moveView(event.pointerId, before, at)
    pointers.set(event.pointerId, at)
    return
  }
  pointers.set(event.pointerId, at)
  hover(at)
  if (mode === 'waiting' && waiting) {
    waiting.path.push(at)
    const first = waiting.path[0]!
    if (Math.hypot(at.x - first.x, at.y - first.y) > TOUCH_DISTANCE) startDrawing()
  } else if (mode === 'drawing') {
    // The browser combines fast movements. This gets the positions in between.
    const steps = event.getCoalescedEvents?.() ?? []
    for (const step of steps.length > 0 ? steps : [event]) send('move', position(step))
  }
}

function moveView(id: number, before: Position, after: Position): void {
  const other = [...pointers].find(([pointer]) => pointer !== id)?.[1]
  if (other) {
    const distance = (at: Position) => Math.max(1, Math.hypot(at.x - other.x, at.y - other.y))
    zoomBy(distance(after) / distance(before), (after.x + other.x) / 2, (after.y + other.y) / 2)
    panBy((after.x - before.x) / 2, (after.y - before.y) / 2)
  } else {
    panBy(after.x - before.x, after.y - before.y)
  }
}

function pointerUp(event: PointerEvent): void {
  if (!pointers.delete(event.pointerId)) return
  // A short tap ends before the waiting time is over.
  if (mode === 'waiting' && event.type === 'pointerup') startDrawing()
  stopWaiting()
  if (mode === 'drawing') emit('end')
  // One finger that is left after zooming does not start to draw.
  if (pointers.size === 0) mode = 'idle'
  if (event.pointerType === 'touch') hover(null)
}

// ---- Keyboard ----

const STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

function keyDown(event: KeyboardEvent): void {
  focusedByPointer.value = false
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const { width, height } = props.document
  const at = pointerCell.value ?? { x: Math.floor(width / 2), y: Math.floor(height / 2) }
  const step = STEPS[event.key]
  if (step) {
    const distance = event.shiftKey ? 8 : 1
    const x = Math.max(0, Math.min(width - 1, at.x + step[0] * distance))
    const y = Math.max(0, Math.min(height - 1, at.y + step[1] * distance))
    usesKeys.value = true
    pointerCell.value = { x, y }
    view.value = reveal(view.value, x, y, props.document, area.value)
    emit('hover', { x: x + 0.5, y: y + 0.5 })
    if (mode === 'drawing') emit('move', x, y)
  } else if (event.key === ' ' || event.key === 'Enter') {
    if (event.repeat || mode !== 'idle') return event.preventDefault()
    usesKeys.value = true
    pointerCell.value = at
    mode = 'drawing'
    emit('start', at.x, at.y)
  } else {
    return
  }
  event.preventDefault()
}

function keyUp(event: KeyboardEvent): void {
  if ((event.key === ' ' || event.key === 'Enter') && mode === 'drawing') stopKeys()
}

function blurred(): void {
  focusedByPointer.value = false
  stopKeys()
}

function stopKeys(): void {
  if (mode !== 'drawing' || pointers.size > 0) return
  mode = 'idle'
  emit('end')
}
</script>

<template>
  <div ref="frame" class="frame">
    <canvas
      ref="canvas"
      tabindex="0"
      role="application"
      aria-label="Drawing area. The arrow keys move to a cell, and faster with Shift. Space uses the tool."
      :class="{ moves, quiet: focusedByPointer }"
      @pointerdown="pointerDown"
      @pointermove="pointerMove"
      @pointerup="pointerUp"
      @pointercancel="pointerUp"
      @pointerleave="pointers.size === 0 && hover(null)"
      @wheel.prevent="wheel"
      @keydown="keyDown"
      @keyup="keyUp"
      @blur="blurred"
      @contextmenu.prevent
    />
    <div
      v-for="{ id, name, color, at } in cursors"
      :key="id"
      class="cursor"
      :style="{
        transform: `translate(${at.x * view.scale + view.left}px, ${at.y * view.scale + view.top}px)`,
        color,
      }"
      aria-hidden="true"
    >
      <svg viewBox="0 0 8 10" width="16" height="20" shape-rendering="crispEdges">
        <path fill="#fff" d="M0 0h2v1h1v1h1v1h1v1h1v1h1v1h1v2h-3v1h-1v1h-2v-1H0z" />
        <path fill="currentColor" d="M1 1v7h2v-1h1v-1h2V5h-1V4h-1V3h-1V2h-1V1z" />
      </svg>
      <span :style="{ background: color }">{{ name }}</span>
    </div>
    <p class="status" :aria-live="usesKeys ? 'polite' : 'off'" data-testid="cell">{{ status }}</p>
  </div>
</template>

<style scoped>
.frame {
  position: relative;
  overflow: hidden;
  min-width: 0;
  min-height: 0;
}

canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}

canvas.moves {
  cursor: grab;
}

canvas.moves:active {
  cursor: grabbing;
}

canvas:focus-visible {
  outline-offset: -3px;
}

canvas.quiet:focus-visible {
  outline: none;
}

.cursor {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  align-items: start;
  pointer-events: none;
}

.cursor span {
  margin: 14px 0 0 -2px;
  padding: 1px 6px;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (prefers-reduced-motion: no-preference) {
  .cursor {
    transition: transform 0.06s linear;
  }
}

.status {
  position: absolute;
  left: 8px;
  bottom: 8px;
  padding: 2px 8px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  background: var(--surface);
  color: var(--muted);
  pointer-events: none;
}
</style>
