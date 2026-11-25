// useElder.js — 從 LIFF profile.userId 反查綁定的 elder
// 透過後端 /liff/family-context endpoint 取得當前 LINE user 綁定的長輩清單
//
// 2026-10-05 改版：
//   - elderId / elderName / elders 提升成 module-level ref，所有 view 共享同一份狀態
//     （不然 Dashboard 切換後，去血壓/熱度/提醒頁又會跑回第一個）
//   - 新增 selectElder(id)：切換當前長輩，寫進 localStorage 讓換頁回來還記得
//   - 載入時優先用 localStorage 裡存的那位；若已不在綁定清單裡（可能被解綁了）就 fallback 到第一位
//   - 新增 useElderState()：給純讀的消費者（例：ElderSwitcher 元件）用，不觸發 fetch
//
// 用法差異：
//   const { elderId, elders, selectElder, ready, error } = useElder(profile)
//     ↑ view 元件用這個：拿到 profile 之後觸發 /liff/family-context fetch
//   const { elderId, elders, selectElder } = useElderState()
//     ↑ 共用元件（如 ElderSwitcher）用這個：只讀 module-level state，不管 fetch
import { ref, watch } from 'vue'

// ────────────────────────────────────────────────────────────
// module-level 共享狀態（所有 useElder() / useElderState() 回傳的是同一組 ref）
// ────────────────────────────────────────────────────────────
const elderId = ref(null)
const elderName = ref(null)
const elders = ref([])          // 完整綁定列表
const ready = ref(false)
const error = ref(null)

// family-context response 快取，router 換頁不用重打
const cache = { userId: null, data: null }

const STORAGE_KEY = 'sandplay:selected_elder_id'

// 選填：開發 / demo 時的 fallback elder_id（沒綁定時用）
const DEMO_ELDER_ID = import.meta.env.VITE_DEMO_ELDER_ID || null

function readStored() {
  try { return localStorage.getItem(STORAGE_KEY) } catch { return null }
}
function writeStored(id) {
  try {
    if (id) localStorage.setItem(STORAGE_KEY, id)
    else localStorage.removeItem(STORAGE_KEY)
  } catch { /* 無痕模式會丟錯，忽略 */ }
}

function apply(data) {
  elders.value = data.elders || []
  if (elders.value.length > 0) {
    // 優先用上次記住的那位；若已不在清單（被解綁）就 fallback 到第一位
    const stored = readStored()
    const match = stored && elders.value.find((e) => e.elder_id === stored)
    const chosen = match || elders.value[0]
    elderId.value = chosen.elder_id
    elderName.value = chosen.preferred_name || chosen.name
    if (!match) writeStored(chosen.elder_id)
  } else if (DEMO_ELDER_ID) {
    // 沒綁 elder，但有設定 demo fallback → 用它
    elderId.value = DEMO_ELDER_ID
    elderName.value = 'Demo elder'
  } else {
    elderId.value = null
    elderName.value = null
  }
  ready.value = true
}

async function load(userId) {
  if (!userId) return
  error.value = null

  if (cache.userId === userId && cache.data) {
    apply(cache.data)
    return
  }

  try {
    const res = await fetch(
      `${import.meta.env.VITE_API_BASE_URL}/liff/family-context?line_user_id=${userId}`
    )
    if (!res.ok) throw new Error(`family-context ${res.status}`)
    const data = await res.json()

    cache.userId = userId
    cache.data = data
    apply(data)
  } catch (e) {
    console.error('[useElder]', e)
    error.value = e
    // fallback：demo elder 讓開發環境可以繼續跑
    if (DEMO_ELDER_ID) {
      elderId.value = DEMO_ELDER_ID
      elderName.value = 'Demo elder (fallback)'
    }
    ready.value = true
  }
}

// 外部切換當前長輩（由 ElderSwitcher 元件呼叫）
function selectElder(id) {
  const target = elders.value.find((e) => e.elder_id === id)
  if (!target) return
  if (elderId.value === target.elder_id) return   // 點到同一個就不動
  elderId.value = target.elder_id
  elderName.value = target.preferred_name || target.name
  writeStored(target.elder_id)
}

// view 元件用這個：掛 watcher 觸發 fetch
export function useElder(profile) {
  watch(
    profile,
    (p) => {
      if (p?.userId) load(p.userId)
    },
    { immediate: true }
  )

  return { elderId, elderName, elders, ready, error, selectElder }
}

// 共用元件用這個：只讀 module-level state，不觸發 fetch
export function useElderState() {
  return { elderId, elderName, elders, ready, error, selectElder }
}
