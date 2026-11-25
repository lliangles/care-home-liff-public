// main.js — Vue 應用程式的入口點
// Vite 從 index.html 載入這個檔案，然後這裡把 Vue 掛上 <div id="app">
import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './assets/main.css'

const app = createApp(App)
app.use(router)
app.mount('#app')
