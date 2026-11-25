// router/index.js — 路由設定
// 每一頁對應一個 URL 路徑，router-view 會根據 URL 顯示對應的 view
import { createRouter, createWebHistory } from 'vue-router'

const routes = [
  // ==== 家人端 6 頁 ====
  {
    path: '/',
    name: 'dashboard',
    component: () => import('../views/Dashboard.vue'),
    meta: { title: '沙箱 · 照顧者首頁', liff: 'family' },
  },
  {
    path: '/bp',
    name: 'bp',
    component: () => import('../views/BpTrend.vue'),
    meta: { title: '沙箱 · 血壓趨勢', liff: 'family' },
  },
  {
    path: '/heatmap',
    name: 'heatmap',
    component: () => import('../views/ChatHeatmap.vue'),
    meta: { title: '沙箱 · 對話熱度', liff: 'family' },
  },
  {
    path: '/events',
    name: 'events',
    component: () => import('../views/PendingEvents.vue'),
    meta: { title: '沙箱 · 追蹤事件', liff: 'family' },
  },
  {
    path: '/reminders',
    name: 'reminders',
    component: () => import('../views/Reminders.vue'),
    meta: { title: '沙箱 · 提醒排程', liff: 'family' },
  },
  {
    path: '/bindings',
    name: 'bindings',
    component: () => import('../views/Bindings.vue'),
    meta: { title: '沙箱 · 綁定管理', liff: 'family' },
  },

  // ==== 老人端（SOS 求救） ====
  {
    path: '/sos',
    name: 'sos',
    component: () => import('../views/SosElder.vue'),
    meta: { title: '沙箱 · 求救', liff: 'sos' },
  },

  // ==== 老人端（去醫院：常去 3 間 + 附近醫院）====
  // 2026-10-06 從 /go-hospital 改成 /hospitals,對接對面 commit 38e7cb5 的 3 slot CRUD
  {
    path: '/hospitals',
    name: 'hospitals',
    component: () => import('../views/Hospitals.vue'),
    meta: { title: '沙箱 · 常去地點', liff: 'hospital' },
  },
  // 相容既有 LIFF endpoint URL(2026-10-06 前設的 /go-hospital)→ 導向 /hospitals
  // 這樣 OA Manager Rich Menu / LINE Developers Console 完全不用動
  {
    path: '/go-hospital',
    redirect: '/hospitals',
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

// 換頁時自動改瀏覽器分頁標題
router.beforeEach((to, from, next) => {
  if (to.meta?.title) document.title = to.meta.title
  next()
})

export default router
