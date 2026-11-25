<script setup>
// Reminders.vue — 提醒排程月曆頁（API 7+8）
// UX 準則（工作坊）：
//  - 月曆為中心：家人看得到「哪天有安排」
//  - 點某天 → 顯示當天提醒 + 快速新增
//  - 表單簡化：只填必要欄位，type 用 emoji 視覺化
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useLiff } from '../composables/useLiff'
import { useElder } from '../composables/useElder'
import { api } from '../composables/useApi'
import ElderSwitcher from '../components/ElderSwitcher.vue'

const router = useRouter()
const { profile } = useLiff('family')
const { elderId, ready: elderReady } = useElder(profile)

// 月份控制
const today = new Date()
const currentYear = ref(today.getFullYear())
const currentMonth = ref(today.getMonth() + 1) // 1-12

const monthStr = computed(() =>
  `${currentYear.value}-${String(currentMonth.value).padStart(2, '0')}`
)

// 資料狀態
const reminders = ref([])
const loading = ref(true)
const errorMsg = ref('')
const selectedDate = ref(null) // 'YYYY-MM-DD'

// 新增表單
const showAddForm = ref(false)
const form = ref({
  title: '',
  description: '',
  time: '08:00',
  type: 'medication',
  recurrence: 'once',
})
const submitting = ref(false)

async function load() {
  if (!elderId.value) return
  loading.value = true
  errorMsg.value = ''
  try {
    const res = await api.getReminders(elderId.value, monthStr.value)
    reminders.value = res.reminders || []
  } catch (e) {
    console.error(e)
    errorMsg.value = e.message
  } finally {
    loading.value = false
  }
}

watch(elderReady, (r) => { if (r) load() })
// 切換長輩時重 load；順便清掉當前選中的日期（可能是另一位的提醒清單）
watch(elderId, (id, prev) => {
  if (id && prev && id !== prev) {
    selectedDate.value = null
    showAddForm.value = false
    load()
  }
})
onMounted(() => { if (elderReady.value) load() })

// 月曆格子：包含上月尾巴 + 本月 + 下月開頭湊滿 7 欄
const calendarCells = computed(() => {
  const y = currentYear.value
  const m = currentMonth.value
  const first = new Date(y, m - 1, 1)
  const firstDayOfWeek = first.getDay() // 0=Sun
  const daysInMonth = new Date(y, m, 0).getDate()

  const cells = []
  // 上月尾巴
  for (let i = 0; i < firstDayOfWeek; i++) {
    cells.push({ date: null, day: '', inMonth: false })
  }
  // 本月
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    cells.push({
      date: dateStr,
      day: d,
      inMonth: true,
      isToday: isSameDay(dateStr, today),
      reminders: remindersForDay(dateStr),
    })
  }
  return cells
})

function isSameDay(dateStr, dateObj) {
  const d = new Date(dateStr)
  return d.getFullYear() === dateObj.getFullYear()
    && d.getMonth() === dateObj.getMonth()
    && d.getDate() === dateObj.getDate()
}

function remindersForDay(dateStr) {
  return reminders.value.filter((r) => {
    if (!r.scheduled_at) return false
    // scheduled_at 是 UTC ISO string，要轉本地日期再比對
    // 直接 slice(0, 10) 會抓 UTC 日期，遇到台北時區凌晨的 reminder 會落在錯的格
    const d = new Date(r.scheduled_at)
    const localDateStr = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
    return localDateStr === dateStr
  })
}

const selectedReminders = computed(() =>
  selectedDate.value ? remindersForDay(selectedDate.value) : []
)

// 月份切換
function prevMonth() {
  if (currentMonth.value === 1) {
    currentMonth.value = 12
    currentYear.value--
  } else {
    currentMonth.value--
  }
  selectedDate.value = null
  showAddForm.value = false
  load()
}

function nextMonth() {
  if (currentMonth.value === 12) {
    currentMonth.value = 1
    currentYear.value++
  } else {
    currentMonth.value++
  }
  selectedDate.value = null
  showAddForm.value = false
  load()
}

function selectDay(cell) {
  if (!cell.inMonth) return
  selectedDate.value = cell.date
  showAddForm.value = false
}

function openAddForm() {
  if (!selectedDate.value) {
    // 沒選日期就預設今天
    const t = new Date()
    selectedDate.value = `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`
  }
  form.value = {
    title: '',
    description: '',
    time: '08:00',
    type: 'medication',
    recurrence: 'once',
  }
  showAddForm.value = true
}

async function deleteReminder(r) {
  if (!confirm(`確定要刪除「${r.title}」嗎？`)) return
  try {
    await api.deleteReminder(r.id)
    // 從本地列表拿掉，不用重打 API
    reminders.value = reminders.value.filter(x => x.id !== r.id)
  } catch (e) {
    alert('刪除失敗：' + e.message)
  }
}

async function submitReminder() {
  if (!form.value.title.trim()) {
    alert('請填提醒事項')
    return
  }
  submitting.value = true
  try {
    // 帶 +08:00 給 backend 知道這是台北時間，不然它會當 UTC 存
    const scheduledAt = `${selectedDate.value}T${form.value.time}:00+08:00`
    await api.createReminder({
      elder_id: elderId.value,
      family_user_id: profile.value?.userId || 'unknown',
      title: form.value.title.trim(),
      description: form.value.description.trim() || undefined,
      scheduled_at: scheduledAt,
      type: form.value.type,
      recurrence: form.value.recurrence,
    })
    showAddForm.value = false
    await load()
  } catch (e) {
    alert('新增失敗：' + e.message)
  } finally {
    submitting.value = false
  }
}

// 顯示用 helpers
function typeEmoji(type) {
  return { medication: '💊', appointment: '🏥', other: '🔔' }[type] || '🔔'
}
function typeLabel(type) {
  return { medication: '吃藥', appointment: '看診', other: '一般' }[type] || '提醒'
}
function recurrenceLabel(rec) {
  return { once: '單次', daily: '每天', weekly: '每週', monthly: '每月', custom: '自訂' }[rec] || rec
}
function formatTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
}
function formatSelectedDate() {
  if (!selectedDate.value) return ''
  const d = new Date(selectedDate.value)
  const weekdays = ['日','一','二','三','四','五','六']
  return `${d.getMonth()+1}/${d.getDate()}（週${weekdays[d.getDay()]}）`
}
</script>

<template>
  <div class="page">
    <h1>提醒排程</h1>

    <!-- 切換長輩（綁 2 位以上才顯示）-->
    <ElderSwitcher />

    <!-- 月份導覽 -->
    <div class="month-nav card">
      <button class="nav-btn" @click="prevMonth">‹</button>
      <div class="month-title">{{ currentYear }} 年 {{ currentMonth }} 月</div>
      <button class="nav-btn" @click="nextMonth">›</button>
    </div>

    <div v-if="loading" class="loading">載入中…</div>
    <div v-else-if="errorMsg" class="error">
      讀不到資料：{{ errorMsg }}
      <button @click="load" style="margin-top:8px">重試</button>
    </div>

    <template v-else>
      <!-- 月曆 -->
      <div class="card calendar-card">
        <div class="weekdays">
          <span v-for="w in ['日','一','二','三','四','五','六']" :key="w">{{ w }}</span>
        </div>
        <div class="calendar-grid">
          <div
            v-for="(cell, i) in calendarCells"
            :key="i"
            class="cell"
            :class="{
              empty: !cell.inMonth,
              today: cell.isToday,
              selected: cell.date && selectedDate === cell.date,
              'has-items': cell.reminders?.length,
            }"
            @click="selectDay(cell)"
          >
            <span class="day-num">{{ cell.day }}</span>
            <div v-if="cell.reminders?.length" class="dots">
              <span
                v-for="(r, idx) in cell.reminders.slice(0, 3)"
                :key="idx"
                class="dot"
                :class="r.type"
              >{{ typeEmoji(r.type) }}</span>
              <span v-if="cell.reminders.length > 3" class="more">+{{ cell.reminders.length - 3 }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 某天詳情 -->
      <div v-if="selectedDate" class="card day-detail">
        <div class="day-header">
          <span class="day-label">{{ formatSelectedDate() }}</span>
          <button class="add-inline" @click="openAddForm">＋ 新增</button>
        </div>
        <div v-if="!selectedReminders.length" class="empty">
          這天沒有提醒
        </div>
        <div v-else class="reminder-list">
          <div v-for="r in selectedReminders" :key="r.id" class="reminder-item">
            <span class="rem-emoji">{{ typeEmoji(r.type) }}</span>
            <div class="rem-body">
              <div class="rem-title">{{ r.title }}</div>
              <div class="rem-meta">
                {{ formatTime(r.scheduled_at) }} · {{ typeLabel(r.type) }} · {{ recurrenceLabel(r.recurrence) }}
              </div>
              <div v-if="r.description" class="rem-desc">{{ r.description }}</div>
            </div>
            <button class="del-btn" @click="deleteReminder(r)" aria-label="刪除">🗑️</button>
          </div>
        </div>
      </div>

      <!-- 沒選日期時的 CTA -->
      <div v-else class="hint-row">
        點月曆上任一天檢視 · 或
        <button class="link-btn" @click="openAddForm">直接新增提醒</button>
      </div>

      <!-- 底部按鈕列：回首頁 + 新增提醒（拇指區、UX 準則）-->
      <div class="cta-row">
        <button class="cta back-btn" @click="router.push('/')">← 回首頁</button>
        <button class="cta primary" @click="openAddForm">＋ 新增提醒</button>
      </div>

      <!-- 新增表單 Modal -->
      <div v-if="showAddForm" class="modal-mask" @click.self="showAddForm = false">
        <div class="modal">
          <div class="modal-header">
            <h2>新增提醒</h2>
            <button class="close" @click="showAddForm = false">✕</button>
          </div>

          <div class="field">
            <label>日期</label>
            <div class="date-display">{{ formatSelectedDate() }}</div>
          </div>

          <div class="field">
            <label>提醒事項 *</label>
            <input v-model="form.title" placeholder="例：量血壓、吃降血壓藥" maxlength="50" />
          </div>

          <div class="field">
            <label>時間</label>
            <input type="time" v-model="form.time" />
          </div>

          <div class="field">
            <label>類型</label>
            <div class="type-tabs">
              <button
                v-for="t in ['medication', 'appointment', 'other']"
                :key="t"
                :class="{ active: form.type === t }"
                @click="form.type = t"
                type="button"
              >
                {{ typeEmoji(t) }} {{ typeLabel(t) }}
              </button>
            </div>
          </div>

          <div class="field">
            <label>重複</label>
            <select v-model="form.recurrence">
              <option value="once">單次</option>
              <option value="daily">每天</option>
              <option value="weekly">每週</option>
              <option value="monthly">每月</option>
            </select>
          </div>

          <div class="field">
            <label>備註（選填）</label>
            <textarea v-model="form.description" rows="2" maxlength="120" placeholder="例：飯後 30 分鐘吃"></textarea>
          </div>

          <div class="modal-actions">
            <button class="btn-cancel" @click="showAddForm = false" :disabled="submitting">取消</button>
            <button class="btn-submit" @click="submitReminder" :disabled="submitting">
              {{ submitting ? '送出中…' : '儲存' }}
            </button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.page { padding: 16px; padding-bottom: 40px; position: relative; }
h1 { margin: 4px 0 12px; font-size: 22px; }

/* 月份導覽 */
.month-nav {
  display: flex; align-items: center; justify-content: space-between;
  padding: 8px 12px; margin-bottom: 10px;
}
.nav-btn {
  background: transparent; color: var(--brand); font-size: 22px;
  padding: 4px 12px; border-radius: 6px;
}
.month-title { font-size: 16px; font-weight: 600; }

/* 月曆 */
.calendar-card { padding: 10px 8px; }
.weekdays {
  display: grid; grid-template-columns: repeat(7, minmax(0, 1fr));
  font-size: 11px; color: var(--ink-soft); text-align: center;
  padding-bottom: 6px; border-bottom: 1px solid var(--line);
}
.calendar-grid {
  display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px;
  margin-top: 6px;
}
.cell {
  /* 不用 aspect-ratio(會被內容反推寬度);改用固定 min-height */
  min-width: 0;
  min-height: 44px;
  max-height: 56px;
  overflow: hidden;
  border-radius: 8px;
  padding: 3px 2px;
  display: flex; flex-direction: column; align-items: center; justify-content: flex-start;
  cursor: pointer;
  font-size: 13px;
  background: #fafbfc;
  transition: background 0.15s;
}
.cell.empty { background: transparent; cursor: default; }
.cell.today { background: var(--brand-soft); font-weight: 600; }
.cell.selected { background: var(--brand); color: white; }
.cell.selected .day-num { color: white; }
.cell.has-items { border: 1px solid var(--brand-soft); }
.day-num { font-size: 13px; color: var(--ink); }
.dots {
  display: flex; flex-wrap: nowrap; justify-content: center;
  gap: 1px; margin-top: 1px; font-size: 10px; line-height: 1;
  max-width: 100%; overflow: hidden;
}
.dots .dot { flex-shrink: 0; }
.more { font-size: 9px; color: var(--ink-soft); }

/* 某天詳情 */
.day-detail { margin-top: 10px; }
.day-header {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 10px;
}
.day-label { font-weight: 600; font-size: 15px; }
.add-inline {
  background: var(--brand-soft); color: var(--brand);
  padding: 4px 12px; font-size: 13px; border-radius: 6px;
}
.reminder-list { display: flex; flex-direction: column; gap: 8px; }
.reminder-item {
  display: flex; gap: 10px; padding: 10px;
  background: #fafbfc; border-radius: 8px;
}
.rem-emoji { font-size: 20px; }
.rem-body { flex: 1; }
.rem-title { font-weight: 500; font-size: 14px; }
.rem-meta { font-size: 12px; color: var(--ink-soft); margin-top: 2px; }
.rem-desc { font-size: 12px; color: var(--ink-soft); margin-top: 4px; font-style: italic; }
.del-btn {
  background: transparent; border: none;
  padding: 4px 8px; font-size: 16px;
  color: var(--danger); opacity: 0.5;
  transition: opacity 0.15s, background 0.15s;
  align-self: flex-start;
}
.del-btn:active { opacity: 1; background: var(--danger-soft); border-radius: 6px; }
.empty { text-align: center; color: var(--ink-soft); padding: 20px; font-size: 13px; }

/* 沒選日期時的提示 */
.hint-row {
  text-align: center; color: var(--ink-soft); font-size: 13px;
  margin-top: 12px;
}
.link-btn {
  background: transparent; color: var(--brand); padding: 0;
  text-decoration: underline; font-size: 13px;
}

/* 底部 CTA（工作坊 UX 準則：拇指區）*/
.cta-row {
  display: grid; grid-template-columns: auto 1fr; gap: 8px; margin-top: 12px;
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

/* Modal */
.modal-mask {
  position: fixed; inset: 0; background: rgba(0,0,0,0.4);
  display: flex; align-items: flex-end; justify-content: center;
  z-index: 100;
}
.modal {
  background: white; width: 100%; max-width: 480px;
  border-radius: 16px 16px 0 0; padding: 16px;
  max-height: 90vh; overflow-y: auto;
}
.modal-header {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 12px;
}
.modal-header h2 { margin: 0; font-size: 17px; }
.close { background: transparent; font-size: 18px; color: var(--ink-soft); padding: 4px 8px; }

.field { margin-bottom: 12px; }
.field label { display: block; font-size: 12px; color: var(--ink-soft); margin-bottom: 4px; }
.field input, .field textarea, .field select {
  width: 100%; padding: 10px; font-size: 14px;
  border: 1px solid var(--line); border-radius: 8px;
  box-sizing: border-box; background: white;
}
.field textarea { resize: vertical; font-family: inherit; }
.date-display {
  padding: 10px; background: var(--brand-soft); color: var(--brand);
  border-radius: 8px; font-weight: 500; font-size: 14px;
}

.type-tabs { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; }
.type-tabs button {
  padding: 8px 4px; font-size: 13px; border-radius: 8px;
  background: #fafbfc; color: var(--ink); border: 1px solid var(--line);
}
.type-tabs button.active {
  background: var(--brand); color: white; border-color: var(--brand);
}

.modal-actions {
  display: grid; grid-template-columns: 1fr 2fr; gap: 8px;
  margin-top: 16px;
}
.btn-cancel {
  background: white; color: var(--ink); border: 1px solid var(--line);
  padding: 12px; border-radius: 10px; font-size: 14px;
}
.btn-submit {
  background: var(--brand); color: white;
  padding: 12px; border-radius: 10px; font-size: 14px; font-weight: 500;
  box-shadow: 0 2px 6px rgba(47, 143, 111, 0.25);
}
.btn-submit:disabled, .btn-cancel:disabled { opacity: 0.5; }

.error {
  background: var(--danger-soft); color: var(--danger);
  padding: 12px; border-radius: 8px; font-size: 13px;
}
.loading { text-align: center; padding: 40px; color: var(--ink-soft); }
</style>
