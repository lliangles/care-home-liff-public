<script setup>
// ChatHeatmap.vue — 對話熱度月曆（API 3 + 4）
// UX：月曆式格子、每天顏色深淺代表對話次數、點格子看當天摘要+對話片段
// 遵循工作坊 UX：成功訊息後要有下一步 → 底部 CTA 引導到其他頁面
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useLiff } from '../composables/useLiff'
import { useElder } from '../composables/useElder'
import { api } from '../composables/useApi'
import { useChatHeatmap, moodEmoji } from '../composables/useChatHeatmap'
import ElderSwitcher from '../components/ElderSwitcher.vue'

const router = useRouter()
const { profile } = useLiff('family')
const { elderId, ready: elderReady } = useElder(profile)

// 目前顯示的月份
const cursor = ref(new Date())
const monthStr = computed(() => {
  const d = cursor.value
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
})

// 熱度資料 + 選中的日期詳情
// 2026-10-06:走 useChatHeatmap 的共用 cache(跟 Dashboard 共用,同 elder+月只打一次 API)
const heatmap = ref(null)
const loading = ref(true)
const errorMsg = ref('')

const { fetchFor } = useChatHeatmap()

const selectedDate = ref(null)
const dayDetail = ref(null)
const dayLoading = ref(false)

async function loadHeatmap() {
  if (!elderId.value) return
  loading.value = true
  errorMsg.value = ''
  try {
    heatmap.value = await fetchFor(elderId.value, monthStr.value)
  } catch (e) {
    errorMsg.value = e.message
  } finally {
    loading.value = false
  }
}

async function loadDayDetail(dateStr) {
  if (!elderId.value) return
  selectedDate.value = dateStr
  dayLoading.value = true
  dayDetail.value = null
  try {
    dayDetail.value = await api.getDayDetail(elderId.value, dateStr)
  } catch (e) {
    dayDetail.value = { error: e.message }
  } finally {
    dayLoading.value = false
  }
}

// 建構月曆的 42 個格子（7 週 x 6 列，包含前月/下月填充）
const calendarCells = computed(() => {
  const d = cursor.value
  const year = d.getFullYear()
  const month = d.getMonth() // 0-indexed
  const firstDay = new Date(year, month, 1)
  const startWeekday = firstDay.getDay() // 0 = Sunday
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const daysMap = {}
  for (const d of heatmap.value?.days || []) {
    daysMap[d.date] = d
  }

  const cells = []
  // 前月填充
  for (let i = 0; i < startWeekday; i++) {
    cells.push({ empty: true })
  }
  // 當月
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const data = daysMap[dateStr]
    cells.push({
      day,
      dateStr,
      count: data?.conversation_count || 0,
      mood: data?.mood_score,
      silent: data?.silent ?? !data,
    })
  }
  return cells
})

// 依對話次數決定格子顏色深淺（0/1-2/3-5/6-10/10+）
function intensityClass(count) {
  if (!count) return 'i0'
  if (count <= 2) return 'i1'
  if (count <= 5) return 'i2'
  if (count <= 10) return 'i3'
  return 'i4'
}

// moodEmoji 從 useChatHeatmap.js 匯入(2026-10-06 統一出口,Dashboard 也用同一個)

function prevMonth() {
  const d = cursor.value
  cursor.value = new Date(d.getFullYear(), d.getMonth() - 1, 1)
  selectedDate.value = null
  dayDetail.value = null
}
function nextMonth() {
  const d = cursor.value
  cursor.value = new Date(d.getFullYear(), d.getMonth() + 1, 1)
  selectedDate.value = null
  dayDetail.value = null
}

watch(cursor, () => loadHeatmap(), { immediate: false })
watch(elderReady, (r) => { if (r) loadHeatmap() })
// 切換長輩時重 load；順便清掉當前選中日的詳情（可能是另一位的）
watch(elderId, (id, prev) => {
  if (id && prev && id !== prev) {
    selectedDate.value = null
    dayDetail.value = null
    loadHeatmap()
  }
})
onMounted(() => { if (elderReady.value) loadHeatmap() })

function formatDay(dateStr) {
  const d = new Date(dateStr)
  return `${d.getMonth() + 1}/${d.getDate()}（${['日', '一', '二', '三', '四', '五', '六'][d.getDay()]}）`
}
function formatTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '' // 對面回的 timestamp 可能格式不對，不 render 「Invalid Date」
  return d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })
}

// 對面回傳的 summary 是一長串沒斷行，用「章節關鍵字」拆段落。
// 不用 emoji 拆是因為對面 Bot 每次回傳的 emoji 都不一樣（有時🫧有時☁️有時💧），
// 但章節標題「心情：」「身體：」「主要話題：」「注意事項：」是固定的。
function formatSummary(text) {
  if (!text) return []
  const keywords = ['心情', '身體', '主要話題', '注意事項', '對話重點', '生活狀況', '健康提醒']
  const re = new RegExp(`(?:${keywords.join('|')})：`, 'g')
  // 找出每個章節標題的起始位置
  const positions = []
  let m
  while ((m = re.exec(text)) !== null) {
    // 往前抓 0-3 個字元當作章節前綴 emoji（例：「☁️ 」= 3 chars）
    positions.push(Math.max(0, m.index - 3))
  }
  if (positions.length === 0) return [text.trim()]
  const segments = []
  // 第一個章節前的內容（如果有）
  if (positions[0] > 0) {
    const pre = text.slice(0, positions[0]).trim()
    if (pre) segments.push(pre)
  }
  // 每個章節從自己 start 到下個章節 start
  for (let i = 0; i < positions.length; i++) {
    const end = i + 1 < positions.length ? positions[i + 1] : text.length
    segments.push(text.slice(positions[i], end).trim())
  }
  return segments
}
</script>

<template>
  <div class="page">
    <h1>對話熱度</h1>

    <!-- 切換長輩（綁 2 位以上才顯示）-->
    <ElderSwitcher />

    <!-- 月份切換 -->
    <div class="month-nav card">
      <button @click="prevMonth" class="nav-btn">←</button>
      <span class="month-label">{{ cursor.getFullYear() }} 年 {{ cursor.getMonth() + 1 }} 月</span>
      <button @click="nextMonth" class="nav-btn">→</button>
    </div>

    <div v-if="loading" class="loading">載入中…</div>
    <div v-else-if="errorMsg" class="error">讀不到資料：{{ errorMsg }}</div>

    <template v-else>
      <!-- 使用提示（小字，說明月曆互動邏輯）-->
      <p class="hint-tip">👇 點日期格子看當天摘要與對話片段</p>

      <!-- 月曆 -->
      <div class="card calendar-card">
        <div class="weekdays">
          <span v-for="w in ['日','一','二','三','四','五','六']" :key="w">{{ w }}</span>
        </div>
        <div class="grid">
          <div
            v-for="(cell, idx) in calendarCells"
            :key="idx"
            :class="[
              'cell',
              cell.empty ? 'empty' : intensityClass(cell.count),
              { selected: cell.dateStr === selectedDate, silent: cell.silent }
            ]"
            @click="!cell.empty && loadDayDetail(cell.dateStr)"
          >
            <template v-if="!cell.empty">
              <span class="day-num">{{ cell.day }}</span>
              <span class="mood">{{ moodEmoji(cell.mood) }}</span>
            </template>
          </div>
        </div>
        <!-- 圖例 -->
        <div class="legend">
          <span class="legend-label">少</span>
          <span class="legend-box i0"></span>
          <span class="legend-box i1"></span>
          <span class="legend-box i2"></span>
          <span class="legend-box i3"></span>
          <span class="legend-box i4"></span>
          <span class="legend-label">多</span>
        </div>
      </div>

      <!-- 當天詳情 -->
      <div v-if="selectedDate" class="card detail-card">
        <div class="detail-header">
          <span class="detail-title">{{ formatDay(selectedDate) }}</span>
          <button class="close" @click="selectedDate = null; dayDetail = null">✕</button>
        </div>

        <div v-if="dayLoading" class="loading" style="padding: 20px">載入中…</div>

        <template v-else-if="dayDetail && !dayDetail.error">
          <div v-if="dayDetail.summary_text" class="summary">
            <div class="summary-label">📝 當日摘要</div>
            <p v-for="(seg, i) in formatSummary(dayDetail.summary_text)" :key="i">{{ seg }}</p>
          </div>

          <div v-if="dayDetail.conversations_preview?.length" class="chat-list">
            <div class="chat-label">💬 對話片段（{{ dayDetail.conversations_preview.length }} 則）</div>
            <div
              v-for="(msg, i) in dayDetail.conversations_preview.slice(0, 8)"
              :key="i"
              :class="['bubble', msg.role]"
            >
              <div class="bubble-content">{{ msg.content }}</div>
              <div class="bubble-meta">
                <span v-if="msg.source && msg.source !== 'text'" class="source">
                  {{ msg.source === 'voice' ? '🎤' : msg.source === 'image' ? '📷' : msg.source === 'sticker' ? '🎨' : '' }}
                </span>
                {{ formatTime(msg.timestamp) }}
              </div>
            </div>
            <div v-if="dayDetail.conversations_preview.length > 8" class="more-hint">
              還有 {{ dayDetail.conversations_preview.length - 8 }} 則…（demo 先顯示前 8 則）
            </div>
          </div>

          <div v-if="!dayDetail.summary_text && !dayDetail.conversations_preview?.length" class="empty">
            這天沒有對話紀錄
          </div>
        </template>

        <div v-else-if="dayDetail?.error" class="error">
          讀取失敗：{{ dayDetail.error }}
        </div>
      </div>

      <!-- 底部按鈕列：回首頁 + 兩個 CTA（拇指區、UX 準則）-->
      <div class="cta-row">
        <button class="cta back-btn" @click="router.push('/')">← 回首頁</button>
        <button class="cta secondary" @click="router.push('/events')">🔔 追蹤事件</button>
        <button class="cta primary" @click="router.push('/reminders')">⏰ 設提醒</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.page { padding: 16px; padding-bottom: 40px; }
h1 { margin: 4px 0 16px; font-size: 22px; }

/* 月份導覽 */
.month-nav {
  display: flex; justify-content: space-between; align-items: center;
  padding: 10px 16px;
}
.month-label { font-weight: 600; font-size: 15px; }
.nav-btn {
  background: transparent; color: var(--brand); font-size: 18px;
  padding: 4px 12px; border-radius: 6px;
}
.nav-btn:hover { background: var(--brand-soft); }

/* 月曆 */
.calendar-card { padding: 12px 8px 8px; }
.weekdays {
  display: grid; grid-template-columns: repeat(7, 1fr);
  text-align: center; font-size: 11px; color: var(--ink-soft);
  padding: 0 4px 6px;
}
.grid {
  display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px;
}
.cell {
  aspect-ratio: 1; border-radius: 6px;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  font-size: 11px; cursor: pointer;
  position: relative; overflow: hidden;
  transition: transform 0.1s;
}
.cell:not(.empty):active { transform: scale(0.92); }
.cell.empty { cursor: default; background: transparent; }
.cell.i0 { background: #f0f2f5; color: #999; }
.cell.i1 { background: #d0edd4; color: #2f7854; }
.cell.i2 { background: #a3d9ac; color: #1f5c3f; }
.cell.i3 { background: #6cbf7b; color: white; }
.cell.i4 { background: #2f8f6f; color: white; }
.cell.selected {
  outline: 2px solid var(--warn); outline-offset: -2px;
}
.day-num { font-weight: 500; }
.mood { font-size: 12px; line-height: 1; margin-top: 1px; }

/* 圖例 */
.legend {
  display: flex; align-items: center; justify-content: flex-end; gap: 3px;
  padding: 8px 4px 0; font-size: 10px; color: var(--ink-soft);
}
.legend-box {
  display: inline-block; width: 12px; height: 12px; border-radius: 3px;
}
.legend-label { margin: 0 4px; }

/* 詳情卡 */
.detail-card { padding: 14px; }
.detail-header {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 10px; border-bottom: 1px solid var(--line); padding-bottom: 8px;
}
.detail-title { font-weight: 600; font-size: 15px; }
.close {
  background: transparent; color: var(--ink-soft); font-size: 16px; padding: 2px 8px;
}

.summary {
  background: var(--brand-soft); padding: 10px 12px;
  border-radius: 8px; margin-bottom: 12px;
}
.summary-label { font-size: 12px; color: var(--brand); font-weight: 600; margin-bottom: 4px; }
.summary p {
  margin: 0 0 6px; font-size: 13px; line-height: 1.6;
  white-space: pre-line; word-break: break-word;
}
.summary p:last-child { margin-bottom: 0; }
.hint-tip {
  font-size: 12px; color: var(--ink-soft); text-align: center;
  margin: 0 0 8px; padding: 0;
}

.chat-list { display: flex; flex-direction: column; gap: 6px; }
.chat-label { font-size: 12px; color: var(--ink-soft); margin-bottom: 4px; }
.bubble {
  max-width: 80%; padding: 8px 10px; border-radius: 12px; font-size: 13px;
}
.bubble.user {
  background: var(--brand); color: white;
  align-self: flex-end; border-bottom-right-radius: 4px;
}
.bubble.assistant {
  background: #f0f2f5; color: var(--ink);
  align-self: flex-start; border-bottom-left-radius: 4px;
}
.bubble-content { line-height: 1.4; word-break: break-word; }
.bubble-meta {
  font-size: 10px; opacity: 0.7; margin-top: 4px; text-align: right;
}
.source { margin-right: 4px; }
.more-hint {
  text-align: center; color: var(--ink-soft); font-size: 12px;
  padding: 8px; font-style: italic;
}
.empty { text-align: center; color: var(--ink-soft); padding: 20px; font-size: 13px; }

/* CTA 按鈕列（工作坊 UX 準則：拇指區、下一步 CTA）*/
.cta-row {
  display: grid; grid-template-columns: auto 1fr 1fr; gap: 8px; margin-top: 12px;
}
.cta {
  padding: 12px 10px; font-size: 13px; font-weight: 500;
  border-radius: 10px; border: none; white-space: nowrap;
}
.cta.primary {
  background: var(--brand); color: white;
  box-shadow: 0 2px 6px rgba(47, 143, 111, 0.25);
}
.cta.secondary {
  background: white; color: var(--brand); border: 1px solid var(--brand-soft);
}
.cta.back-btn {
  background: white; color: var(--ink-soft);
  border: 1px solid var(--line); padding: 12px 12px;
}

.error {
  background: var(--danger-soft); color: var(--danger);
  padding: 12px; border-radius: 8px; font-size: 13px;
}
.loading { text-align: center; padding: 40px; color: var(--ink-soft); }
</style>
