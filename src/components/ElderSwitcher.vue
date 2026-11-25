<script setup>
// ElderSwitcher.vue — 綁定多位長輩時的切換 pill 列
// 用法：直接 <ElderSwitcher /> 丟到任何子頁最上面。不需要 props。
//
// 設計：
//   - 用 useElderState()（純讀）：parent view 已經透過 useElder(profile) 載過了，
//     這裡只讀 module-level state，不會重打 /liff/family-context
//   - 只有綁 2 位以上才顯示（elders.length > 1）
//   - 水平捲動（.pill-scroll），綁 5+ 位也不會爆版
//   - 點 pill → selectElder(id) → 寫 localStorage + 更新 elderId → 各頁的 watch(elderId) 自動重 load
import { useElderState } from '../composables/useElder'
import { PhUserSwitch } from '@phosphor-icons/vue'

const { elders, elderId, selectElder } = useElderState()
</script>

<template>
  <div
    v-if="elders.length >= 1"
    class="elder-switcher"
    :class="{ single: elders.length === 1 }"
    role="tablist"
    aria-label="切換長輩"
  >
    <div class="switcher-label">
      <PhUserSwitch :size="14" weight="regular" />
      <span>{{ elders.length === 1 ? '正在看' : '切換長輩' }}</span>
    </div>
    <div class="pill-scroll">
      <button
        v-for="e in elders"
        :key="e.elder_id"
        class="elder-pill"
        :class="{ active: e.elder_id === elderId }"
        :aria-pressed="e.elder_id === elderId"
        @click="selectElder(e.elder_id)"
      >
        {{ e.preferred_name || e.name || '長輩' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.elder-switcher {
  display: flex; align-items: center; gap: 8px;
  margin-bottom: 10px;
  padding: 6px 10px;
  background: rgba(255, 255, 255, 0.72);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(255, 255, 255, 0.6);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
}
.switcher-label {
  display: flex; align-items: center; gap: 3px;
  color: var(--ink-soft); font-size: 11px;
  flex-shrink: 0;
}
.switcher-label svg { color: var(--brand); }
.pill-scroll {
  display: flex; gap: 6px;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}
.pill-scroll::-webkit-scrollbar { display: none; }
.elder-pill {
  flex-shrink: 0;
  padding: 5px 12px;
  font-size: 13px; font-weight: 500;
  background: white; color: var(--ink-soft);
  border: 1px solid var(--line);
  border-radius: 999px;
  white-space: nowrap;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}
.elder-pill.active {
  background: var(--brand);
  color: white;
  border-color: var(--brand);
  box-shadow: 0 2px 6px rgba(47, 143, 111, 0.25);
}
.elder-pill:active { transform: scale(0.97); }
</style>
