<script setup lang="ts">
import { LIMITS, type PictureDto, type PicturePageDto, SORT_ORDERS, type SortOrder } from '@pixel-canvas/shared'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { api, messageOf, type PictureQuery } from '../api'
import PictureGrid from './PictureGrid.vue'

/** Pictures with search, order and pages. All of it is part of the address, so it can be shared and survives "back". */
const props = defineProps<{ only: Pick<PictureQuery, 'author' | 'invited' | 'mine'> }>()
defineSlots<{ default?(props: { picture: PictureDto }): unknown; empty(): unknown }>()

const SORT_LABELS: Record<SortOrder, string> = {
  changed: 'Last drawn on',
  newest: 'Newest first',
  oldest: 'Oldest first',
}

const route = useRoute()
const router = useRouter()
const result = ref<PicturePageDto>()
const failure = ref('')
const loading = ref(false)

const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const search = computed(() => text(route.query.search).slice(0, LIMITS.searchText))
const sort = computed(() => SORT_ORDERS.find((order) => order === route.query.sort) ?? 'changed')
const page = computed(() => Math.min(LIMITS.page, Math.max(1, Math.floor(Number(route.query.page)) || 1)))
const typed = ref(search.value)
watch(search, (value) => (typed.value = value))

let latest = 0
async function load(): Promise<void> {
  const mine = ++latest
  loading.value = true
  try {
    const answer = await api.pictures({
      ...props.only,
      ...(search.value && { search: search.value }),
      sort: sort.value,
      page: page.value,
    })
    // An older answer must not replace a newer one.
    if (mine !== latest) return
    result.value = answer
    failure.value = ''
    // The last picture of the last page can have been deleted.
    if (answer.page > answer.pages) await show({ page: String(answer.pages) })
  } catch (error) {
    if (mine === latest) failure.value = messageOf(error)
  } finally {
    if (mine === latest) loading.value = false
  }
}

function show(change: Record<string, string | undefined>): Promise<unknown> {
  return router.push({ query: { ...route.query, page: undefined, ...change } })
}

watch([() => props.only.author, search, sort, page], load, { immediate: true })
defineExpose({ reload: load })
</script>

<template>
  <div class="stack">
    <form class="row" role="search" @submit.prevent="show({ search: typed.trim() || undefined })">
      <input
        v-model="typed"
        class="input search"
        type="search"
        aria-label="Search for a name or a person"
        placeholder="Name or person"
        :maxlength="LIMITS.searchText"
      />
      <button class="button" type="submit">Search</button>
      <select
        class="input order"
        aria-label="Order"
        :value="sort"
        @change="show({ sort: ($event.target as HTMLSelectElement).value })"
      >
        <option v-for="order in SORT_ORDERS" :key="order" :value="order">{{ SORT_LABELS[order] }}</option>
      </select>
    </form>

    <div v-if="failure" class="row" role="alert">
      <p class="error">{{ failure }}</p>
      <button class="button" type="button" @click="load">Try again</button>
    </div>
    <template v-else-if="result">
      <p class="muted" role="status">
        {{ result.total === 1 ? '1 picture' : `${result.total} pictures` }}
        <template v-if="search">
          for “{{ search }}”.
          <RouterLink :to="{ query: { ...route.query, search: undefined, page: undefined } }">Show all</RouterLink>
        </template>
      </p>
      <PictureGrid v-if="result.pictures.length > 0" :pictures="result.pictures" :aria-busy="loading">
        <template v-if="$slots.default" #default="{ picture }"><slot :picture="picture" /></template>
      </PictureGrid>
      <slot v-else-if="!search" name="empty" />
      <nav v-if="result.pages > 1" class="row pages" aria-label="Pages">
        <button class="button" type="button" :disabled="page <= 1" @click="show({ page: String(page - 1) })">
          Previous
        </button>
        <span>Page {{ result.page }} of {{ result.pages }}</span>
        <button class="button" type="button" :disabled="page >= result.pages" @click="show({ page: String(page + 1) })">
          Next
        </button>
      </nav>
    </template>
    <p v-else class="muted">Loading…</p>
  </div>
</template>

<style scoped>
.search {
  flex: 1 1 220px;
}

.order {
  width: auto;
}

.pages {
  justify-content: center;
}
</style>
