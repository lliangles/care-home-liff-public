<script setup>
// SosElder.vue — 老人端 SOS 求救頁
// 狀態流：resolving → countdown → sending → sent | cancelled | failed | wrong-role
// GPS 擷取與倒數並行；倒數結束時 GPS 通常已 ready
// 身份驗證：/liff/my-elder 嚴格驗 role === 'elder' 才可觸發 SOS
import { ref, onMounted, onBeforeUnmount } from 'vue'
import liff from '@line/liff'
import { useLiff } from '../composables/useLiff'
import { api } from '../composables/useApi'
import {
  PhSiren,
  PhBroadcast,
  PhCheckCircle,
  PhThumbsUp,
  PhWarningOctagon,
  PhX,
  PhArrowClockwise,
  PhPhoneCall,
} from '@phosphor-icons/vue'

const { profile, ready: liffReady, error: liffError } = useLiff('sos')

// 狀態機：多一個 resolving（等 my-elder 反查）跟 wrong-role（不是老人身份）
const state = ref('resolving') // resolving | countdown | sending | sent | cancelled | failed | wrong-role
const countdown = ref(5)
const errorMessage = ref('')
const wrongRoleHint = ref('')

// SOS trigger 用的實際 elder_id — 從 /liff/my-elder 反查來的，絕對不寫死
const elderId = ref(null)

let countdownTimer = null
let cancelled = false
let coordsPromise = null

function fetchCoords() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null)
    const timer = setTimeout(() => resolve(null), 8000)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer)
        resolve(pos.coords)
      },
      () => {
        clearTimeout(timer)
        resolve(null)
      },
      { enableHighAccuracy: true, timeout: 7000 }
    )
  })
}

// 反查當前 LINE user 的 elder 身份
async function resolveMyElder(lineUserId) {
  try {
    const data = await api.getMyElder(lineUserId)
    if (data.role === 'elder' && data.elder_id) {
      elderId.value = data.elder_id
      return true
    }
    if (data.role === 'family') {
      wrongRoleHint.value = '這個帳號是照顧者身份，不能自己觸發 SOS。請改用 LINE Bot 的「找爸媽」功能。'
      state.value = 'wrong-role'
      return false
    }
    // 其他情況（role 空、data 異常）
    wrongRoleHint.value = data.hint || '請先在 LINE Bot 選擇身分（長輩 / 照顧者）'
    state.value = 'wrong-role'
    return false
  } catch (e) {
    console.error('[SOS] my-elder 反查失敗', e)
    if (e.status === 404) {
      wrongRoleHint.value = '這個帳號尚未在 LINE Bot 選身分。請先加入沙箱官方帳號並選「我是長輩」。'
      state.value = 'wrong-role'
    } else {
      errorMessage.value = `無法確認身份：${e.message}`
      state.value = 'failed'
    }
    return false
  }
}

async function startCountdown() {
  // GPS 跟倒數並行搶時間
  coordsPromise = fetchCoords()
  state.value = 'countdown'

  countdownTimer = setInterval(() => {
    if (cancelled) return
    countdown.value -= 1
    if (countdown.value <= 0) {
      clearInterval(countdownTimer)
      countdownTimer = null
      triggerSos()
    }
  }, 1000)
}

function handleCancel() {
  if (state.value !== 'countdown') return
  cancelled = true
  if (countdownTimer) clearInterval(countdownTimer)
  state.value = 'cancelled'
  setTimeout(() => { try { liff.closeWindow() } catch {} }, 1500)
}

async function triggerSos() {
  if (cancelled) return
  if (!elderId.value) {
    errorMessage.value = '尚未取得長輩身份，無法送出 SOS'
    state.value = 'failed'
    return
  }
  state.value = 'sending'

  const coords = coordsPromise ? await coordsPromise : null

  try {
    await api.triggerSos({
      elder_id: elderId.value,
      triggered_by: 'elder_button',
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      accuracy_meters: coords?.accuracy ?? null,
    })
    state.value = 'sent'
    setTimeout(() => {
      try { liff.closeWindow() } catch {}
    }, 2500)
  } catch (e) {
    console.error('[SOS] 送出失敗', e)
    errorMessage.value = e.message
    state.value = 'failed'
  }
}

function call119() {
  window.location.href = 'tel:119'
}

function closeLiff() {
  try { liff.closeWindow() } catch {}
}

onMounted(() => {
  // 等 LIFF 就緒 → 拿 profile.userId → 反查 my-elder → 開始倒數
  const unwatch = setInterval(async () => {
    if (liffReady.value && profile.value?.userId) {
      clearInterval(unwatch)
      const ok = await resolveMyElder(profile.value.userId)
      if (ok) startCountdown()
    }
  }, 100)
})

onBeforeUnmount(() => {
  if (countdownTimer) clearInterval(countdownTimer)
})
</script>

<template>
  <div class="sos-page">
    <div v-if="liffError" class="error">
      LIFF 錯誤：{{ liffError.message }}
    </div>

    <!-- RESOLVING：反查身份中 -->
    <template v-else-if="state === 'resolving'">
      <div class="icon-wrap">
        <PhBroadcast :size="72" weight="regular" class="resolving-icon" />
      </div>
      <h1>正在確認身份</h1>
      <div class="dots"><span></span><span></span><span></span></div>
    </template>

    <!-- WRONG-ROLE：不是老人身份 -->
    <template v-else-if="state === 'wrong-role'">
      <div class="icon-wrap">
        <PhWarningOctagon :size="96" weight="fill" class="fail-icon" />
      </div>
      <h1>無法送出 SOS</h1>
      <p class="hint">{{ wrongRoleHint }}</p>
      <button class="cancel-btn" @click="closeLiff">
        <PhX :size="20" weight="bold" />
        <span>關閉</span>
      </button>
    </template>

    <!-- COUNTDOWN：脈動警報 icon + 大倒數 + 取消 -->
    <template v-else-if="state === 'countdown'">
      <div class="icon-wrap pulse">
        <PhSiren :size="96" weight="fill" class="siren-icon" />
      </div>
      <h1>即將通知照顧者</h1>
      <div class="countdown-ring">
        <span class="countdown-num">{{ countdown }}</span>
        <span class="countdown-label">秒</span>
      </div>
      <p class="hint">送出後照顧者手機會震動</p>
      <button class="cancel-btn" @click="handleCancel">
        <PhX :size="20" weight="bold" />
        <span>我按錯了，取消</span>
      </button>
    </template>

    <!-- SENDING：廣播動畫 -->
    <template v-else-if="state === 'sending'">
      <div class="icon-wrap radar">
        <PhBroadcast :size="96" weight="fill" class="sending-icon" />
      </div>
      <h1>正在通知照顧者</h1>
      <div class="dots"><span></span><span></span><span></span></div>
      <p class="hint">請稍候幾秒</p>
    </template>

    <!-- SENT：成功 -->
    <template v-else-if="state === 'sent'">
      <div class="icon-wrap success-icon-wrap">
        <PhCheckCircle :size="96" weight="fill" class="sent-icon" />
      </div>
      <h1>已通知照顧者</h1>
      <p class="hint big">他們會盡快聯絡你</p>
      <p class="sub-hint">如果非常緊急，也可以直接打 119</p>
      <button class="call-119-soft" @click="call119">
        <PhPhoneCall :size="18" weight="fill" />
        <span>撥打 119</span>
      </button>
    </template>

    <!-- CANCELLED -->
    <template v-else-if="state === 'cancelled'">
      <div class="icon-wrap">
        <PhThumbsUp :size="96" weight="fill" class="cancel-icon" />
      </div>
      <h1>已取消</h1>
      <p class="hint big">沒事就好</p>
    </template>

    <!-- FAILED -->
    <template v-else-if="state === 'failed'">
      <div class="icon-wrap">
        <PhWarningOctagon :size="96" weight="fill" class="fail-icon" />
      </div>
      <h1>發送失敗</h1>
      <p class="hint">{{ errorMessage }}</p>
      <div class="fail-actions">
        <button class="retry-btn" @click="triggerSos">
          <PhArrowClockwise :size="18" weight="bold" />
          <span>再試一次</span>
        </button>
        <button class="call-119" @click="call119">
          <PhPhoneCall :size="18" weight="fill" />
          <span>直接打 119</span>
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.sos-page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px 24px;
  background: radial-gradient(circle at 50% 30%, #fee2e2 0%, #fca5a5 100%);
  text-align: center;
}

/* Icon wrapper 通用 */
.icon-wrap {
  margin-bottom: 20px;
  display: flex; align-items: center; justify-content: center;
  width: 140px; height: 140px;
  border-radius: 50%;
  background: rgba(255,255,255,0.65);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  box-shadow: 0 10px 40px rgba(220,38,38,0.25);
}

/* Icon 顏色（不同狀態不同色） */
.siren-icon { color: #dc2626; }
.sending-icon { color: #b91c1c; }
.sent-icon { color: #059669; }
.cancel-icon { color: #16a34a; }
.fail-icon { color: #d97706; }
.resolving-icon { color: #7f1d1d; opacity: 0.7; }

/* COUNTDOWN：icon 脈動 */
.pulse {
  animation: pulse 1s ease-in-out infinite;
  box-shadow: 0 0 0 0 rgba(220,38,38,0.6);
}
@keyframes pulse {
  0%, 100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(220,38,38,0.6); }
  50% { transform: scale(1.05); box-shadow: 0 0 0 20px rgba(220,38,38,0); }
}

/* SENDING：雷達旋轉 */
.radar {
  animation: radar 2s linear infinite;
}
@keyframes radar {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.sending-icon {
  animation: radar-reverse 2s linear infinite;
}
@keyframes radar-reverse {
  from { transform: rotate(0deg); }
  to { transform: rotate(-360deg); }
}

/* 主標題 */
h1 {
  font-size: 30px;
  margin: 0 0 20px;
  color: #7f1d1d;
  font-weight: 700;
  letter-spacing: 1px;
}

/* 倒數圓圈 */
.countdown-ring {
  display: flex; align-items: baseline; gap: 4px;
  margin-bottom: 20px;
  background: rgba(255,255,255,0.8);
  padding: 12px 28px;
  border-radius: 20px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.08);
}
.countdown-num {
  font-size: 72px; font-weight: 700; color: #dc2626; line-height: 1;
  min-width: 60px;
}
.countdown-label { font-size: 24px; color: #7f1d1d; font-weight: 500; }

/* Hint 文字 */
.hint {
  color: #7f1d1d; font-size: 18px;
  margin: 0 0 24px;
  max-width: 280px;
}
.hint.big { font-size: 20px; font-weight: 500; }
.sub-hint {
  color: #991b1b; font-size: 14px;
  margin: -8px 0 16px;
  opacity: 0.8;
}

/* SENDING dots 動畫 */
.dots {
  display: flex; gap: 8px; margin-bottom: 20px;
}
.dots span {
  width: 10px; height: 10px; border-radius: 50%;
  background: #b91c1c;
  animation: dot-bounce 1.4s ease-in-out infinite;
}
.dots span:nth-child(2) { animation-delay: 0.2s; }
.dots span:nth-child(3) { animation-delay: 0.4s; }
@keyframes dot-bounce {
  0%, 60%, 100% { transform: translateY(0); opacity: 0.3; }
  30% { transform: translateY(-10px); opacity: 1; }
}

/* 主取消按鈕（老人友善 — 超大） */
.cancel-btn {
  display: flex; align-items: center; justify-content: center; gap: 8px;
  background: white; color: #7f1d1d;
  padding: 18px 40px;
  font-size: 20px; font-weight: 600;
  border-radius: 16px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.12);
  min-width: 240px;
  border: 2px solid rgba(220,38,38,0.15);
}
.cancel-btn:active { transform: scale(0.97); }

/* 失敗畫面：兩顆按鈕並排 */
.fail-actions {
  display: flex; gap: 10px; margin-top: 8px;
  flex-direction: column; width: 100%; max-width: 300px;
}
.retry-btn, .call-119 {
  display: flex; align-items: center; justify-content: center; gap: 8px;
  padding: 14px 24px; font-size: 16px; font-weight: 500;
  border-radius: 12px;
}
.retry-btn { background: white; color: #7f1d1d; border: 1px solid rgba(220,38,38,0.2); }
.call-119 { background: #b91c1c; color: white; }

/* SENT 畫面的 119 按鈕（軟色，不搶焦點） */
.call-119-soft {
  display: flex; align-items: center; justify-content: center; gap: 6px;
  background: rgba(255,255,255,0.6);
  color: #7f1d1d;
  padding: 10px 20px;
  font-size: 14px; font-weight: 500;
  border-radius: 10px;
  border: 1px solid rgba(220,38,38,0.2);
  margin-top: 8px;
}
</style>
