import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { createAppRouter } from './router'
import { useSession } from './stores/session'
import './styles.css'

const app = createApp(App)
app.use(createPinia())
// The router asks who is logged in, so this has to be known first.
await useSession().load()
app.use(createAppRouter())
app.mount('#app')
