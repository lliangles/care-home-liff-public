// useLiff.js — LIFF 初始化的可重複使用邏輯
// composable 是 Vue 的慣例：把「一段可重複使用的邏輯」封裝成一個 use* function
//
// 用法（在 view 元件裡）：
//   const { profile, ready, error } = useLiff('family')
//   ↑ 拿到使用者的 LINE profile、是否 ready、有沒有錯
import { ref } from 'vue'
import liff from '@line/liff'

// 用 module-level 變數快取「這個 session 已經 init 過的 LIFF ID」
// 因為 LIFF 只需要 init 一次，router 換頁不用重來
const initialized = ref(false)
const profile = ref(null)
const ready = ref(false)
const error = ref(null)

/**
 * 初始化 LIFF 並取得使用者 profile。
 * @param {'family' | 'sos' | 'hospital'} kind — 決定用哪組 LIFF ID
 *   - 'family'   → VITE_LIFF_ID_FAMILY（照顧者首頁 /）
 *   - 'sos'      → VITE_LIFF_ID_SOS    （老人求救頁 /sos）
 *   - 'hospital' → VITE_LIFF_ID_HOSPITAL（老人去醫院頁 /hospitals,2026-10-06 從 /go-hospital 改）
 */
export function useLiff(kind) {
  const liffId =
    kind === 'sos'
      ? import.meta.env.VITE_LIFF_ID_SOS
      : kind === 'hospital'
        ? import.meta.env.VITE_LIFF_ID_HOSPITAL
        : import.meta.env.VITE_LIFF_ID_FAMILY

  const envName =
    kind === 'sos' ? 'SOS' : kind === 'hospital' ? 'HOSPITAL' : 'FAMILY'

  const init = async () => {
    if (initialized.value) return

    if (!liffId || liffId.startsWith('PUT_')) {
      error.value = new Error(
        `LIFF ID 還沒設定！去 .env（本機）或 Vercel Environment Variables 填 VITE_LIFF_ID_${envName}`
      )
      return
    }

    try {
      await liff.init({ liffId })

      // 沒登入且不在 LINE App 內 → 導去登入（登入完會跳回這個網址）
      if (!liff.isLoggedIn() && !liff.isInClient()) {
        liff.login()
        return
      }

      profile.value = await liff.getProfile()
      // profile 結構：{ userId, displayName, pictureUrl, statusMessage }
      ready.value = true
      initialized.value = true
    } catch (e) {
      console.error('[LIFF init failed]', e)
      error.value = e
    }
  }

  // 立刻執行 init（不用等使用者呼叫），確保元件掛上就開始跑
  init()

  return { profile, ready, error }
}
