<script setup>
// Bindings.vue — 綁定管理頁:列出所有綁定的長輩,可以個別解綁 + 設定常去醫院
//
// 2026-09-19 新增:對面 Bot 端已 push /解綁 CLI + DELETE /liff/subscriptions/:id
// 2026-10-05/06 大改:對接對面 10/5 commit 38e7cb5 的 3 slot 常去醫院 CRUD。
//   - 每位 elder 展開顯示該長輩的 1~3 間常去醫院
//   - 每間可「編輯」或「刪除」(走 HospitalEditModal)
//   - 不足 3 間顯示「+ 新增」按鈕
//   - 刪掉舊的單筆 preferred_hospital UI(對應後端不存在的 endpoint)
import { ref, onMounted, watch, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useLiff } from '../composables/useLiff'
import { api } from '../composables/useApi'
import HospitalEditModal from '../components/HospitalEditModal.vue'
import { PhMapPin, PhPencilSimple, PhPlus } from '@phosphor-icons/vue'

const router = useRouter()
const { profile } = useLiff('family')

const rawElders = ref([])                 // family-context 回的原始列表
const hospitalsByElder = ref({})          // { [elder_id]: Hospital[] }
const loading = ref(true)
const hospLoading = ref({})               // { [elder_id]: boolean } 單位 elder 的 hospitals 載入中
const deletingSubId = ref(null)

// Modal 控制:記住當前編輯的 elder_id 跟 hospital(新增傳 {})
const editCtx = ref(null)
function openAdd(elderId) {
  editCtx.value = { elderId, hospital: {} }
}
function openEdit(elderId, hospital) {
  editCtx.value = { elderId, hospital }
}
function closeEdit() { editCtx.value = null }

// 正規化綁定清單(欄位名容錯)
const elders = computed(() =>
  rawElders.value.map((e) => ({
    sub_id: e.sub_id || e.subscription_id || e.id || null,
    elder_id: e.elder_id,
    display_name: e.preferred_name || e.name || '未命名長輩',
    relationship: e.relationship,
    raw: e,
  }))
)

async function loadFamilyContext() {
  if (!profile.value?.userId) return
  loading.value = true
  try {
    const res = await api.getFamilyContext(profile.value.userId)
    rawElders.value = res.elders || []
    // 載完 elders 列表,平行載每位的 hospitals
    await Promise.all(
      rawElders.value.map((e) => loadHospitalsFor(e.elder_id))
    )
  } catch (e) {
    alert('載入綁定資料失敗:' + e.message)
  } finally {
    loading.value = false
  }
}

async function loadHospitalsFor(elderId) {
  if (!elderId) return
  hospLoading.value = { ...hospLoading.value, [elderId]: true }
  try {
    const res = await api.getHospitals(elderId)
    hospitalsByElder.value = {
      ...hospitalsByElder.value,
      [elderId]: res.hospitals || [],
    }
  } catch (e) {
    console.error('[Bindings] loadHospitalsFor 失敗', elderId, e)
    hospitalsByElder.value = { ...hospitalsByElder.value, [elderId]: [] }
  } finally {
    hospLoading.value = { ...hospLoading.value, [elderId]: false }
  }
}

async function onHospitalChanged() {
  // Modal 存完 / 刪完 → 重 load 該 elder 的清單
  if (editCtx.value?.elderId) {
    await loadHospitalsFor(editCtx.value.elderId)
  }
}

async function unbind(elder) {
  if (!elder.sub_id) {
    alert(
      '解綁失敗:後端沒回傳 subscription id,無法定位這筆綁定。\n' +
      '暫時請用 LINE 對話輸入「/解綁」處理。'
    )
    return
  }
  const ok = confirm(
    `確定要解除與「${elder.display_name}」的綁定嗎?\n` +
    '解綁後將無法再看到他/她的心情、血壓、對話紀錄。'
  )
  if (!ok) return
  if (deletingSubId.value) return
  deletingSubId.value = elder.sub_id
  try {
    const res = await api.deleteSubscription(elder.sub_id)
    alert(`已解除與「${res.elder_name || elder.display_name}」的綁定`)
    rawElders.value = rawElders.value.filter((e) => {
      const id = e.sub_id || e.subscription_id || e.id
      return id !== elder.sub_id
    })
  } catch (e) {
    alert('解綁失敗:' + e.message)
  } finally {
    deletingSubId.value = null
  }
}

// 每位 elder 空 slot 數量(給 "+ 新增" 按鈕判斷顯不顯示)
function emptySlotsFor(elderId) {
  const n = (hospitalsByElder.value[elderId] || []).length
  return Math.max(0, 3 - n)
}

watch(() => profile.value?.userId, (uid) => { if (uid) loadFamilyContext() })
onMounted(() => { if (profile.value?.userId) loadFamilyContext() })
</script>

<template>
  <div class="page">
    <h1>綁定管理</h1>
    <p class="hint">這裡列出你在「沙箱」綁定的所有長輩。可以個別解除綁定、管理常去地點(每位最多 3 筆,住家 / 醫院 / 其他)。</p>

    <div v-if="loading" class="loading">載入中…</div>

    <div v-else-if="elders.length === 0" class="card empty">
      🤝 你目前沒有綁定任何長輩<br>
      <span class="empty-sub">請回到 LINE 對話,用綁定碼加入</span>
    </div>

    <div v-else class="binding-list">
      <div
        v-for="(e, idx) in elders"
        :key="e.sub_id || e.elder_id || idx"
        class="card binding"
      >
        <!-- 綁定基本資訊 + 解綁 -->
        <div class="binding-top">
          <div class="binding-info">
            <div class="elder-name">{{ e.display_name }}</div>
            <div class="meta">
              <span v-if="e.relationship" class="tag">{{ e.relationship }}</span>
              <span v-if="e.sub_id" class="sub-id">綁定編號:{{ e.sub_id.slice(0, 8) }}…</span>
              <span v-else class="sub-id warn">(無法取得綁定編號)</span>
            </div>
          </div>
          <button
            class="unbind-btn"
            :disabled="deletingSubId === e.sub_id && e.sub_id !== null"
            @click="unbind(e)"
          >
            {{ (deletingSubId === e.sub_id && e.sub_id !== null) ? '解綁中…' : '解除綁定' }}
          </button>
        </div>

        <!-- 常去地點 3 slot(2026-10-06 新增;原「常去醫院」通用化為住家/醫院/其他)-->
        <div class="hosp-section">
          <div class="hosp-section-head">
            <PhMapPin :size="14" />
            <span>常去地點</span>
            <span class="count">({{ (hospitalsByElder[e.elder_id] || []).length }}/3)</span>
          </div>

          <div v-if="hospLoading[e.elder_id]" class="hosp-loading">載入中…</div>

          <div v-else class="hosp-list">
            <!-- 已設定的常去醫院 -->
            <div
              v-for="h in (hospitalsByElder[e.elder_id] || [])"
              :key="h.id"
              class="hosp-item"
              @click="openEdit(e.elder_id, h)"
            >
              <div class="hosp-body">
                <div class="hosp-name">{{ h.name }}</div>
                <div v-if="h.address" class="hosp-addr">{{ h.address }}</div>
                <div class="hosp-tags">
                  <span v-if="h.phone" class="tag mini">📞 {{ h.phone }}</span>
                  <span v-if="h.note" class="tag mini">{{ h.note }}</span>
                </div>
              </div>
              <PhPencilSimple :size="14" class="hosp-edit" />
            </div>

            <!-- 新增按鈕(不足 3 筆才顯示) -->
            <button
              v-if="emptySlotsFor(e.elder_id) > 0"
              class="hosp-add"
              @click="openAdd(e.elder_id)"
            >
              <PhPlus :size="14" />
              <span>新增地點</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="cta-row">
      <button class="cta back-btn" @click="router.push('/')">← 回首頁</button>
      <button class="cta primary" @click="router.push('/')">🏠 首頁摘要</button>
    </div>

    <!-- 醫院編輯 Modal -->
    <HospitalEditModal
      v-if="editCtx"
      :key="editCtx.hospital?.id || 'new'"
      :elder-id="editCtx.elderId"
      :hospital="editCtx.hospital"
      @close="closeEdit"
      @changed="onHospitalChanged"
    />
  </div>
</template>

<style scoped>
h1 { margin: 8px 0 8px; }
.hint { color: var(--ink-soft); font-size: 13px; margin: 0 0 16px; line-height: 1.5; }
.binding-list { display: flex; flex-direction: column; gap: 10px; }

.binding {
  display: flex; flex-direction: column; gap: 12px;
}
.binding-top {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
}
.binding-info { flex: 1; min-width: 0; }
.elder-name { font-size: 17px; font-weight: 600; color: var(--ink); margin-bottom: 4px; }
.meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tag {
  background: var(--brand-soft, #E8F3EE); color: var(--brand);
  padding: 2px 8px; border-radius: 10px; font-size: 12px; font-weight: 500;
}
.tag.mini {
  padding: 1px 7px; font-size: 11px; font-weight: 400;
}
.sub-id { color: var(--ink-soft); font-size: 11px; font-family: monospace; }
.sub-id.warn { color: var(--warn); font-family: inherit; }

.unbind-btn {
  background: white; color: var(--danger, #C0392B);
  border: 1px solid var(--danger, #C0392B);
  padding: 8px 14px; border-radius: 8px; font-size: 13px; font-weight: 500;
  flex-shrink: 0;
}
.unbind-btn:disabled { opacity: 0.5; cursor: not-allowed; }

/* 常去醫院區 */
.hosp-section {
  padding: 10px 12px;
  background: #fafbfc;
  border: 1px solid var(--line);
  border-radius: 10px;
}
.hosp-section-head {
  display: flex; align-items: center; gap: 5px;
  font-size: 12px; color: var(--ink-soft); font-weight: 500;
  margin-bottom: 8px;
}
.hosp-section-head svg { color: var(--brand); }
.hosp-section-head .count { opacity: 0.8; font-weight: 400; }

.hosp-loading {
  text-align: center;
  padding: 10px;
  color: var(--ink-soft);
  font-size: 12px;
}

.hosp-list {
  display: flex; flex-direction: column; gap: 6px;
}

.hosp-item {
  display: flex; align-items: flex-start; gap: 8px;
  padding: 8px 10px;
  background: white;
  border: 1px solid var(--line);
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.15s;
}
.hosp-item:hover { border-color: var(--brand); }
.hosp-item:active { transform: scale(0.998); }
.hosp-body { flex: 1; min-width: 0; }
.hosp-name {
  font-size: 13px; font-weight: 500; color: var(--ink);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.hosp-addr {
  font-size: 11px; color: var(--ink-soft);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  margin-top: 1px;
}
.hosp-tags {
  display: flex; gap: 4px; margin-top: 4px; flex-wrap: wrap;
}
.hosp-edit {
  color: var(--ink-soft);
  flex-shrink: 0;
  margin-top: 2px;
}

.hosp-add {
  display: flex; align-items: center; justify-content: center;
  gap: 5px;
  padding: 8px;
  background: transparent;
  color: var(--brand);
  border: 1px dashed var(--brand-soft);
  border-radius: 8px;
  font-size: 12px;
  cursor: pointer;
}
.hosp-add:hover {
  background: var(--brand-soft);
  border-color: var(--brand);
}

.empty { text-align: center; color: var(--ink-soft); padding: 40px 20px; }
.empty-sub { display: block; font-size: 12px; margin-top: 8px; }
.cta-row {
  display: grid; grid-template-columns: auto 1fr; gap: 8px; margin-top: 20px;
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
</style>
