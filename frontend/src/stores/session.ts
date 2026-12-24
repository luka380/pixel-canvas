import type { UserDto } from '@pixel-canvas/shared'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api, onSignedOut } from '../api'

/** Who is logged in. The cookie that proves it is out of reach for scripts. */
export const useSession = defineStore('session', () => {
  const user = ref<UserDto | null>(null)

  onSignedOut(() => (user.value = null))

  async function load(): Promise<void> {
    try {
      user.value = (await api.me()).user
    } catch {
      // The pages say themselves that the server cannot be reached.
      user.value = null
    }
  }

  async function login(username: string, password: string): Promise<void> {
    user.value = (await api.login(username, password)).user
  }

  async function register(username: string, password: string): Promise<void> {
    user.value = (await api.register(username, password)).user
  }

  async function logout(): Promise<void> {
    await api.logout()
    user.value = null
  }

  return { user, load, login, register, logout }
})
