<script setup lang="ts">
import { CLOSE, LIMITS, toHex } from '@pixel-canvas/shared'
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { accessNote } from '../access'
import DeleteDialog from '../components/DeleteDialog.vue'
import ModalDialog from '../components/ModalDialog.vue'
import PixelIcon from '../components/PixelIcon.vue'
import ThemeButton from '../components/ThemeButton.vue'
import ColorPanel from '../draw/ColorPanel.vue'
import DrawingArea from '../draw/DrawingArea.vue'
import ExportDialog from '../draw/ExportDialog.vue'
import { useLivePicture } from '../draw/live-picture'
import { type Tool, usePainting } from '../draw/painting'
import { personColor } from '../draw/palette'
import PeopleList from '../draw/PeopleList.vue'
import SettingsDialog from '../draw/SettingsDialog.vue'
import { keyOf } from '../draw/shortcuts'
import ToolBar from '../draw/ToolBar.vue'
import { useSession } from '../stores/session'
import { useToasts } from '../stores/toasts'

const route = useRoute()
const router = useRouter()
const session = useSession()
const toasts = useToasts()
const id = String(route.params.id)

const live = useLivePicture(id, session.user?.id ?? null, () => {
  toasts.show('You may no longer draw on this picture. Your last changes were not accepted.', 'error')
})
const painting = usePainting(live.drawing, live.changed)
// Refs have to be on the top level to be used directly in the template.
const { state, picture, people, you, version, document: drawing, canDraw, unsaved, canUndo, canRedo, isFull } = live
const { tool, color, brush, recent } = painting

const area = useTemplateRef<InstanceType<typeof DrawingArea>>('area')
const dialog = ref<'export' | 'settings' | 'delete' | 'people' | 'leave' | null>(null)
const showsColors = ref(false)

const isOwner = computed(() => picture.value !== null && picture.value.owner === session.user?.username)
const moves = computed(() => tool.value === 'hand' || !canDraw.value)
const cursors = computed(() =>
  people.value.flatMap(({ id: person, name }) => {
    const at = person === you.value ? undefined : live.cursors.value.get(person)
    return at && name ? [{ id: person, name, color: personColor(name), at }] : []
  }),
)
const presentCount = computed(() => people.value.filter((person) => person.name).length)

const saving = computed(() => {
  if (isFull.value) return { text: 'Full, trying again', kind: 'offline' }
  if (state.value === 'connecting') return { text: 'Connecting…', kind: 'offline' }
  if (state.value === 'offline') {
    return { text: unsaved.value > 0 ? 'Offline, changes are kept here' : 'Offline, trying again', kind: 'offline' }
  }
  return unsaved.value > 0 ? { text: 'Saving…', kind: 'busy' } : { text: 'Saved', kind: 'good' }
})

/** Why the page cannot go on, if so. */
const ending = computed(() => {
  if (state.value !== 'ended') return null
  switch (live.closeCode.value) {
    case CLOSE.notFound:
      if (!picture.value)
        return { title: 'This picture does not exist', text: 'It was deleted, or the address is wrong.' }
      return { title: 'This picture was deleted', text: `${picture.value.owner} has just deleted it for everybody.` }
    case CLOSE.signedOut: {
      const lost = live.lostChanges.value ? 'Your last changes could not be saved any more. ' : ''
      return { title: 'You are logged out', text: `${lost}Log in again to go on drawing.` }
    }
    default:
      return { title: 'The connection was closed', text: 'Reload the page to go on.' }
  }
})

watch(picture, (info) => {
  if (info) document.title = `${info.name} · Pixel Canvas`
})
watch(ending, async (value) => {
  if (!value) return
  if (dialog.value === 'settings' || dialog.value === 'people') dialog.value = null
  if (live.closeCode.value !== CLOSE.signedOut) return
  session.set(null)
  // Somebody else can have logged in since, in another tab.
  await session.load()
})
if (session.user) {
  watch(
    () => session.user,
    (user) => user || live.signOut(),
  )
}

function clear(): void {
  painting.clear()
  toasts.show('The picture is cleared. Undo brings it back.')
}

async function deleted(): Promise<void> {
  toasts.show('The picture is deleted.')
  await router.push('/my-pictures')
}

/** Asks before leaving while the connection is lost and changes exist only here. */
let answer: ((leave: boolean) => void) | null = null
onBeforeRouteLeave(() => {
  if (!live.wouldLose()) return true
  dialog.value = 'leave'
  return new Promise<boolean>((resolve) => (answer = resolve))
})
function decide(leave: boolean): void {
  answer?.(leave)
  answer = null
  dialog.value = null
}

const TOOL_KEYS: Record<string, Tool> = { p: 'pencil', b: 'pencil', e: 'eraser', f: 'fill', i: 'picker', h: 'hand' }

function shortcut(event: KeyboardEvent): void {
  const target = event.target as HTMLElement
  if (dialog.value || target.matches('input:not([type=range]), select, textarea')) return
  const key = keyOf(event)
  if (event.ctrlKey || event.metaKey) {
    if (key === 'z' && !event.shiftKey && canUndo.value) painting.undo()
    else if ((key === 'y' || (key === 'z' && event.shiftKey)) && canRedo.value) painting.redo()
    else if (key !== 'z' && key !== 'y') return
  } else if (TOOL_KEYS[key] && canDraw.value) painting.choose(TOOL_KEYS[key])
  else if (key === '+' || key === '=') area.value?.zoomBy(1.5)
  else if (key === '-') area.value?.zoomBy(1 / 1.5)
  else if (key === '0') area.value?.showAll()
  else if (key === '[') brush.value = Math.max(LIMITS.brush.min, brush.value - 1)
  else if (key === ']') brush.value = Math.min(LIMITS.brush.max, brush.value + 1)
  else return
  event.preventDefault()
}

onMounted(() => window.addEventListener('keydown', shortcut))
onBeforeUnmount(() => window.removeEventListener('keydown', shortcut))
</script>

<template>
  <div class="layout">
    <header>
      <RouterLink class="button square" to="/gallery" aria-label="Back to the gallery" title="Back to the gallery">
        <PixelIcon name="back" />
      </RouterLink>
      <div class="title">
        <h1>{{ picture?.name ?? 'Picture' }}</h1>
        <p v-if="picture" class="muted">
          by <RouterLink :to="{ path: '/gallery', query: { author: picture.owner } }">{{ picture.owner }}</RouterLink>
        </p>
      </div>
      <p v-if="!ending" class="saving" :class="saving.kind" role="status">
        <span class="light" /><span class="saving-text">{{ saving.text }}</span>
      </p>
      <button
        v-if="picture && !ending"
        class="button people-button"
        type="button"
        :aria-label="`People here now: ${presentCount}`"
        @click="dialog = 'people'"
      >
        <PixelIcon name="people" /> {{ presentCount }}
      </button>
      <button
        class="button square"
        type="button"
        aria-label="Export as PNG"
        title="Export as PNG"
        :disabled="!drawing"
        @click="dialog = 'export'"
      >
        <PixelIcon name="download" />
      </button>
      <button
        v-if="isOwner"
        class="button square"
        type="button"
        aria-label="Settings"
        title="Settings"
        @click="dialog = 'settings'"
      >
        <PixelIcon name="settings" />
      </button>
      <span class="theme"><ThemeButton /></span>
    </header>

    <div v-if="ending" class="ending">
      <h2>{{ ending.title }}</h2>
      <p>{{ ending.text }}</p>
      <div class="row">
        <RouterLink
          v-if="live.closeCode.value === CLOSE.signedOut"
          class="button primary"
          :to="{ path: '/login', query: { next: route.fullPath } }"
        >
          Log in
        </RouterLink>
        <RouterLink class="button" to="/gallery">Go to the gallery</RouterLink>
      </div>
    </div>

    <template v-else>
      <ToolBar
        class="tools"
        :tool="canDraw ? tool : 'hand'"
        :can-draw="canDraw"
        :can-undo="canUndo"
        :can-redo="canRedo"
        @choose="painting.choose"
        @undo="painting.undo"
        @redo="painting.redo"
        @clear="clear"
        @zoom="area?.zoomBy($event)"
        @fit="area?.showAll()"
      >
        <button
          class="button square color-button"
          type="button"
          aria-label="Colour and size"
          :aria-expanded="showsColors"
          :disabled="!canDraw"
          @click="showsColors = !showsColors"
        >
          <span :style="{ background: toHex(color) }" />
        </button>
      </ToolBar>

      <DrawingArea
        v-if="drawing"
        ref="area"
        class="area"
        :document="drawing"
        :version="version"
        :brush="moves ? 0 : tool === 'pencil' || tool === 'eraser' ? brush : 1"
        :moves="moves"
        :cursors="cursors"
        @start="painting.start"
        @move="painting.move"
        @end="painting.end"
        @hover="live.moveCursor"
      />
      <div v-else-if="isFull" class="area waiting" role="status">
        <h2>This picture is full</h2>
        <p v-if="session.user">
          Too many people have it open at the moment, or you have it open in too many windows. You get in as soon as
          there is a place.
        </p>
        <p v-else>
          Too many visitors are watching at the moment. You get in as soon as there is a place. People who may draw here
          have places of their own, so
          <RouterLink :to="{ path: '/login', query: { next: route.fullPath } }">log in</RouterLink> if you are one of
          them.
        </p>
      </div>
      <p v-else class="area waiting muted">Loading the picture…</p>

      <aside :class="{ open: showsColors && canDraw }">
        <ColorPanel v-if="canDraw" v-model:color="color" v-model:brush="brush" :recent="recent" />
        <p v-else-if="picture" class="note">
          <template v-if="session.user">{{ accessNote(picture.access, picture.owner) }}. You can watch.</template>
          <template v-else>
            You are watching.
            <RouterLink :to="{ path: '/login', query: { next: route.fullPath } }">Log in</RouterLink> to draw.
            {{ accessNote(picture.access, picture.owner) }}.
          </template>
        </p>
        <section class="people">
          <h2>Here now</h2>
          <PeopleList :people="people" :you="you" />
        </section>
      </aside>
    </template>

    <ExportDialog
      v-if="dialog === 'export' && drawing"
      :picture="drawing"
      :name="picture?.name ?? ''"
      @close="dialog = null"
    />
    <SettingsDialog
      v-if="dialog === 'settings'"
      :id="id"
      @close="dialog === 'settings' && (dialog = null)"
      @delete="dialog = 'delete'"
    />
    <DeleteDialog
      v-if="dialog === 'delete'"
      :picture="{ id, name: picture?.name ?? '' }"
      @close="dialog = null"
      @deleted="deleted"
    />
    <ModalDialog v-if="dialog === 'leave'" title="Leave without your last changes?" @close="decide(false)">
      <p>The connection is lost, so your last changes could not be sent. They are lost when you leave now.</p>
      <div class="row">
        <button class="button primary" type="button" autofocus @click="decide(false)">Stay</button>
        <button class="button danger" type="button" @click="decide(true)">Leave</button>
      </div>
    </ModalDialog>
    <ModalDialog v-if="dialog === 'people'" title="Here now" @close="dialog = null">
      <PeopleList :people="people" :you="you" />
      <p v-if="picture" class="muted">{{ accessNote(picture.access, picture.owner) }}.</p>
    </ModalDialog>
  </div>
</template>

<style scoped>
.layout {
  height: 100dvh;
  display: grid;
  grid-template: 'header header header' auto 'tools area side' minmax(0, 1fr) / auto minmax(0, 1fr) 264px;
}

header {
  grid-area: header;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  background: var(--surface);
  border-bottom: 2px solid var(--line);
}

.title {
  flex: 1;
  min-width: 0;
}

h1 {
  font-size: 18px;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.title p {
  font-size: 13px;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.saving {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  white-space: nowrap;
}

.light {
  width: 10px;
  height: 10px;
  background: currentColor;
}

.saving.good {
  color: var(--good);
}

.saving.busy,
.saving.offline {
  color: var(--busy);
}

.people-button,
.color-button {
  display: none;
}

.tools {
  grid-area: tools;
  background: var(--surface);
  border-right: 2px solid var(--line);
}

.area {
  grid-area: area;
}

.waiting {
  place-self: center;
  max-width: 48ch;
  padding: 20px;
  display: grid;
  gap: 12px;
}

aside {
  grid-area: side;
  padding: 16px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 24px;
  background: var(--surface);
  border-left: 2px solid var(--line);
  overflow: auto;
}

aside h2 {
  font-size: 15px;
  margin-bottom: 8px;
}

.ending {
  grid-area: 2 / 1 / 3 / -1;
  place-self: center;
  padding: 20px;
  display: grid;
  gap: 16px;
}

@media (max-width: 899px) {
  .layout {
    grid-template: 'header' auto 'area' minmax(0, 1fr) 'side' auto 'tools' auto / minmax(0, 1fr);
  }

  header {
    gap: 8px;
    padding: 6px 8px;
  }

  .people-button {
    display: inline-flex;
    padding: 6px 10px;
  }

  .color-button {
    display: grid;
  }

  .color-button span {
    width: 24px;
    height: 24px;
    box-shadow: 0 0 0 2px var(--line);
  }

  .tools {
    border-right: 0;
    border-top: 2px solid var(--line);
  }

  aside {
    padding: 12px;
    max-height: 45dvh;
    border-left: 0;
    border-top: 2px solid var(--line);
  }

  aside:not(.open):not(:has(.note)),
  aside .people {
    display: none;
  }
}

@media (max-width: 599px) {
  .saving:not(.offline) .saving-text {
    /* The light is enough while all is well. The text stays for screen readers. */
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .theme {
    display: none;
  }
}

/* A phone that is held sideways: everything beside the picture, because height is what is missing. */
@media (max-height: 500px) and (min-width: 600px) {
  .layout {
    grid-template: 'header header header' auto 'tools area side' minmax(0, 1fr) / auto minmax(0, 1fr) auto;
  }

  header {
    padding: 2px 8px;
  }

  .tools {
    border-top: 0;
    border-right: 2px solid var(--line);
  }

  aside {
    width: 264px;
    max-height: none;
    border-top: 0;
    border-left: 2px solid var(--line);
  }
}
</style>
