<script setup>
// Hospitals.vue — 老人端「常去地點」頁
// 2026-10-06 初版:取代 GoHospital.vue(對接對面 commit 38e7cb5 的 /liff/hospitals/* CRUD)
// 2026-10-06 二版:原本的「去醫院」擴成通用「常去地點」(住家、醫院、親友家都能存)
//   - 空 slot 顯示分類提示:新增住家 / 新增常去醫院 / 新增其他地點
//   - 「附近醫院」按鈕從底部大按鈕改成頂部小 chip
//   - backend 不動(table 還是 elder_hospitals,前端 UI 全改稱「地點」)
//
// 流程:
//   1. LIFF init 後 call /liff/my-elder 拿 elder_id
//   2. call GET /liff/hospitals/<elder_id> 拿清單(backend 叫 hospitals,前端叫地點)
//   3. UI:
//      - 有 1~3 筆地點 → 大卡顯示 name + address + [🗺 開地圖] + [📞 打電話]
//      - 不足 3 筆 → 剩餘位置顯示虛線卡,label 用「住家/醫院/其他」cycle
//      - 頂部小 chip「附近醫院」:navigator.geolocation + Google Maps nearby search
//   4. 編輯/新增 → 開 HospitalEditModal
//
// 設計:字體放大,按鈕大(老人視力/手指考量)
import { ref, computed, onMounted, watch } from 'vue'
import liff from '@line/liff'
import { useLiff } from '../composables/useLiff'
import { api } from '../composables/useApi'
import HospitalEditModal from '../components/HospitalEditModal.vue'
import {
  PhMapPin,
  PhPhoneCall,
  PhPlus,
  PhSpinnerGap,
  PhWarningCircle,
  PhPencilSimple,
  PhCrosshair,
} from '@phosphor-icons/vue'

const { profile, error: liffError } = useLiff('hospital')

const state = ref('loading')        // loading | ready | wrong-role | error
const elderId = ref(null)
const elderName = ref('')
const hospitals = ref([])
const errorMsg = ref('')
const wrongRoleHint = ref('')
const nearbyBusy = ref(false)       // 等 geolocation 的 spinner

// 編輯 Modal 控制
const editTarget = ref(null)        // null=關閉 / {} 新增 / existing hospital 編輯
function openAdd() { editTarget.value = {} }
function openEdit(h) { editTarget.value = h }
function closeEdit() { editTarget.value = null }

// 空 slot 標籤(依剩餘數量 cycle:住家 → 醫院 → 其他)
// 這只是 UI 分類提示,backend 沒 category 欄位 — 使用者填什麼就是什麼,不強制
const EMPTY_SLOT_LABELS = ['新增住家', '新增常去醫院', '新增其他地點']
const emptySlotLabels = computed(() => {
  const filled = hospitals.value.length
  return EMPTY_SLOT_LABELS.slice(filled)
})

async function fetchElderAndHospitals() {
  if (!profile.value?.userId) return
  state.value = 'loading'
  try {
    const me = await api.getMyElder(profile.value.userId)
    if (me.role === 'elder' && me.elder_id) {
      elderId.value = me.elder_id
      elderName.value = me.preferred_name || me.name || '長輩'
    } else if (me.role === 'family') {
      // 照顧者從 Rich Menu 跳到這頁(通常是因為他們切成陪伴版自己測試)
      // 允許操作:挑第一位綁定的 elder 當對象
      const firstElder = me.elders?.[0]
      if (firstElder?.elder_id) {
        elderId.value = firstElder.elder_id
        elderName.value = firstElder.preferred_name || firstElder.name || '長輩'
      } else {
        wrongRoleHint.value = me.hint || '您還沒綁定任何長輩,請先在 LINE 綁定'
        state.value = 'wrong-role'
        return
      }
    } else {
      wrongRoleHint.value = me.hint || '請先在 LINE Bot 選擇身分'
      state.value = 'wrong-role'
      return
    }
    // 拿到 elder_id,接著打常去醫院清單
    await loadHospitals()
    state.value = 'ready'
  } catch (e) {
    console.error('[Hospitals] 載入失敗', e)
    if (e.status === 404) {
      wrongRoleHint.value = '這個帳號尚未在 LINE Bot 選身分。請先加入沙箱官方帳號。'
      state.value = 'wrong-role'
    } else {
      errorMsg.value = e.message || '讀不到您的資料'
      state.value = 'error'
    }
  }
}

async function loadHospitals() {
  if (!elderId.value) return
  const res = await api.getHospitals(elderId.value)
  // backend 已按 display_order 排序,照單全收
  hospitals.value = res.hospitals || []
}

// 編輯 Modal 存完 / 刪完回來,重 load 列表
async function onHospitalChanged() {
  await loadHospitals()
}

// 開外部瀏覽器/地圖 app(LINE 內要用 liff.openWindow,不然會卡在 LIFF webview)
function openInBrowser(url) {
  try {
    if (liff.isInClient && liff.isInClient()) {
      liff.openWindow({ url, external: true })
      return
    }
  } catch (_) { /* liff 未 ready,fallthrough */ }
  window.location.href = url
}

// 單筆開地圖:優先用 lat/lng(直接導航),次用 address,最後用 name
function openMap(h) {
  let url
  if (h.lat && h.lng) {
    url = `https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}`
  } else if (h.address) {
    url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(h.address)}`
  } else {
    url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(h.name)}`
  }
  openInBrowser(url)
}

function callPhone(phone) {
  if (!phone) return
  // 清掉非數字(保留 + 開頭);LINE 內 tel: 會跳撥號確認
  const normalized = phone.replace(/[^0-9+]/g, '')
  window.location.href = `tel:${normalized}`
}

// 附近醫院:navigator.geolocation 拿當前位置 → 開 Google Maps nearby search
function openNearby() {
  if (nearbyBusy.value) return
  if (!navigator.geolocation) {
    // 沒有定位 API,退回不帶座標的搜尋
    openInBrowser('https://www.google.com/maps/search/%E9%86%AB%E9%99%A2/')
    return
  }
  nearbyBusy.value = true
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude: lat, longitude: lng } = pos.coords
      // z=15 大概是城市街區層級;「醫院」做關鍵字
      const url = `https://www.google.com/maps/search/%E9%86%AB%E9%99%A2/@${lat},${lng},15z`
      openInBrowser(url)
      nearbyBusy.value = false
    },
    (err) => {
      console.warn('[Hospitals] geolocation 失敗,fallback 到不帶座標搜尋', err)
      openInBrowser('https://www.google.com/maps/search/%E9%86%AB%E9%99%A2/')
      nearbyBusy.value = false
    },
    { timeout: 6000, maximumAge: 5 * 60 * 1000 }
  )
}

onMounted(() => {
  if (profile.value?.userId) {
    fetchElderAndHospitals()
  }
})
watch(() => profile.value?.userId, (uid) => {
  if (uid) fetchElderAndHospitals()
})
</script>

<template>
  <div class="page">
    <!-- LIFF 本身初始化失敗 -->
    <template v-if="liffError">
      <div class="icon-wrap err"><PhWarningCircle :size="72" weight="fill" /></div>
      <h1>無法開啟</h1>
      <p class="hint">{{ liffError.message }}</p>
    </template>

    <template v-else-if="state === 'loading'">
      <div class="icon-wrap"><PhSpinnerGap :size="56" weight="bold" class="spin" /></div>
      <p class="hint big">載入中…</p>
    </template>

    <template v-else-if="state === 'wrong-role'">
      <div class="icon-wrap warn"><PhWarningCircle :size="72" weight="fill" /></div>
      <h1>無法使用</h1>
      <p class="hint big">{{ wrongRoleHint }}</p>
    </template>

    <template v-else-if="state === 'error'">
      <div class="icon-wrap err"><PhWarningCircle :size="72" weight="fill" /></div>
      <h1>讀取失敗</h1>
      <p class="hint">{{ errorMsg }}</p>
      <button class="retry" @click="fetchElderAndHospitals">重試</button>
    </template>

    <template v-else-if="state === 'ready'">
      <!-- 標題左、附近醫院右,一列搞定(省掉 Hi/tip 兩行,老人直接看到卡片)-->
      <header class="header">
        <h1>常去地點</h1>
        <button class="nearby-chip" @click="openNearby" :disabled="nearbyBusy">
          <PhCrosshair :size="18" weight="fill" />
          <span>{{ nearbyBusy ? '定位中…' : '附近醫院' }}</span>
        </button>
      </header>

      <!-- 常去地點列表 -->
      <div class="hospitals-list">
        <!-- 已有的地點 -->
        <div v-for="h in hospitals" :key="h.id" class="card hospital-card">
          <div class="hospital-head">
            <div class="hospital-icon-wrap"><PhMapPin :size="28" weight="fill" /></div>
            <div class="hospital-main">
              <div class="hospital-name">{{ h.name }}</div>
              <div v-if="h.address" class="hospital-addr">{{ h.address }}</div>
              <div v-if="h.note" class="hospital-note">{{ h.note }}</div>
            </div>
            <button class="edit-icon" @click="openEdit(h)" aria-label="編輯">
              <PhPencilSimple :size="18" />
            </button>
          </div>
          <div class="hospital-actions">
            <button class="btn-action primary" @click="openMap(h)">
              <PhMapPin :size="20" weight="fill" />
              <span>開地圖</span>
            </button>
            <button
              class="btn-action secondary"
              :disabled="!h.phone"
              @click="callPhone(h.phone)"
            >
              <PhPhoneCall :size="20" weight="fill" />
              <span>{{ h.phone ? '打電話' : '未設電話' }}</span>
            </button>
          </div>
        </div>

        <!-- 空 slot(虛線卡,label 依剩餘數量 cycle)-->
        <button
          v-for="label in emptySlotLabels"
          :key="label"
          class="card empty-slot"
          @click="openAdd"
        >
          <PhPlus :size="24" />
          <span>{{ label }}</span>
        </button>
      </div>
    </template>

    <!-- 編輯 Modal -->
    <HospitalEditModal
      v-if="editTarget !== null && elderId"
      :elder-id="elderId"
      :hospital="editTarget"
      @close="closeEdit"
      @changed="onHospitalChanged"
    />
  </div>
</template>

<style scoped>
.page {
  min-height: 100vh;
  padding: 18px 16px 32px;
  background: linear-gradient(180deg, #f5f7fa 0%, #ffffff 60%);
  display: flex; flex-direction: column; align-items: center;
}
.header {
  width: 100%;
  max-width: 480px;
  display: flex; align-items: center; justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
h1 {
  margin: 0;
  font-size: 28px;         /* 老人字體放大(略縮以配合同列 chip) */
  color: var(--brand);
  letter-spacing: 2px;
}

/* 附近醫院 chip(放大版,字 15px 讓老人看得清)*/
.nearby-chip {
  flex-shrink: 0;
  display: flex; align-items: center; gap: 6px;
  padding: 10px 16px;
  background: white;
  color: var(--brand);
  border: 1.5px solid var(--brand);
  border-radius: 999px;
  font-size: 15px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
  box-shadow: 0 1px 3px rgba(47, 143, 111, 0.1);
}
.nearby-chip:hover,
.nearby-chip:active { background: var(--brand-soft); }
.nearby-chip:active { transform: scale(0.97); }
.nearby-chip:disabled { opacity: 0.6; cursor: not-allowed; }

/* 常去醫院列表 */
.hospitals-list {
  width: 100%;
  max-width: 480px;
  display: flex; flex-direction: column;
  gap: 10px;
}
.hospital-card {
  background: white;
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 12px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05);
}
.hospital-head {
  display: flex; align-items: flex-start; gap: 10px;
  margin-bottom: 10px;
}
.hospital-icon-wrap {
  flex-shrink: 0;
  color: var(--brand);
  background: var(--brand-soft);
  width: 44px; height: 44px;
  border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
}
.hospital-main { flex: 1; min-width: 0; }
.hospital-name {
  font-size: 18px;         /* 老人字體 */
  font-weight: 600;
  color: var(--ink);
  line-height: 1.3;
}
.hospital-addr {
  font-size: 12px;
  color: var(--ink-soft);
  margin-top: 2px;
  line-height: 1.4;
}
.hospital-note {
  font-size: 12px;
  color: var(--brand);
  background: var(--brand-soft);
  display: inline-block;
  padding: 1px 8px;
  border-radius: 999px;
  margin-top: 4px;
}
.edit-icon {
  flex-shrink: 0;
  background: transparent;
  color: var(--ink-soft);
  border: none;
  padding: 4px;
  border-radius: 50%;
}
.edit-icon:active { background: var(--line); }

.hospital-actions {
  display: grid; grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.btn-action {
  display: flex; align-items: center; justify-content: center;
  gap: 6px;
  padding: 12px 8px;
  border-radius: 10px;
  font-size: 15px;
  font-weight: 500;
  border: none;
  cursor: pointer;
}
.btn-action.primary {
  background: var(--brand);
  color: white;
  box-shadow: 0 2px 6px rgba(47, 143, 111, 0.25);
}
.btn-action.secondary {
  background: white;
  color: var(--brand);
  border: 1px solid var(--brand-soft);
}
.btn-action:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

/* 空 slot */
.empty-slot {
  background: transparent;
  border: 2px dashed var(--line);
  border-radius: 14px;
  padding: 20px;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 6px;
  color: var(--ink-soft);
  font-size: 14px;
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s;
}
.empty-slot:hover,
.empty-slot:active {
  border-color: var(--brand);
  color: var(--brand);
}
.slot-hint { font-size: 11px; opacity: 0.7; }

/* 底部大「附近醫院」按鈕已挪到頂部 chip,這段舊 style 保留但沒 render */

/* 狀態畫面(loading / error / wrong-role 共用版面)*/
.icon-wrap {
  width: 120px; height: 120px;
  border-radius: 50%;
  background: var(--brand-soft);
  display: flex; align-items: center; justify-content: center;
  color: var(--brand);
  margin: 48px 0 24px;
}
.icon-wrap.warn { background: #fff7ed; color: var(--warn); }
.icon-wrap.err { background: var(--danger-soft); color: var(--danger); }
.spin { animation: spin 0.9s linear infinite; }
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.hint {
  text-align: center;
  color: var(--ink-soft);
  font-size: 14px;
  max-width: 320px;
  line-height: 1.6;
}
.hint.big { font-size: 18px; color: var(--ink); }
.retry {
  margin-top: 16px;
  background: var(--brand); color: white;
  border: none; padding: 12px 32px;
  border-radius: 10px;
  font-size: 15px; font-weight: 500;
}
</style>
