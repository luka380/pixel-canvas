import { createRouter, createWebHistory } from 'vue-router'
import Drawing from '../views/Draw.vue'
import Login from '../views/Login.vue'
import Gallery from "@/views/Gallery.vue"
import Register from "@/views/Register.vue"
import Homepage from "@/views/Home.vue"
import Logout from "@/views/Logout.vue"
import MyGallery from "@/views/MyGallery.vue"
import EditCanvas from '@/views/EditCanvas.vue'
import { useAuthStore } from '@/stores/auth'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/Home',
      name: 'home1',
      component: Homepage,
    },
    {
      path: '/',
      name: 'home',
      component: Homepage,
    },
    {
      path: '/Gallery',
      name: 'gallery',
      component: Gallery,
    },
    {
      path: '/MyGallery',
      name: 'myGallery',
      component: MyGallery,
    },
    {
      path: '/Drawing',
      name: 'draw',
      component: Drawing,
    },
    {
      path: '/Login',
      name: 'login',
      component: Login,
    },
    {
      path: '/Register',
      name: 'register',
      component: Register,
    },
    {
      path: '/Logout',
      name: 'logout',
      component: Logout,
    },
    {
      path: '/EditCanvas',
      name: 'editCanvas',
      component: EditCanvas,
    }
  ],
})

router.beforeEach((to, from, next) => {
  const authStore = useAuthStore();
  if(to.name === 'editCanvas' && !(from.name === 'gallery' || from.name === 'myGallery')) {
    next({name: "home"});
  }
  if ((to.name === "login" || to.name === "register") && authStore.isAuthenticated()) {
    alert("You are already logged in! Good try!");
    next({name: "home"});
  } if ((to.name === "logout" || to.name === "myGallery") && !authStore.isAuthenticated()) {
    alert("You are already logged out! Good try!");
    next({name: "home"});
  } else {
    next();
  }
});

export default router
