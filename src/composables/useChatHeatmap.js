// useChatHeatmap.js — 共用對話熱度資料 + mood emoji helper
//
// 2026-10-06 新增:Dashboard 和 ChatHeatmap 兩頁都要用對話熱度資料,
// 做成 module-level cache 避免同個 session 重打 API。
//
// Cache key = `${elderId}:${monthStr}`,值 = 完整 /liff/chat-heatmap response。
// Cache 在 session 期間都有效;切 elder 或切月份會 fetch 新資料並 cache。
//
// 用法:
//   const { fetchFor, getFromCache, todayMoodScore } = useChatHeatmap()
//   await fetchFor(elderId, '2026-10')   // 命中 cache 不打 API
//   const score = todayMoodScore(elderId) // 從 cache 挑今天那筆的 mood_score
import { ref } from 'vue'
import { api } from './useApi'

// module-level cache + in-flight dedup（避免同 key 並發重複 fetch）
const cache = new Map()
const inFlight = new Map()

export function useChatHeatmap() {
  const loading = ref(false)
  const error = ref(null)

  function cacheKey(elderId, monthStr) {
    return `${elderId}:${monthStr}`
  }

  function getFromCache(elderId, monthStr) {
    return cache.get(cacheKey(elderId, monthStr)) || null
  }

  async function fetchFor(elderId, monthStr) {
    if (!elderId || !monthStr) return null
    const key = cacheKey(elderId, monthStr)

    // Cache hit — 直接回
    if (cache.has(key)) {
      return cache.get(key)
    }

    // In-flight 去重:若已有同 key 的 fetch 進行中,等它就好
    if (inFlight.has(key)) {
      return inFlight.get(key)
    }

    loading.value = true
    error.value = null
    const promise = api
      .getChatHeatmap(elderId, monthStr)
      .then((res) => {
        cache.set(key, res)
        return res
      })
      .catch((e) => {
        error.value = e
        throw e
      })
      .finally(() => {
        inFlight.delete(key)
        loading.value = false
      })

    inFlight.set(key, promise)
    return promise
  }

  // 取今天的 mood_score（本地時區判斷今天）。cache 沒資料回 null
  function todayMoodScore(elderId) {
    const now = new Date()
    const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    const dayStr = `${monthStr}-${String(now.getDate()).padStart(2, '0')}`
    const cached = getFromCache(elderId, monthStr)
    if (!cached?.days) return null
    const entry = cached.days.find((d) => d.date === dayStr)
    return entry?.mood_score ?? null
  }

  return { loading, error, fetchFor, getFromCache, todayMoodScore }
}

// mood_score (1-5) → emoji。null / undefined 回空字串(讓 UI 自己 fallback)
// 跟 ChatHeatmap.vue 原本的 moodEmoji() 邏輯一致,統一出口。
export function moodEmoji(score) {
  if (score == null) return ''
  if (score >= 4.5) return '😊'
  if (score >= 3.5) return '🙂'
  if (score >= 2.5) return '😐'
  if (score >= 1.5) return '😔'
  return '😢'
}

// 清快取(給 debug 或登出用,目前沒接進 UI)
export function clearChatHeatmapCache() {
  cache.clear()
  inFlight.clear()
}
