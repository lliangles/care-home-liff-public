<script setup>
// Dashboard.vue — 照顧者首頁(對應 API 1)
// 沙箱 · Sandplay for Elder Care
//
// 2026-10-06 大改版:
//   - 排版縮短:拿掉下方「追蹤事件」導覽鍵(重要事件卡已經連過去,重複)→ 下排變 3 格
//   - 「重要事件」+「今日心情」併成同一行 2 欄:重要事件寬、心情 emoji 一格就好
//   - 去除「正在看 X 名」跟上方「Liang | 最近對話」的重複:上方只留時間,名字交給底部 ElderSwitcher
//   - 「今日心情」改用對話熱度那套 mood_score → emoji,不自己定義,共用 useChatHeatmap 快取
//   - UI 可見的「照護者」改成「照顧者」對齊對面 commit 823f7d7 的全面 sweep
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useLiff } from '../composables/useLiff'
import { useElder } from '../composables/useElder'
import { api } from '../composables/useApi'
import { useChatHeatmap, moodEmoji } from '../composables/useChatHeatmap'
import ElderSwitcher from '../components/ElderSwitcher.vue'
import {
  PhChartLine,
  PhCalendarBlank,
  PhAlarm,
  PhWarning,
  PhCheckCircle,
  PhCaretRight,
  PhHeart,
  PhQuestion,
  PhX,
  PhGear,
  PhSiren,
  PhChatCircle,
} from '@phosphor-icons/vue'

const router = useRouter()
const { profile, error: liffError } = useLiff('family')
const { elderId, ready: elderReady } = useElder(profile)
const { fetchFor: fetchHeatmap, todayMoodScore } = useChatHeatmap()

const loading = ref(true)
const error = ref(null)
const data = ref(null)
const topEvents = ref(null)
const showHelp = ref(false)

// 今日心情 emoji:讀對話熱度 cache 裡今天的 mood_score → emoji
// 若沒資料(無對話/未 fetch 完),顯示 fallback
const todayEmoji = computed(() => {
  if (!elderId.value) return '💭'
  const score = todayMoodScore(elderId.value)
  const e = moodEmoji(score)
  return e || '💭'  // 空字串 → 用 💭 fallback(「沒有資料」的語意)
})

async function loadTopEvents() {
  if (!elderId.value) return
  try {
    const res = await api.getPendingEvents(elderId.value)
    topEvents.value = (res.events || []).slice(0, 3)
  } catch (e) {
    console.error('[Dashboard] loadTopEvents 失敗', e)
    topEvents.value = null
  }
}

// 本月對話熱度(為了拿今天的 mood_score)
async function loadTodayMood() {
  if (!elderId.value) return
  const now = new Date()
  const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  try {
    await fetchHeatmap(elderId.value, monthStr)
  } catch (e) {
    console.error('[Dashboard] loadTodayMood 失敗', e)
  }
}

async function load() {
  if (!elderId.value) return
  try {
    loading.value = true
    error.value = null
    // 三支 API 平行打
    const [dashResult] = await Promise.all([
      api.getDashboard(elderId.value),
      loadTopEvents(),
      loadTodayMood(),
    ])
    data.value = dashResult
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

watch(elderReady, (isReady) => {
  if (isReady) load()
})
watch(elderId, (id, prev) => {
  if (id && prev && id !== prev) {
    topEvents.value = null
    load()
  }
})

onMounted(() => {
  if (elderReady.value) load()
})

function formatTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  return d.toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function formatRelativeTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const now = new Date()
  const diffDay = Math.floor((now - d) / (1000 * 60 * 60 * 24))
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1)
  if (sameDay(d, now)) return `今天 ${hhmm}`
  if (sameDay(d, yesterday)) return `昨天 ${hhmm}`
  if (diffDay < 7) return `${diffDay} 天前`
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function eventTypeLabel(t) {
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
function priorityLabel(p) {
  return { high: '立即關注', medium: '持續追蹤', low: '追蹤中' }[p] || '追蹤中'
}
</script>

<template>
  <div class="page">
    <!-- 品牌 Header + [?] -->
    <header class="header">
      <div class="brand">
        <div class="brand-title">
          <h1>沙箱</h1>
          <span class="brand-en">Sandplay</span>
        </div>
        <p class="brand-tagline">為長輩打造的、看似封閉卻被守望的陪伴空間</p>
      </div>
      <div class="header-actions">
        <button class="icon-btn" @click="router.push('/bindings')" aria-label="綁定管理">
          <PhGear :size="20" weight="regular" />
        </button>
        <button class="icon-btn" @click="showHelp = true" aria-label="說明">
          <PhQuestion :size="20" weight="regular" />
        </button>
      </div>
    </header>
    <p v-if="profile" class="hi">Hi, {{ profile.displayName }}</p>

    <div v-if="liffError" class="error">LIFF 錯誤:{{ liffError.message }}</div>
    <div v-else-if="loading && !data" class="loading">載入中…</div>
    <div v-else-if="error" class="error">
      讀不到資料:{{ error }}
      <button @click="load" style="margin-top:8px">重試</button>
    </div>

    <template v-else-if="data">
      <!-- 最近對話時間(小字橫條,不帶名字 — 名字交給底部 ElderSwitcher)-->
      <div class="chat-time-strip">
        <PhChatCircle :size="12" />
        <span>最近對話 {{ formatTime(data.last_conversation_at) }}</span>
      </div>

      <!-- 血壓 Hero 卡 -->
      <div class="card bp-hero" :class="{ abnormal: data.latest_bp?.is_abnormal }" @click="router.push('/bp')">
        <div class="bp-header">
          <div class="bp-title">
            <PhHeart :size="16" weight="fill" class="heart-icon" />
            <span>最近血壓</span>
          </div>
          <div class="bp-flag" v-if="data.latest_bp?.display">
            <PhWarning v-if="data.latest_bp?.is_abnormal" :size="12" weight="fill" />
            <PhCheckCircle v-else :size="12" weight="fill" />
            <span>{{ data.latest_bp?.is_abnormal ? '偏高' : '正常' }}</span>
          </div>
        </div>
        <div class="bp-big">
          <span class="bp-value">{{ data.latest_bp?.display || '—' }}</span>
          <span class="bp-unit" v-if="data.latest_bp?.display">mmHg</span>
        </div>
        <div class="bp-footer">
          <span class="bp-date">{{ formatTime(data.latest_bp?.measured_at) }}</span>
          <span class="see-more">看 7 天趨勢 <PhCaretRight :size="12" weight="bold" /></span>
        </div>
      </div>

      <!-- 重要事件(大) + 今日心情(窄) 2 欄 -->
      <div class="row-2col">
        <!-- 重要事件卡 -->
        <div v-if="topEvents" class="card events-card" @click="router.push('/events')">
          <div class="events-header">
            <div class="events-title">
              <PhSiren :size="14" weight="fill" class="siren-icon" />
              <span>重要事件</span>
            </div>
            <span class="see-more sm">
              <span v-if="data.pending_events_count">{{ data.pending_events_count }} 件</span>
              <PhCaretRight :size="10" weight="bold" />
            </span>
          </div>

          <div v-if="topEvents.length === 0" class="events-empty">
            <PhCheckCircle :size="12" weight="fill" />
            <span>最近沒有需要注意</span>
          </div>

          <ul v-else class="events-list">
            <li
              v-for="ev in topEvents.slice(0, 3)"
              :key="ev.id"
              class="event-row"
              :class="'pri-' + (ev.priority_level || 'low')"
            >
              <span class="event-sev-dot"></span>
              <div class="event-main">
                <div class="event-type-line">
                  <span class="event-type">{{ eventTypeLabel(ev.event_type) }}</span>
                  <span class="event-time">{{ formatRelativeTime(ev.created_at) }}</span>
                </div>
                <div class="event-desc">{{ ev.description }}</div>
              </div>
            </li>
          </ul>
        </div>
        <!-- 重要事件 API 掛了的 placeholder,保留格子不塌 -->
        <div v-else class="card events-card placeholder">
          <div class="events-header">
            <div class="events-title">
              <PhSiren :size="14" weight="fill" class="siren-icon" />
              <span>重要事件</span>
            </div>
          </div>
          <div class="events-empty">
            <span>載入中…</span>
          </div>
        </div>

        <!-- 今日心情 emoji 卡 -->
        <div class="card mood-emoji-card">
          <span class="mood-label">今日心情</span>
          <span class="mood-emoji-big">{{ todayEmoji }}</span>
        </div>
      </div>

      <!-- 切換長輩 pill(拇指區,永遠顯示當前長輩)-->
      <ElderSwitcher />

      <!-- 導覽:3 格(拿掉追蹤事件,因為重要事件卡已經連過去)-->
      <nav class="nav nav-3">
        <button @click="router.push('/bp')">
          <PhChartLine :size="20" />
          <span>血壓趨勢</span>
        </button>
        <button @click="router.push('/heatmap')">
          <PhCalendarBlank :size="20" />
          <span>對話熱度</span>
        </button>
        <button @click="router.push('/reminders')">
          <PhAlarm :size="20" />
          <span>提醒排程</span>
        </button>
      </nav>
    </template>

    <!-- [?] Modal -->
    <div v-if="showHelp" class="modal-mask" @click.self="showHelp = false">
      <div class="modal">
        <div class="modal-header">
          <div>
            <h2>沙箱 · Sandplay</h2>
            <p class="modal-sub">for Elder Care</p>
          </div>
          <button class="close-btn" @click="showHelp = false" aria-label="關閉">
            <PhX :size="20" />
          </button>
        </div>

        <div class="modal-section">
          <h3>什麼是沙箱?</h3>
          <p>「沙箱」取自<b>沙箱療法</b>(Sandplay Therapy)— 一種讓個案在有邊界的空間中自由表達、被溫柔守望的心理治療方法。</p>
          <p>在我們的產品裡:</p>
          <ul>
            <li>長輩在熟悉的 LINE 對話中自由分享生活</li>
            <li>AI 照護員是陪伴的傾聽者</li>
            <li>照顧者在遠端看見長輩的狀態,卻不打擾</li>
            <li>危急時,那道邊界會打破——但平時,它是安全感的來源</li>
          </ul>
        </div>

        <div class="modal-section">
          <h3>儀表板怎麼看</h3>
          <ul>
            <li><b>血壓卡</b>:長輩最新血壓,異常自動變橘色</li>
            <li><b>重要事件</b>:AI 偵測、依重要程度排序(紅=立即關注、琥珀=持續追蹤)</li>
            <li><b>今日心情</b>:今天對話的情緒傾向,一個 emoji 看懂</li>
            <li><b>切換長輩</b>:底部 pill 可切換當前查看對象</li>
            <li><b>三個導覽鍵</b>:進入詳細資料頁</li>
          </ul>
        </div>

        <button class="modal-done" @click="showHelp = false">我知道了</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ═══ 玻璃感底圖區 ═══ */
.page {
  padding-bottom: 24px;
  min-height: 100vh;
  position: relative;
  isolation: isolate;
  --bg-image: linear-gradient(135deg, #fef3c7 0%, #fce7f3 40%, #dcfce7 100%);
}
.page::before {
  content: '';
  position: fixed; inset: 0;
  background: var(--bg-image);
  background-size: cover;
  background-position: center;
  z-index: -2;
}
.page::after {
  content: '';
  position: fixed; inset: 0;
  background: linear-gradient(180deg, rgba(255,255,255,0.15) 0%, rgba(255,255,255,0.5) 100%);
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
  z-index: -1;
}
:deep(.card) {
  background: rgba(255, 255, 255, 0.72);
  backdrop-filter: blur(20px) saturate(1.2);
  -webkit-backdrop-filter: blur(20px) saturate(1.2);
  border: 1px solid rgba(255, 255, 255, 0.6);
  box-shadow: 0 4px 20px rgba(47, 143, 111, 0.08);
}

/* Header 品牌區 */
.header {
  display: flex; justify-content: space-between; align-items: flex-start;
  gap: 12px;
  padding-bottom: 8px;
  border-bottom: 2px solid var(--brand);
  margin-bottom: 8px;
}
.brand { flex: 1; min-width: 0; }
.brand-title { display: flex; align-items: baseline; gap: 6px; }
h1 { margin: 0; color: var(--brand); font-size: 22px; letter-spacing: 1px; }
.brand-en { color: var(--brand); opacity: 0.6; font-size: 13px; font-style: italic; font-weight: 400; }
.brand-tagline { margin: 3px 0 0; color: var(--ink-soft); font-size: 11px; line-height: 1.35; }
.header-actions { display: flex; gap: 6px; flex-shrink: 0; }
.icon-btn {
  background: var(--brand-soft); color: var(--brand);
  border: none; padding: 6px;
  border-radius: 50%; width: 30px; height: 30px;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
}
.hi { margin: 0 0 10px; color: var(--ink-soft); font-size: 12px; }

/* 最近對話時間橫條(只有時間,無名字)*/
.chat-time-strip {
  display: flex; align-items: center; gap: 4px;
  padding: 4px 10px;
  background: rgba(255, 255, 255, 0.6);
  border-radius: 999px;
  color: var(--ink-soft);
  font-size: 11px;
  width: fit-content;
  margin-bottom: 10px;
  backdrop-filter: blur(8px);
}
.chat-time-strip svg { color: var(--brand); }

/* 血壓 Hero 卡 */
.bp-hero {
  background: linear-gradient(135deg, #ffffff 0%, var(--brand-soft) 100%);
  border: 1px solid var(--brand-soft);
  cursor: pointer; padding: 12px 14px;
  margin-bottom: 10px;
}
.bp-hero:active { transform: scale(0.99); }
.bp-hero.abnormal {
  background: linear-gradient(135deg, #ffffff 0%, #fff7ed 100%);
  border-color: var(--warn);
}
.bp-header {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 2px;
}
.bp-title { display: flex; align-items: center; gap: 5px; color: var(--ink-soft); font-size: 12px; }
.heart-icon { color: #e11d48; }
.bp-flag {
  display: flex; align-items: center; gap: 3px;
  font-size: 11px; padding: 2px 6px; border-radius: 8px;
  background: var(--brand-soft); color: var(--brand);
}
.bp-hero.abnormal .bp-flag { background: #fff7ed; color: var(--warn); }
.bp-big { display: flex; align-items: baseline; gap: 4px; }
.bp-value { font-size: 32px; font-weight: 700; color: var(--brand); line-height: 1; }
.bp-hero.abnormal .bp-value { color: var(--warn); }
.bp-unit { font-size: 12px; color: var(--ink-soft); font-weight: 400; }
.bp-footer {
  display: flex; justify-content: space-between; align-items: center;
  margin-top: 6px;
  border-top: 1px dashed var(--line); padding-top: 6px;
}
.bp-date { font-size: 11px; color: var(--ink-soft); }
.see-more {
  display: flex; align-items: center; gap: 3px;
  color: var(--brand); font-size: 12px; font-weight: 500;
}
.see-more.sm { font-size: 11px; gap: 2px; }

/* 2 欄 row:重要事件(2fr) + 心情(1fr)*/
.row-2col {
  display: grid; grid-template-columns: 2fr 1fr;
  gap: 8px;
  margin-bottom: 10px;
}

/* 重要事件卡(縮小版,只能放 2 筆 preview 預設)*/
.events-card {
  padding: 10px 12px;
  cursor: pointer;
}
.events-card.placeholder { opacity: 0.6; }
.events-card:active { transform: scale(0.995); }
.events-header {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 6px;
}
.events-title {
  display: flex; align-items: center; gap: 4px;
  font-size: 12px; font-weight: 600; color: var(--ink);
}
.siren-icon { color: var(--warn); }
.events-empty {
  display: flex; align-items: center; gap: 4px;
  color: var(--ink-soft); font-size: 11px;
  padding: 4px 0;
}
.events-empty svg { color: var(--brand); }
.events-list {
  list-style: none; margin: 0; padding: 0;
  display: flex; flex-direction: column; gap: 5px;
}
.event-row {
  display: flex; align-items: flex-start; gap: 6px;
  padding: 5px 7px;
  background: rgba(255, 255, 255, 0.55);
  border-radius: 6px;
  border-left: 2px solid var(--line);
}
.event-row.pri-high { border-left-color: var(--danger); background: rgba(253, 236, 234, 0.55); }
.event-row.pri-medium { border-left-color: var(--warn); background: rgba(255, 247, 237, 0.55); }
.event-row.pri-low { border-left-color: var(--brand); }
.event-sev-dot {
  width: 6px; height: 6px; border-radius: 50%;
  flex-shrink: 0; margin-top: 4px;
  background: var(--ink-soft);
}
.event-row.pri-high .event-sev-dot { background: var(--danger); }
.event-row.pri-medium .event-sev-dot { background: var(--warn); }
.event-row.pri-low .event-sev-dot { background: var(--brand); opacity: 0.6; }
.event-main { flex: 1; min-width: 0; }
.event-type-line {
  display: flex; justify-content: space-between; align-items: baseline;
  gap: 4px; font-size: 11px;
}
.event-type { font-weight: 500; color: var(--ink); }
.event-time { font-size: 9px; color: var(--ink-soft); flex-shrink: 0; }
.event-desc {
  font-size: 10px; color: var(--ink-soft); line-height: 1.3;
  display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical;
  overflow: hidden; text-overflow: ellipsis;
}

/* 今日心情 emoji 卡 */
.mood-emoji-card {
  padding: 10px;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 6px;
  text-align: center;
}
.mood-label { color: var(--ink-soft); font-size: 11px; }
.mood-emoji-big {
  font-size: 48px;
  line-height: 1;
}

/* 導覽 3 格 */
.nav {
  display: grid; gap: 8px; margin-top: 10px;
}
.nav.nav-3 { grid-template-columns: 1fr 1fr 1fr; }
.nav button {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 4px;
  background: rgba(255, 255, 255, 0.72);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  color: var(--ink);
  padding: 12px 6px; font-size: 13px; font-weight: 500;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(47, 143, 111, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.6);
  transition: transform 0.1s;
}
.nav button:active {
  transform: scale(0.98);
  border-color: var(--brand-soft);
}
.nav button svg { color: var(--brand); }

/* Modal */
.modal-mask {
  position: fixed; inset: 0; background: rgba(0,0,0,0.5);
  display: flex; align-items: flex-end; justify-content: center;
  z-index: 100;
}
.modal {
  background: white; width: 100%; max-width: 480px;
  border-radius: 16px 16px 0 0;
  padding: 18px;
  max-height: 85vh; overflow-y: auto;
}
.modal-header {
  display: flex; justify-content: space-between; align-items: flex-start;
  margin-bottom: 14px; padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}
.modal-header h2 { margin: 0; font-size: 18px; color: var(--brand); letter-spacing: 1px; }
.modal-sub { margin: 2px 0 0; font-size: 11px; color: var(--ink-soft); font-style: italic; }
.close-btn {
  background: transparent; color: var(--ink-soft);
  border: none; padding: 4px;
  display: flex; align-items: center; justify-content: center;
}
.modal-section { margin-bottom: 14px; }
.modal-section h3 { margin: 0 0 6px; font-size: 14px; color: var(--brand); font-weight: 600; }
.modal-section p { margin: 0 0 6px; font-size: 13px; line-height: 1.55; color: var(--ink); }
.modal-section ul { margin: 4px 0 0; padding-left: 20px; font-size: 13px; line-height: 1.7; color: var(--ink); }
.modal-section ul li { margin-bottom: 2px; }
.modal-section b { color: var(--brand); font-weight: 600; }
.modal-done {
  width: 100%; padding: 12px; margin-top: 8px;
  background: var(--brand); color: white;
  border: none; border-radius: 10px;
  font-size: 14px; font-weight: 500;
}
</style>
