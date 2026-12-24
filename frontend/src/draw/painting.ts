import { allCells, brushCells, floodFill, lineBetween, type LiveDrawing, WHITE } from '@pixel-canvas/shared'
import { ref } from 'vue'

export const TOOLS = ['pencil', 'eraser', 'fill', 'picker', 'hand'] as const
export type Tool = (typeof TOOLS)[number]

const RECENT_COLORS = 8

/** Turns movements over the cells into changes, depending on the chosen tool. */
export function usePainting(drawing: LiveDrawing, changed: () => void) {
  const tool = ref<Tool>('pencil')
  const color = ref(0x14243b)
  const brush = ref(1)
  const recent = ref<number[]>([])
  let stroke: { x: number; y: number; color: number; painted: Set<number> } | null = null
  let toolBeforePicker: Tool = 'pencil'

  function choose(next: Tool): void {
    if (next === 'picker' && tool.value !== 'picker') toolBeforePicker = tool.value
    end()
    tool.value = next
  }

  function start(x: number, y: number): void {
    const view = drawing.view()
    if (!view) return
    if (tool.value === 'pencil' || tool.value === 'eraser') {
      drawing.beginAction()
      stroke = { x, y, color: tool.value === 'eraser' ? WHITE : color.value, painted: new Set() }
      if (tool.value === 'pencil') remember(color.value)
      move(x, y)
    } else if (!view.contains(x, y)) {
      return
    } else if (tool.value === 'fill') {
      if (view.colorAt(x, y) === color.value) return
      drawing.beginAction()
      drawing.paint(color.value, floodFill(view, x, y))
      remember(color.value)
      changed()
    } else if (tool.value === 'picker') {
      color.value = view.colorAt(x, y)
      tool.value = toolBeforePicker
    }
  }

  function move(x: number, y: number): void {
    const view = drawing.view()
    if (!stroke || !view) return
    const { painted } = stroke
    const cells = lineBetween(stroke.x, stroke.y, x, y)
      .flatMap(([lineX, lineY]) => brushCells(view, lineX, lineY, brush.value))
      .filter((cell) => !painted.has(cell))
    stroke.x = x
    stroke.y = y
    if (cells.length === 0) return
    for (const cell of cells) painted.add(cell)
    drawing.paint(stroke.color, cells)
    changed()
  }

  function end(): void {
    stroke = null
  }

  function undo(): void {
    end()
    drawing.undo()
    changed()
  }

  function redo(): void {
    end()
    drawing.redo()
    changed()
  }

  /** Paints everything white. Like any other action it can be undone. */
  function clear(): void {
    const view = drawing.view()
    if (!view) return
    end()
    drawing.beginAction()
    drawing.paint(WHITE, allCells(view))
    changed()
  }

  function remember(used: number): void {
    recent.value = [used, ...recent.value.filter((other) => other !== used)].slice(0, RECENT_COLORS)
  }

  return { tool, color, brush, recent, choose, start, move, end, undo, redo, clear }
}

export type Painting = ReturnType<typeof usePainting>
