import {
  CLOSE,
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

/** A UUID. The function of the browser for it exists only on HTTPS and localhost. */
function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

/** Connects the page to a picture, and holds what the server says about it. */
export function useLivePicture(id: string, user: string | null, onRejected: () => void) {
  const drawing = new LiveDrawing(randomId(), user)
  const state = ref<ConnectionState>('connecting')
  const closeCode = ref(0)
  /** The server had no place at the last attempt. */
  const isFull = ref(false)
  /** Set when the page had to stop although some of the own changes had not arrived. */
  const lostChanges = ref(false)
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
      if (next !== 'connecting') isFull.value = code === CLOSE.full
      if (next === 'ended') lostChanges.value = drawing.hasUnconfirmed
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

  /** For somebody who is not logged in any more. */
  function signOut(): void {
    if (state.value === 'ended') return
    connection.stop()
    lostChanges.value = drawing.hasUnconfirmed
    closeCode.value = CLOSE.signedOut
    state.value = 'ended'
  }

  const retry = () => connection.retryNow()
  /** Sends the last changes, and returns whether some would be lost because there is no connection. */
  function wouldLose(): boolean {
    connection.flush()
    return (state.value === 'offline' || state.value === 'connecting') && drawing.hasUnconfirmed
  }
  function warn(event: BeforeUnloadEvent): void {
    if (wouldLose()) event.preventDefault()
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
    isFull,
    lostChanges,
    signOut,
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
    wouldLose,
    moveCursor: (at: Position | null) => connection.moveCursor(at),
  }
}
