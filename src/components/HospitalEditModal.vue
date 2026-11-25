<script setup>
// HospitalEditModal.vue — 新增/編輯一筆常去地點
// 2026-10-06 一版:取代 HospitalPickerModal.vue(舊版是 preferred_hospital 單筆設計,已廢棄)
// 2026-10-06 二版:原本的「常去醫院」擴成通用「常去地點」(住家、醫院、親友家都能存)
//   backend 不動(table 還是 elder_hospitals),前端 UI 全改稱「地點」
//
// 兩個使用方:
//   - Hospitals.vue(老人端 /hospitals)
//   - Bindings.vue(照顧者端)
//
// 流程:
//   新增: 傳 hospital={} → 顯示空表單
//     可選填 name 直接存,也可以用上方搜尋先從 OSM Nominatim 挑一筆自動填 name+address+lat+lng
//     再手動補 phone/note
//   編輯: 傳 hospital={id, name, address, phone, lat, lng, note, display_order} → 預填
//     可以修改任意欄位、或重搜更換,或按刪除
import { ref, computed, watch } from 'vue'
import { useNominatim } from '../composables/useNominatim'
import { api } from '../composables/useApi'
import {
  PhMagnifyingGlass,
  PhHospital,
  PhCheckCircle,
  PhX,
  PhTrash,
  PhSpinnerGap,
} from '@phosphor-icons/vue'

const props = defineProps({
  elderId: { type: String, required: true },
  // {} = 新增;{id, name, address, ...} = 編輯既有
  hospital: { type: Object, required: true },
})
const emit = defineEmits(['close', 'changed'])

const isEditing = computed(() => !!props.hospital?.id)

// 表單欄位(預填或空)
const form = ref({
  name: props.hospital?.name || '',
  address: props.hospital?.address || '',
  phone: props.hospital?.phone || '',
  lat: props.hospital?.lat ?? null,
  lng: props.hospital?.lng ?? null,
  note: props.hospital?.note || '',
})

// Nominatim 搜尋狀態
const { results, loading: searchLoading, error: searchError, search, clear: clearSearch } = useNominatim()
const query = ref('')
let debounceTimer = null
watch(query, (v) => {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => search(v), 500)
})

// 從 Nominatim 結果挑一筆 → 填入 name / address / lat / lng
function pickResult(r) {
  form.value.name = r.name
  form.value.address = r.address
  form.value.lat = r.lat
  form.value.lng = r.lng
  // 清掉搜尋結果,讓使用者專注在欄位
  query.value = ''
  clearSearch()
}

const saving = ref(false)
const saveError = ref(null)

async function save() {
  if (!form.value.name?.trim()) {
    saveError.value = '請至少填寫醫院名稱'
    return
  }
  saving.value = true
  saveError.value = null
  const payload = {
    name: form.value.name.trim(),
    address: form.value.address?.trim() || '',
    phone: form.value.phone?.trim() || '',
    lat: form.value.lat,
    lng: form.value.lng,
    note: form.value.note?.trim() || '',
  }
  try {
    if (isEditing.value) {
      await api.updateHospital(props.hospital.id, payload)
    } else {
      await api.addHospital(props.elderId, payload)
    }
    emit('changed')
    emit('close')
  } catch (e) {
    console.error('[HospitalEditModal] save 失敗', e)
    // 已達上限 3 筆的錯誤特別處理
    if (e.status === 409) {
      saveError.value = '這位長輩已經有 3 筆地點,請先刪除一筆再新增。'
    } else {
      saveError.value = e.message || '儲存失敗,請再試一次'
    }
  } finally {
    saving.value = false
  }
}

async function remove() {
  if (!isEditing.value) return
  if (!confirm(`確定要刪除「${props.hospital.name}」嗎?`)) return
  saving.value = true
  saveError.value = null
  try {
    await api.deleteHospital(props.hospital.id)
    emit('changed')
    emit('close')
  } catch (e) {
    console.error('[HospitalEditModal] delete 失敗', e)
    saveError.value = e.message || '刪除失敗,請再試一次'
  } finally {
    saving.value = false
  }
}

function close() {
  clearSearch()
  emit('close')
}
</script>

<template>
  <div class="modal-mask" @click.self="close">
    <div class="modal">
      <!-- Header -->
      <div class="modal-header">
        <h2>{{ isEditing ? '編輯地點' : '新增地點' }}</h2>
        <button class="close-btn" @click="close" aria-label="關閉">
          <PhX :size="20" />
        </button>
      </div>

      <!-- 搜尋區(選用,快速從 OSM 填入 name+address+lat/lng)-->
      <div class="section">
        <label class="section-label">
          <PhMagnifyingGlass :size="12" />
          <span>快速搜尋(選用)</span>
        </label>
        <div class="search-input-wrap">
          <input
            v-model="query"
            type="search"
            placeholder="例如:桃園榮總"
            autocomplete="off"
          />
          <PhSpinnerGap v-if="searchLoading" :size="16" class="spinner" />
        </div>
        <p class="hint">OpenStreetMap 提供資料。選一筆會自動填下方欄位。若無顯示請手動輸入。</p>

        <div v-if="searchError" class="err small">搜尋失敗:{{ searchError }}</div>

        <div v-if="results.length > 0" class="results-list">
          <button
            v-for="r in results"
            :key="r.osm_id"
            class="result-item"
            @click="pickResult(r)"
          >
            <PhHospital :size="16" />
            <div class="result-body">
              <div class="result-name">{{ r.name }}</div>
              <div class="result-addr">{{ r.address }}</div>
            </div>
          </button>
        </div>
      </div>

      <!-- 表單欄位 -->
      <div class="section">
        <label class="field">
          <span class="field-label">地點名稱 <span class="required">*</span></span>
          <input v-model="form.name" type="text" maxlength="60" placeholder="例:我家 / 桃園榮總 / 兒子家" />
        </label>

        <label class="field">
          <span class="field-label">地址</span>
          <input v-model="form.address" type="text" maxlength="120" placeholder="(選填,開地圖用)" />
        </label>

        <label class="field">
          <span class="field-label">電話</span>
          <input v-model="form.phone" type="tel" maxlength="20" placeholder="(選填,一鍵撥打)" />
        </label>

        <label class="field">
          <span class="field-label">備註</span>
          <input v-model="form.note" type="text" maxlength="40" placeholder="例:心臟科 3 樓" />
        </label>

        <div v-if="form.lat && form.lng" class="coords-info">
          <PhCheckCircle :size="12" weight="fill" />
          已帶座標({{ form.lat.toFixed(4) }}, {{ form.lng.toFixed(4) }}),開地圖會直接導航
        </div>
      </div>

      <!-- 儲存錯誤 -->
      <div v-if="saveError" class="err">{{ saveError }}</div>

      <!-- 按鈕列 -->
      <div class="footer">
        <button
          v-if="isEditing"
          class="btn-del"
          @click="remove"
          :disabled="saving"
        >
          <PhTrash :size="14" />
          刪除
        </button>
        <button class="btn-cancel" @click="close" :disabled="saving">取消</button>
        <button class="btn-save" @click="save" :disabled="saving">
          {{ saving ? '儲存中…' : (isEditing ? '更新' : '新增') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-mask {
  position: fixed; inset: 0; background: rgba(0, 0, 0, 0.5);
  display: flex; align-items: flex-end; justify-content: center;
  z-index: 200;
}
.modal {
  background: white; width: 100%; max-width: 480px;
  border-radius: 16px 16px 0 0;
  padding: 18px;
  max-height: 92vh; overflow-y: auto;
  display: flex; flex-direction: column; gap: 14px;
}
.modal-header {
  display: flex; justify-content: space-between; align-items: center;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}
.modal-header h2 {
  margin: 0; font-size: 17px; color: var(--brand);
}
.close-btn {
  background: transparent; color: var(--ink-soft);
  border: none; padding: 4px;
}

.section {
  display: flex; flex-direction: column; gap: 8px;
}
.section-label {
  display: flex; align-items: center; gap: 4px;
  font-size: 12px; color: var(--ink-soft);
}
.hint {
  margin: 2px 0 0; font-size: 10px; color: var(--ink-soft); line-height: 1.4;
}

/* 搜尋輸入 */
.search-input-wrap {
  position: relative; display: flex; align-items: center;
}
.search-input-wrap input {
  width: 100%; padding: 10px 36px 10px 12px;
  font-size: 14px;
  border: 1px solid var(--line); border-radius: 8px; background: #fafbfc;
  box-sizing: border-box;
}
.search-input-wrap input:focus { outline: none; border-color: var(--brand); background: white; }
.spinner {
  position: absolute; right: 10px;
  color: var(--brand);
  animation: spin 0.8s linear infinite;
}
@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

.results-list {
  display: flex; flex-direction: column; gap: 4px;
  max-height: 180px; overflow-y: auto;
}
.result-item {
  display: flex; align-items: flex-start; gap: 8px;
  padding: 8px 10px;
  background: #fafbfc;
  border: 1px solid var(--line);
  border-radius: 8px;
  text-align: left;
  cursor: pointer;
}
.result-item:hover { background: var(--brand-soft); border-color: var(--brand-soft); }
.result-item svg { color: var(--brand); flex-shrink: 0; margin-top: 2px; }
.result-body { flex: 1; min-width: 0; }
.result-name { font-size: 13px; font-weight: 500; color: var(--ink); margin-bottom: 2px; }
.result-addr {
  font-size: 11px; color: var(--ink-soft); line-height: 1.3;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}

/* 表單欄位 */
.field {
  display: flex; flex-direction: column; gap: 4px;
}
.field-label {
  font-size: 12px; color: var(--ink-soft);
}
.required { color: var(--danger); }
.field input {
  padding: 10px; font-size: 14px;
  border: 1px solid var(--line); border-radius: 8px;
  background: white;
  box-sizing: border-box;
}
.field input:focus { outline: none; border-color: var(--brand); }

.coords-info {
  display: flex; align-items: center; gap: 4px;
  color: var(--brand); font-size: 11px;
  padding: 6px 10px;
  background: var(--brand-soft);
  border-radius: 6px;
}

/* 錯誤 */
.err {
  background: var(--danger-soft); color: var(--danger);
  padding: 8px 10px; border-radius: 8px; font-size: 12px;
}
.err.small { padding: 6px 8px; font-size: 11px; }

/* 底部按鈕列 */
.footer {
  display: flex; gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}
.btn-cancel, .btn-save, .btn-del {
  padding: 12px; border-radius: 10px;
  font-size: 14px; font-weight: 500;
  border: none;
  cursor: pointer;
}
.btn-cancel {
  flex: 1;
  background: white; color: var(--ink); border: 1px solid var(--line);
}
.btn-save {
  flex: 2;
  background: var(--brand); color: white;
  box-shadow: 0 2px 6px rgba(47, 143, 111, 0.25);
}
.btn-del {
  background: white; color: var(--danger);
  border: 1px solid var(--danger);
  display: flex; align-items: center; gap: 4px;
  padding: 12px 14px;
}
.btn-cancel:disabled, .btn-save:disabled, .btn-del:disabled {
  opacity: 0.5; cursor: not-allowed;
}
</style>
