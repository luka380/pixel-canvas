<script setup lang="ts">
import type { PictureDto } from '@pixel-canvas/shared'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import DeleteDialog from '../components/DeleteDialog.vue'
import PictureList from '../components/PictureList.vue'
import PixelText from '../components/PixelText.vue'
import RenameDialog from '../components/RenameDialog.vue'
import { useSession } from '../stores/session'

const session = useSession()
const route = useRoute()
const list = ref<InstanceType<typeof PictureList>>()
const renaming = ref<PictureDto | null>(null)
const deleting = ref<PictureDto | null>(null)

const showsInvited = computed(() => route.query.show === 'invited')
const only = computed(() => (showsInvited.value ? { invited: true } : { author: session.user?.username ?? '' }))
</script>

<template>
  <div class="page">
    <div class="row head">
      <h1><PixelText text="My pictures" /></h1>
      <RouterLink class="button primary" to="/new">New picture</RouterLink>
    </div>
    <nav class="tabs" aria-label="Which pictures">
      <RouterLink to="/my-pictures" :class="{ chosen: !showsInvited }" :aria-current="!showsInvited">
        Drawn by me
      </RouterLink>
      <RouterLink to="/my-pictures?show=invited" :class="{ chosen: showsInvited }" :aria-current="showsInvited">
        I am invited to
      </RouterLink>
    </nav>
    <PictureList v-if="showsInvited" key="invited" :only="only">
      <template #empty><p>Nobody has invited you to a picture yet.</p></template>
    </PictureList>
    <PictureList v-else key="mine" ref="list" :only="only">
      <template #default="{ picture }">
        <div class="row actions">
          <button class="button" type="button" :aria-label="`Rename ${picture.name}`" @click="renaming = picture">
            Rename
          </button>
          <button
            class="button danger"
            type="button"
            :aria-label="`Delete ${picture.name}`"
            @click="deleting = picture"
          >
            Delete
          </button>
        </div>
      </template>
      <template #empty>
        <p>You have not drawn anything yet. <RouterLink to="/new">Start a picture</RouterLink></p>
      </template>
    </PictureList>
    <RenameDialog v-if="renaming" :picture="renaming" @close="renaming = null" @renamed="list?.reload()" />
    <DeleteDialog v-if="deleting" :picture="deleting" @close="deleting = null" @deleted="list?.reload()" />
  </div>
</template>

<style scoped>
.head {
  justify-content: space-between;
}

.tabs {
  display: flex;
  gap: 24px;
  border-bottom: 2px solid var(--line);
}

.tabs a {
  padding: 8px 0;
  margin-bottom: -2px;
  color: var(--ink);
  text-decoration: none;
  border-bottom: 4px solid transparent;
}

.tabs a.chosen {
  border-color: var(--accent);
  font-weight: 600;
}

.actions {
  gap: 8px;
  margin-top: 8px;
}

.actions .button {
  flex: 1 1 auto;
  padding: 6px 10px;
}
</style>
