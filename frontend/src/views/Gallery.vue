<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { handleGallery } from '@/API_Commands';
import type { PictureDto, PictureResponse } from '@/types';
import GalleryItem from '@/components/GalleryItem.vue';
import { useCanvasEdit } from '@/stores/canvasEdit'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const props = defineProps({
  userid: {
    type: String,
    required: false
  }
})

const router = useRouter()
const authStore = useAuthStore();

const matrices = ref<PictureDto[]>();
const currentPage = ref(1);
const totalPages = ref(0);
const itemsPerPage = 12;

async function fetchGalleryData(user_id?: string) {
  try {
    let res: PictureResponse
    if(!!user_id)
      res = await handleGallery(itemsPerPage, currentPage.value, user_id);
    else
      res = await handleGallery(itemsPerPage, currentPage.value);

    const data: PictureResponse = res;
    matrices.value = data.picture;
    totalPages.value = Math.ceil(data.total / itemsPerPage) !== 0 ? Math.ceil(data.total / itemsPerPage): 1;
  } catch (error) {
    console.error('Failed to fetch gallery data', error);
  }
}

function nextPage() {
  if (currentPage.value < totalPages.value) {
    currentPage.value++;
    fetchGalleryData();
  }
}

function prevPage() {
  if (currentPage.value > 1) {
    currentPage.value--;
    fetchGalleryData();
  }
}

function isEmpty() : boolean {
  const length = matrices.value ? matrices.value.length : 0;
  return length > 0;
}

function nameClicked(index: number) {
  if (matrices.value && matrices.value.length > 0)
    fetchGalleryData(matrices.value[index].author.user_id)
}

function itemClicked(index: number) {
  const canvasStore = useCanvasEdit()

  if (matrices.value && matrices.value[index]) {
    canvasStore.pictureData = matrices.value[index];
  }

  router.push('/EditCanvas');
}

onMounted(()=>{
  if(!!props.userid)
    fetchGalleryData(props.userid)
  else
    fetchGalleryData()
});
</script>

<template>
  <div class="gallery">
    <p v-if="!isEmpty()">There aren't any pixels here!</p>
    <button class="arrow left-arrow" @click="prevPage" :disabled="currentPage === 1">◀</button>
    <div class="grid-container">
      <GalleryItem
        v-for="(matrix, index) in matrices"
        :key="index"
        :matrix="matrix.picture_data"
        :username="matrix.author.username"
        :pictureName="matrix.name"
        @itemClick = 'itemClicked(index)'
        @usernameClick = 'nameClicked(index)'
      />
    </div>
    <button class="arrow right-arrow" @click="nextPage" :disabled="currentPage === totalPages">▶</button>
  </div>
</template>

<style scoped>
.gallery {
  margin-top: 20px;
  margin-left: 100px;
  margin-right: 100px;
  display: flex;
  align-items: center;
  gap: 20px;
}

.grid-container {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 20px;
  flex-grow: 1;
}

.arrow {
  background-color: #007bff;
  color: white;
  border: none;
  border-radius: 15%;
  width: 50px;
  height: 270px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: 1.5rem;
  transition: background-color 0.3s;
}

.arrow:disabled {
  background-color: #ccc;
  cursor: not-allowed;
}

.arrow:hover:not(:disabled) {
  background-color: #0056b3;
}

p {
  font-size: 1.5rem;
  text-align: center;
}
</style>
