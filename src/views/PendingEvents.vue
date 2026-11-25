<script setup>
// PendingEvents.vue — 追蹤事件清單 + 標記已處理（API 5+6）
// 2026-09-19: 移除 prompt 備註輸入，點擊直接標記（optimistic UI + rollback）
import { ref, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useLiff } from '../composables/useLiff'
import { useElder } from '../composables/useElder'
import { api } from '../composables/useApi'
import ElderSwitcher from '../components/ElderSwitcher.vue'

const router = useRouter()
const { profile } = useLiff('family')
const { elderId, ready: elderReady } = useElder(profile)

const events = ref([])
const loading = ref(true)
const resolvingId = ref(null) // 正在處理中的事件 id（disable 按鈕、灰化）

async function load() {
  if (!elderId.value) return
  loading.value = true
  try {
    const res = await api.getPendingEvents(elderId.value)
    events.value = res.events || []
  } finally {
    loading.value = false
  }
}

watch(elderReady, (r) => { if (r) load() })
// 切換長輩時重 load
watch(elderId, (id, prev) => { if (id && prev && id !== prev) load() })

async function resolve(event) {
  if (resolvingId.value) return // 防重複點擊
  resolvingId.value = event.id
  // 先 optimistic 移除，失敗時 rollback
  const idx = events.value.findIndex((e) => e.id === event.id)
  const backup = events.value[idx]
  events.value = events.value.filter((e) => e.id !== event.id)
  try {
    await api.resolveEvent(event.id, '') // note 傳空字串
  } catch (e) {
    // rollback
    events.value.splice(idx, 0, backup)
    alert('處理失敗：' + e.message)
  } finally {
    resolvingId.value = null
  }
}

onMounted(() => { if (elderReady.value) load() })

// event_type 中文對照（對面 10/2 commit 867ebf5 擴到 6 類：加 financial_risk + safety_risk；mood_low 改成 mood）
function typeLabel(t) {
  const map = {
    medication_refusal: '💊 拒吃藥',
    symptom: '🩺 身體不適',
    mood: '💭 情緒訊號',
    financial_risk: '⚠️ 可疑金錢',
    safety_risk: '🚨 生活安全',
    other: '📌 其他',
  }
  return map[t] || `📌 ${t}`
}
function statusLabel(s) {
  return { open: '待處理', ambiguous: '需確認', escalated: '已升級', resolved: '已處理' }[s] || s
}
// priority_level 中文（給 badge 用；對面 10/2 commit 4e203fa 新增此欄位，前端只讀字串選顏色）
function priorityLabel(p) {
  return { high: '立即關注', medium: '持續追蹤', low: '追蹤中' }[p] || '追蹤中'
}
</script>

<template>
  <div class="page">
    <h1>追蹤事件</h1>

    <!-- 切換長輩（綁 2 位以上才顯示）-->
    <ElderSwitcher />

    <div v-if="loading" class="loading">載入中…</div>

    <div v-else-if="events.length === 0" class="card empty">
      🎉 目前沒有待處理事件
    </div>

    <div v-else>
      <div
        v-for="e in events"
        :key="e.id"
        class="card event"
        :class="[
          'pri-' + (e.priority_level || 'low'),
          { resolving: resolvingId === e.id }
        ]"
      >
        <div class="event-header">
          <span class="type">{{ typeLabel(e.event_type) }}</span>
          <span class="pri-badge" :class="'pri-' + (e.priority_level || 'low')">
            {{ priorityLabel(e.priority_level) }}
          </span>
        </div>
        <p class="desc">{{ e.description }}</p>
        <div class="meta-row">
          <span class="date">{{ e.created_at?.slice(0, 16).replace('T', ' ') }}</span>
          <span class="status" :class="e.status">{{ statusLabel(e.status) }}</span>
        </div>
        <button
          class="resolve-btn"
          :disabled="resolvingId === e.id"
          @click="resolve(e)"
        >
          {{ resolvingId === e.id ? '處理中…' : '✓ 標記已處理' }}
        </button>
      </div>
    </div>

    <!-- 底部按鈕列：回首頁（拇指區、UX 準則）-->
    <div class="cta-row">
      <button class="cta back-btn" @click="router.push('/')">← 回首頁</button>
      <button class="cta primary" @click="router.push('/')">🏠 看首頁摘要</button>
    </div>
  </div>
</template>

<style scoped>
h1 { margin: 8px 0 16px; }
.cta-row {
  display: grid; grid-template-columns: auto 1fr; gap: 8px; margin-top: 16px;
}
.cta {
  padding: 12px; font-size: 14px; font-weight: 500;
  border-radius: 10px; border: none; white-space: nowrap;
}
.cta.primary {
  background: var(--brand); color: white;
  box-shadow: 0 2px 6px rgba(47, 143, 111, 0.25);
}
.cta.back-btn {
  background: white; color: var(--ink-soft);
  border: 1px solid var(--line); padding: 12px 14px;
}
.event-header { display: flex; justify-content: space-between; margin-bottom: 4px; align-items: center; }
.type { color: var(--ink); font-size: 14px; font-weight: 500; }

/* priority_level 左邊框色（後端已排序，前端只負責顯示）*/
.event.pri-high   { border-left: 4px solid var(--danger); }
.event.pri-medium { border-left: 4px solid var(--warn); }
.event.pri-low    { border-left: 4px solid var(--brand-soft); }

/* 優先級徽章 */
.pri-badge {
  padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 500;
  background: white; color: var(--ink-soft); border: 1px solid var(--line);
}
.pri-badge.pri-high   { color: var(--danger); border-color: var(--danger); }
.pri-badge.pri-medium { color: var(--warn);   border-color: var(--warn); }
.pri-badge.pri-low    { color: var(--brand);  border-color: var(--brand-soft); }

.meta-row {
  display: flex; justify-content: space-between; align-items: center;
  margin: 0 0 8px;
}
.status { padding: 2px 8px; border-radius: 4px; font-size: 12px; }
.status.open { background: #fff7ed; color: var(--warn); }
.status.ambiguous { background: var(--danger-soft); color: var(--danger); }
.status.escalated { background: var(--danger-soft); color: var(--danger); font-weight: 600; }
.desc { margin: 6px 0; font-size: 15px; }
.date { color: var(--ink-soft); font-size: 12px; }
.event .resolve-btn {
  background: var(--brand); color: white; width: 100%;
  padding: 10px; border-radius: 8px; border: none;
  font-size: 14px; font-weight: 500;
  transition: opacity 0.2s;
}
.event .resolve-btn:disabled {
  opacity: 0.5; cursor: not-allowed;
}
.event.resolving {
  opacity: 0.6; transition: opacity 0.3s;
}
.empty { text-align: center; color: var(--ink-soft); padding: 40px 20px; }
</style>
