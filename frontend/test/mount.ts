import { createPinia, setActivePinia } from 'pinia'
import { type Component, createApp, nextTick } from 'vue'
import { vi } from 'vitest'
import App from '../src/App.vue'
import { createAppRouter } from '../src/router'
import { useSession } from '../src/stores/session'

type Answer = (path: string, init: RequestInit) => { status?: number; body?: unknown }

/** Answers the requests of the page. Returns what was asked. */
export function serve(answer: Answer): string[] {
  const asked: string[] = []
  vi.stubGlobal('fetch', (path: string, init: RequestInit) => {
    asked.push(`${init.method} ${path}`)
    const { status = 200, body = {} } = answer(path, init)
    return Promise.resolve(status === 204 ? new Response(null, { status }) : Response.json(body, { status }))
  })
  return asked
}

let opened: ReturnType<typeof createApp> | null = null

/** Opens the whole application at an address, as somebody or as a visitor, or before the server has said who it is. */
export async function open(path: string, username?: string, known = true): Promise<HTMLElement> {
  opened?.unmount()
  document.body.innerHTML = '<div id="app"></div>'
  history.replaceState(null, '', path)
  const pinia = createPinia()
  setActivePinia(pinia)
  const app = createApp(App as Component)
  app.use(pinia)
  const session = useSession()
  session.set(username ? { id: username, username } : null)
  session.known = known
  const router = createAppRouter()
  app.use(router)
  await router.isReady()
  app.mount('#app')
  opened = app
  await settle()
  return document.body
}

export async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve))
  }
}

export function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find(
    (candidate) => candidate.textContent.trim() === name || candidate.getAttribute('aria-label') === name,
  )
  if (!found) throw new Error(`There is no button ${name}`)
  return found
}

export function type(label: string, value: string): void {
  const text = [...document.querySelectorAll('label')].find((candidate) => candidate.textContent.trim() === label)
  const input = document.getElementById(text!.htmlFor) as HTMLInputElement
  input.value = value
  input.dispatchEvent(new Event('input'))
}
