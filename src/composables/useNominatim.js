// useNominatim.js — OpenStreetMap Nominatim 醫療機構搜尋
//
// 2026-10-05 新增:給 HospitalPickerModal 用。免費、無 API key。
// 考量 Nominatim 的規矩:
//   - rate limit 1 req/sec:外層呼叫 search() 時要先 debounce,這個 composable 不做
//     debounce(由 Modal 控制 500ms 延遲更合理)
//   - User-Agent 瀏覽器不能設,但同時發 Referer,Nominatim 文件說兩者擇一即可
//   - 若之後被 ban,改走後端 proxy(對面 Bot 加一支 /api/geocode)
// 回傳格式只保留我們要存 DB 的欄位,其他 raw 原樣帶著方便 debug
import { ref } from 'vue'

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'

export function useNominatim() {
  const results = ref([])
  const loading = ref(false)
  const error = ref(null)
  let abortCtrl = null

  async function search(query) {
    // 空字串或太短 → 清空、不打 API
    const q = (query || '').trim()
    if (q.length < 2) {
      results.value = []
      error.value = null
      return
    }

    // 取消前一次還在跑的 fetch(user 又打新字時避免 race)
    if (abortCtrl) abortCtrl.abort()
    abortCtrl = new AbortController()

    loading.value = true
    error.value = null
    try {
      const params = new URLSearchParams({
        q,
        format: 'json',
        countrycodes: 'tw',          // 只搜台灣,避免同名醫院誤抓到國外
        limit: '10',
        addressdetails: '1',
        'accept-language': 'zh-TW,zh,en',
      })
      const res = await fetch(`${NOMINATIM_URL}?${params}`, {
        signal: abortCtrl.signal,
      })
      if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`)
      const data = await res.json()

      // 2026-10-06:關掉醫療機構過濾,先讓使用者測 OSM 原始回傳
      // (OSM Taiwan 醫療資料有 gap,過濾會把能用的結果也擋掉)
      // 之後若要恢復只讀醫療機構,把下面兩行改回 filter class=amenity + type in hospital/clinic/doctors
      results.value = data.map(normalize)
    } catch (e) {
      if (e.name === 'AbortError') return
      console.error('[Nominatim] search 失敗', e)
      error.value = e.message || '搜尋失敗'
      results.value = []
    } finally {
      loading.value = false
    }
  }

  function normalize(r) {
    // display_name 是逗號分隔的完整路徑(機構名, 區域, 城市, ...)
    // 第一段通常就是機構名;name 欄位 Nominatim 有時候回有時候沒有
    const parts = (r.display_name || '').split(',').map((s) => s.trim())
    const name = (r.name && r.name.trim()) || parts[0] || '未命名機構'
    // osm_id + osm_type 組成的穩定 ref;OSM API 慣例是 N123/W456/R789
    const typePrefix = (r.osm_type || '').charAt(0).toUpperCase() || 'N'
    return {
      name,
      address: r.display_name,
      lat: parseFloat(r.lat),
      lng: parseFloat(r.lon),
      osm_id: `${typePrefix}${r.osm_id}`,
      // raw 保留原始回應,之後 debug 或要抓更多欄位用
      raw: r,
    }
  }

  function clear() {
    results.value = []
    error.value = null
    loading.value = false
    if (abortCtrl) abortCtrl.abort()
  }

  return { results, loading, error, search, clear }
}
