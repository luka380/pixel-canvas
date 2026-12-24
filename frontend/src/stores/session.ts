import type { UserDto } from '@pixel-canvas/shared'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api, onSignedOut } from '../api'

/** Who is logged in. The cookie that proves it is out of reach for scripts. */
export const useSession = defineStore('session', () => {
  const user = ref<UserDto | null>(null)
  /** False as long as the server could not be asked. This is not the same as being logged out. */
  const known = ref(false)
  let latest = 0

  function set(next: UserDto | null): void {
    // An answer that is still on its way is older than this.
    latest++
    user.value = next
  }
  onSignedOut(() => set(null))

  /** Asks the server. Without an answer everything stays as it was. */
  async function load(): Promise<void> {
    const mine = ++latest
    try {
      const answer = await api.me()
      if (mine !== latest) return
      if (answer.user?.id !== user.value?.id) user.value = answer.user
      known.value = true
    } catch {
      // The application shows that, see App.vue.
    }
  }

  async function login(username: string, password: string): Promise<void> {
    set((await api.login(username, password)).user)
  }

  async function register(username: string, password: string): Promise<void> {
    set((await api.register(username, password)).user)
  }

  return { user, known, set, load, login, register }
})
