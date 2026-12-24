import { watch } from 'vue'
import { createRouter, createWebHistory, type RouteLocationNormalized, type Router } from 'vue-router'
import { useSession } from './stores/session'
import AccountView from './views/AccountView.vue'
import GalleryView from './views/GalleryView.vue'
import HomeView from './views/HomeView.vue'
import LoginView from './views/LoginView.vue'
import MyPicturesView from './views/MyPicturesView.vue'
import NewPictureView from './views/NewPictureView.vue'
import NotFoundView from './views/NotFoundView.vue'
import RegisterView from './views/RegisterView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    title: string
    /** Only for people who are logged in, or only for those who are not. */
    only?: 'members' | 'visitors'
    /** The page uses the whole window and has a header of its own. */
    fullWindow?: boolean
  }
}

/** Where to go after logging in. Only addresses of this application count. */
export const nextPage = (next: unknown): string =>
  typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/my-pictures'

export function createAppRouter(): Router {
  const router = createRouter({
    history: createWebHistory(),
    scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
    routes: [
      { path: '/', name: 'home', component: HomeView, meta: { title: 'Draw together' } },
      { path: '/gallery', name: 'gallery', component: GalleryView, meta: { title: 'Gallery' } },
      {
        path: '/my-pictures',
        name: 'mine',
        component: MyPicturesView,
        meta: { title: 'My pictures', only: 'members' },
      },
      { path: '/account', name: 'account', component: AccountView, meta: { title: 'Your account', only: 'members' } },
      { path: '/new', name: 'new', component: NewPictureView, meta: { title: 'New picture', only: 'members' } },
      {
        path: '/pictures/:id',
        name: 'picture',
        component: () => import('./views/DrawView.vue'),
        meta: { title: 'Picture', fullWindow: true },
      },
      { path: '/login', name: 'login', component: LoginView, meta: { title: 'Log in', only: 'visitors' } },
      { path: '/register', name: 'register', component: RegisterView, meta: { title: 'Register', only: 'visitors' } },
      { path: '/:rest(.*)*', name: 'nowhere', component: NotFoundView, meta: { title: 'Page not found' } },
    ],
  })

  const session = useSession()
  /** The page to show instead, for somebody who has just logged in or out. */
  function otherPage({ meta, fullPath, query }: RouteLocationNormalized) {
    if (!session.known) return null
    if (meta.only === 'members' && !session.user) return { name: 'login', query: { next: fullPath } }
    if (meta.only === 'visitors' && session.user) return nextPage(query.next)
    return null
  }
  router.beforeEach((to) => otherPage(to) ?? true)
  // A session can also end or begin while a page is open, for example in another tab.
  watch([() => session.known, () => session.user?.id], () => {
    const page = otherPage(router.currentRoute.value)
    if (page) void router.replace(page)
  })
  router.afterEach((to) => {
    document.title = `${to.meta.title} · Pixel Canvas`
  })
  return router
}
