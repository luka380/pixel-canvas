import {
  type ConnectionState,
  LiveConnection,
  LiveDrawing,
  type LiveSocket,
  type Person,
  type PictureInfo,
  type Position,
  type ServerMessage,
} from '@pixel-canvas/shared'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { liveUrl } from '../api'

/** Connects the page to a picture, and holds what the server says about it. */
export function useLivePicture(id: string, user: string | null, onRejected: () => void) {
  const drawing = new LiveDrawing(crypto.randomUUID(), user)
  const state = ref<ConnectionState>('connecting')
  const closeCode = ref(0)
  const picture = shallowRef<PictureInfo | null>(null)
  const people = shallowRef<Person[]>([])
  const cursors = shallowRef<ReadonlyMap<string, Position>>(new Map())
  const you = ref('')
  /** Grows with every change of the drawing, which itself is not reactive. */
  const version = ref(0)

  const changed = () => version.value++

  function onMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'welcome':
        you.value = message.you
        picture.value = message.picture
        people.value = message.people
        cursors.value = new Map()
        break
      case 'people': {
        people.value = message.people
        const present = new Set(message.people.map((person) => person.id))
        cursors.value = new Map([...cursors.value].filter(([person]) => present.has(person)))
        break
      }
      case 'cursors': {
        const next = new Map(cursors.value)
        for (const cursor of message.cursors) {
          if (cursor.at) next.set(cursor.id, cursor.at)
          else next.delete(cursor.id)
        }
        cursors.value = next
        break
      }
      case 'picture':
        picture.value = message.picture
        break
      case 'rejected':
        onRejected()
    }
    changed()
  }

  const connection = new LiveConnection(drawing, () => new WebSocket(liveUrl(id)) as LiveSocket, {
    onState(next, code) {
      state.value = next
      closeCode.value = code
    },
    onMessage,
  })

  const document = computed(() => {
    void version.value
    return drawing.view()
  })
  const canDraw = computed(() => people.value.find((person) => person.id === you.value)?.canDraw ?? false)
  const unsaved = computed(() => {
    void version.value
    return drawing.unsaved
  })
  const canUndo = computed(() => {
    void version.value
    return canDraw.value && drawing.canUndo
  })
  const canRedo = computed(() => {
    void version.value
    return canDraw.value && drawing.canRedo
  })

  const retry = () => connection.retryNow()
  /** Asks before closing the page while changes exist only here. */
  function warn(event: BeforeUnloadEvent): void {
    if (drawing.unsaved > 0) event.preventDefault()
  }

  onMounted(() => {
    connection.start()
    window.addEventListener('online', retry)
    window.addEventListener('beforeunload', warn)
  })
  onBeforeUnmount(() => {
    connection.stop()
    window.removeEventListener('online', retry)
    window.removeEventListener('beforeunload', warn)
  })

  return {
    drawing,
    state,
    closeCode,
    picture,
    people,
    cursors,
    you,
    version,
    document,
    canDraw,
    unsaved,
    canUndo,
    canRedo,
    changed,
    moveCursor: (at: Position | null) => connection.moveCursor(at),
  }
}

export type LivePicture = ReturnType<typeof useLivePicture>
