<script setup>
// BpTrend.vue — 血壓趨勢頁（對應 API 2）
// 用 Chart.js + vue-chartjs 畫折線圖，SBP 收縮壓 + DBP 舒張壓兩條線
// UX 準則：
//  - 異常點用紅色點凸顯（讓家人一眼看到問題）
//  - 提供台灣衛福部血壓參考值（讓非專業家人看得懂）
//  - 底部 CTA：讓看完的家人有下一步可以走
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Line } from 'vue-chartjs'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'
import { useLiff } from '../composables/useLiff'
import { useElder } from '../composables/useElder'
import { api } from '../composables/useApi'
import ElderSwitcher from '../components/ElderSwitcher.vue'

// 註冊 Chart.js 用到的元件（只註冊需要的可以省 bundle）
ChartJS.register(
  CategoryScale, LinearScale, PointElement, LineElement,
  Title, Tooltip, Legend, Filler
)

const router = useRouter()
const { profile } = useLiff('family')
const { elderId, ready: elderReady } = useElder(profile)

const range = ref('week') // week | month | year
const data = ref(null)
const loading = ref(true)
const errorMsg = ref('')

async function load() {
  if (!elderId.value) return
  loading.value = true
  errorMsg.value = ''
  try {
    data.value = await api.getBp(elderId.value, range.value)
  } catch (e) {
    console.error(e)
    errorMsg.value = e.message
  } finally {
    loading.value = false
  }
}

watch(elderReady, (r) => { if (r) load() })
// 切換長輩時重 load
watch(elderId, (id, prev) => { if (id && prev && id !== prev) load() })
onMounted(() => { if (elderReady.value) load() })

// 圖表資料：格式化 x 軸標籤 + 異常點紅色標示
const chartData = computed(() => {
  if (!data.value?.data_points?.length) return null

  const points = data.value.data_points
  const labels = points.map((p) => formatShortDate(p.measured_at))
  const sbps = points.map((p) => p.sbp)
  const dbps = points.map((p) => p.dbp)

  // 每個點的顏色：異常紅色、正常綠色
  const sbpPointColors = points.map((p) =>
    p.is_abnormal ? '#d97706' : '#2f8f6f'
  )
  const dbpPointColors = points.map((p) =>
    p.is_abnormal ? '#d97706' : '#556072'
  )

  return {
    labels,
    datasets: [
      {
        label: '收縮壓 (SBP)',
        data: sbps,
        borderColor: '#2f8f6f',
        backgroundColor: 'rgba(47, 143, 111, 0.1)',
        borderWidth: 2.5,
        pointBackgroundColor: sbpPointColors,
        pointRadius: 5,
        pointHoverRadius: 7,
        tension: 0.3,
        fill: false,
      },
      {
        label: '舒張壓 (DBP)',
        data: dbps,
        borderColor: '#556072',
        backgroundColor: 'rgba(85, 96, 114, 0.1)',
        borderWidth: 2,
        pointBackgroundColor: dbpPointColors,
        pointRadius: 4,
        pointHoverRadius: 6,
        tension: 0.3,
        fill: false,
        borderDash: [4, 4], // 虛線區分
      },
    ],
  }
})

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: {
      position: 'top',
      align: 'end',
      labels: { boxWidth: 10, boxHeight: 10, font: { size: 11 }, padding: 8 },
    },
    tooltip: {
      callbacks: {
        title: (ctx) => ctx[0].label,
        label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y} mmHg`,
      },
    },
  },
  scales: {
    y: {
      beginAtZero: false,
      suggestedMin: 60,
      suggestedMax: 180,
      grid: { color: 'rgba(0,0,0,0.05)' },
      ticks: { font: { size: 10 }, stepSize: 40 }, // 減少 y 軸刻度數
    },
    x: {
      grid: { display: false },
      ticks: { font: { size: 10 }, maxRotation: 0 },
    },
  },
  layout: { padding: { top: 4, right: 8, bottom: 0, left: 0 } },
  interaction: { mode: 'index', intersect: false },
}

function formatShortDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

const abnormalRate = computed(() => {
  if (!data.value?.data_points?.length) return 0
  return Math.round(
    (data.value.stats.abnormal_count / data.value.data_points.length) * 100
  )
})

const rangeLabel = computed(() => ({
  week: '最近 7 天',
  month: '最近 30 天',
  year: '最近 1 年',
}[range.value]))
</script>

<template>
  <div class="page">
    <h1>血壓趨勢</h1>

    <!-- 切換長輩（綁 2 位以上才顯示）-->
    <ElderSwitcher />

    <!-- 期間切換 -->
    <div class="range-tabs">
      <button
        v-for="r in ['week', 'month', 'year']"
        :key="r"
        :class="{ active: range === r }"
        @click="range = r; load()"
      >
        {{ r === 'week' ? '週' : r === 'month' ? '月' : '年' }}
      </button>
    </div>

    <div v-if="loading" class="loading">載入中…</div>

    <div v-else-if="errorMsg" class="error">
      讀不到資料：{{ errorMsg }}
      <button @click="load" style="margin-top:8px">重試</button>
    </div>

    <template v-else-if="data">
      <!-- 統計卡（大字凸顯關鍵資訊）-->
      <div class="card stats-card">
        <div class="stats-header">
          <span class="label">{{ rangeLabel }}</span>
          <span class="record-count">{{ data.data_points?.length || 0 }} 筆紀錄</span>
        </div>
        <div class="stats-grid">
          <div class="stat">
            <div class="stat-value">{{ data.stats?.avg_sbp || '—' }} / {{ data.stats?.avg_dbp || '—' }}</div>
            <div class="stat-label">平均血壓 (mmHg)</div>
          </div>
          <div class="stat">
            <div class="stat-value">{{ data.stats?.max_sbp || '—' }}</div>
            <div class="stat-label">最高收縮壓</div>
          </div>
          <div class="stat" :class="{ warn: data.stats?.abnormal_count > 0 }">
            <div class="stat-value">{{ data.stats?.abnormal_count || 0 }}<span class="stat-tail">/{{ data.data_points?.length || 0 }}</span></div>
            <div class="stat-label">異常次數 ({{ abnormalRate }}%)</div>
          </div>
        </div>
      </div>

      <!-- 折線圖 -->
      <div class="card chart-card">
        <div v-if="!chartData" class="empty">
          這段期間沒有血壓紀錄
        </div>
        <div v-else class="chart-wrap">
          <Line :data="chartData" :options="chartOptions" />
        </div>
      </div>

      <!-- 判讀參考（讓家人看得懂）-->
      <div class="card reference-card">
        <div class="ref-title">📖 什麼算「偏高」？</div>
        <div class="ref-rows">
          <div class="ref-row"><span class="ref-tag ok">正常</span> &lt; 130 / 85</div>
          <div class="ref-row"><span class="ref-tag warn">偏高</span> ≥ 140 / 90</div>
          <div class="ref-row"><span class="ref-tag danger">很高</span> ≥ 180 / 110（請就醫）</div>
        </div>
        <div class="ref-note">參考：台灣衛福部 · 65 歲以上長者標準</div>
      </div>

      <!-- 底部按鈕列：回首頁 + 兩個 CTA（拇指區、UX 準則）-->
      <div class="cta-row">
        <button class="cta back-btn" @click="router.push('/')">← 回首頁</button>
        <button class="cta secondary" @click="router.push('/events')">
          🔔 追蹤事件
        </button>
        <button class="cta primary" @click="router.push('/reminders')">
          ⏰ 設提醒
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.page { padding: 16px; padding-bottom: 40px; }
h1 { margin: 4px 0 16px; font-size: 22px; }

/* 期間切換 */
.range-tabs {
  display: flex; gap: 6px; margin-bottom: 12px;
  background: white; padding: 4px; border-radius: 10px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.06);
}
.range-tabs button {
  flex: 1; background: transparent; color: var(--ink-soft);
  padding: 8px 0; font-size: 14px; border-radius: 8px;
  transition: background 0.15s, color 0.15s;
}
.range-tabs button.active {
  background: var(--brand); color: white; font-weight: 600;
}

/* 統計卡 */
.stats-card { background: var(--brand-soft); }
.stats-header {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 10px;
}
.record-count { font-size: 12px; color: var(--ink-soft); }
.stats-grid {
  display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px;
  text-align: center;
}
.stat-value {
  font-size: 20px; font-weight: 700; color: var(--brand); line-height: 1.2;
}
.stat.warn .stat-value { color: var(--warn); }
.stat-tail { font-size: 13px; font-weight: 400; color: var(--ink-soft); }
.stat-label { font-size: 11px; color: var(--ink-soft); margin-top: 4px; }

/* 圖表卡 — 扁一點省滑動 */
.chart-card { padding: 10px 8px 8px; }
.chart-wrap { height: 180px; position: relative; }
.empty {
  text-align: center; color: var(--ink-soft); padding: 40px 20px; font-size: 13px;
}

/* 判讀參考卡 — 收合起來的緊湊版 */
.reference-card {
  background: #fafbfc;
  border: 1px solid var(--line);
  padding: 10px 12px;
}
.ref-title { font-size: 12px; font-weight: 600; margin-bottom: 6px; color: var(--ink-soft); }
.ref-rows { display: flex; flex-wrap: wrap; gap: 6px 12px; }
.ref-row {
  font-size: 12px; color: var(--ink);
  display: flex; align-items: center; gap: 4px;
}
.ref-tag {
  display: inline-block; padding: 1px 6px; border-radius: 4px;
  font-size: 10px; font-weight: 500;
}
.ref-tag.ok { background: var(--brand-soft); color: var(--brand); }
.ref-tag.warn { background: #fff7ed; color: var(--warn); }
.ref-tag.danger { background: var(--danger-soft); color: var(--danger); }
.ref-note {
  margin-top: 4px; font-size: 10px; color: var(--ink-soft); font-style: italic;
}

/* CTA 按鈕列（工作坊 UX 準則：拇指區、下一步 CTA）*/
.cta-row {
  display: grid; grid-template-columns: auto 1fr 1fr; gap: 8px;
  margin-top: 6px;
}
.cta {
  padding: 12px 10px; font-size: 13px; font-weight: 500;
  border-radius: 10px; border: none;
  white-space: nowrap;
}
.cta.primary {
  background: var(--brand); color: white;
  box-shadow: 0 2px 6px rgba(47, 143, 111, 0.25);
}
.cta.secondary {
  background: white; color: var(--brand);
  border: 1px solid var(--brand-soft);
}
.cta.back-btn {
  background: white; color: var(--ink-soft);
  border: 1px solid var(--line);
  padding: 12px 12px;
}

/* 錯誤 */
.error {
  background: var(--danger-soft); color: var(--danger);
  padding: 12px; border-radius: 8px; font-size: 13px;
}
.loading { text-align: center; padding: 40px; color: var(--ink-soft); }
</style>
