<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { useRouter } from 'vue-router'

const authStore = useAuthStore()
const router = useRouter()

function expandNavbar() {
  const navbar = document.querySelector('.navbar');
  if (navbar) navbar.classList.add('expanded');
}

function shrinkNavbar() {
  const navbar = document.querySelector('.navbar');
  if (navbar) navbar.classList.remove('expanded');
}

function hoverLink(event) {
  event.target.classList.add('hovered');
}

function leaveLink(event) {
  event.target.classList.remove('hovered');
}

function galleryRefresh(){
}
</script>

<template>
  <nav
    class="navbar"
    @mouseenter="expandNavbar"
    @mouseleave="shrinkNavbar"
  >
    <RouterLink
      to="/"
      class="nav-link"
      @mouseenter="hoverLink"
      @mouseleave="leaveLink"
    >
      Home
    </RouterLink>
    <RouterLink
      to="/Drawing"
      class="nav-link"
      @mouseenter="hoverLink"
      @mouseleave="leaveLink"
    >
      Drawing
    </RouterLink>
    <RouterLink
      to="/Gallery"
      class="nav-link"
      @mouseenter="hoverLink"
      @mouseleave="leaveLink"
      @click="galleryRefresh"
    >
      Gallery
    </RouterLink>
    <RouterLink
      to="/MyGallery"
      class="nav-link"
      @mouseenter="hoverLink"
      @mouseleave="leaveLink"
      v-if="authStore.isAuthenticated()"
    >
      My Gallery
    </RouterLink>
    <RouterLink
      to="/Login"
      class="nav-link"
      @mouseenter="hoverLink"
      @mouseleave="leaveLink"
      v-if="!authStore.isAuthenticated()"
    >
      Login
    </RouterLink>
    <RouterLink
      to="/Register"
      class="nav-link"
      @mouseenter="hoverLink"
      @mouseleave="leaveLink"
      v-if="!authStore.isAuthenticated()"
    >
      Register
    </RouterLink>
    <RouterLink
      to="/Logout"
      class="nav-link"
      @mouseenter="hoverLink"
      @mouseleave="leaveLink"
      v-if="authStore.isAuthenticated()"
    >
      Logout
    </RouterLink>
  </nav>
</template>

<style scoped>
.navbar {
  background-image: url("https://media2.giphy.com/media/rcFs59ww1R7yeFszmo/giphy.webp?cid=ecf05e47urpiggox5f3mszafrgkboe81bbekbslt4fa0i97v&ep=v1_gifs_search&rid=giphy.webp&ct=g");
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 30px;
  padding: 10px 20px;
  transition: transform 0.3s ease, padding 0.3s ease;
  background-color: rgba(255, 255, 255, 0.8);
  border-radius: 12px;
  font-family: Arial, sans-serif;
  font-size: 18px;
}

.navbar:hover {
  transform: scale(1.05);
  padding: 15px 25px;
}

.nav-link {
  padding: 10px 20px;
  border-radius: 10px;
  background-color: rgba(0, 0, 0, 0.2);
  color: #000000;
  text-decoration: none;
  transition: background-color 0.3s, color 0.3s, transform 0.3s;
}

.nav-link.hovered {
  background-color: #000;
  color: #fff;
  transform: scale(1.1);
}

.navbar.expanded {
  padding: 20px 30px;
}
</style>
