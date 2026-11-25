// useApi.js — Bot backend 的 /liff/* + /api/sos/* API wrapper

const BASE = import.meta.env.VITE_API_BASE_URL || ''

async function request(path, { method = 'GET', body } = {}) {
  const url = `${BASE}${path}`
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    const err = new Error(`API ${res.status} at ${path}: ${text}`)
    err.status = res.status
    err.body = text
    throw err
  }
  return res.json()
}

export const api = {
  // 1. 家人首頁概覽
  getDashboard: (elderId) => request(`/liff/dashboard/${elderId}`),

  // 2. 血壓趨勢
  getBp: (elderId, range = 'week') => request(`/liff/bp/${elderId}?range=${range}`),

  // 3. 對話熱度月曆
  getChatHeatmap: (elderId, month) =>
    request(`/liff/chat-heatmap/${elderId}?month=${month}`),

  // 4. 某天的對話詳情
  getDayDetail: (elderId, date) => request(`/liff/day-detail/${elderId}/${date}`),

  // 5. 待處理事件清單
  getPendingEvents: (elderId) => request(`/liff/pending-events/${elderId}`),

  // 6. 標記事件已處理
  resolveEvent: (eventId, note) =>
    request(`/liff/pending-events/${eventId}/resolve`, {
      method: 'POST',
      body: { note },
    }),

  // 7. 提醒列表（month 選填）
  getReminders: (elderId, month) =>
    request(`/liff/reminders/${elderId}${month ? `?month=${month}` : ''}`),

  // 8. 新增提醒
  createReminder: (payload) =>
    request('/liff/reminders', { method: 'POST', body: payload }),

  // 8b. 更新提醒（PATCH，只送要改的欄位）
  updateReminder: (reminderId, patch) =>
    request(`/liff/reminders/${reminderId}`, { method: 'PATCH', body: patch }),

  // 8c. 刪除提醒
  deleteReminder: (reminderId) =>
    request(`/liff/reminders/${reminderId}`, { method: 'DELETE' }),

  // 9. 家人綁定內容（回 elders[] + subscriptions[]，讓家人切換 / 管理綁定）
  getFamilyContext: (lineUserId) =>
    request(`/liff/family-context?line_user_id=${encodeURIComponent(lineUserId)}`),

  // 10. 解綁指定 subscription
  deleteSubscription: (subId) =>
    request(`/liff/subscriptions/${subId}`, { method: 'DELETE' }),

  // 11. 依 line_user_id 反查當前使用者的 elder 身份
  //     回 { role: 'elder', elder_id, preferred_name, name }（本人是長輩）
  //     或 { role: 'family', elder_id: null, elders: [...], hint }（本人是家人，附綁定列表）
  //     或 404 { role: null, elder_id: null, hint }（尚未設定 role）
  //     SOS 專用：老人自己觸發 SOS 時要用這個拿正確的 elder_id，不走 family-context
  getMyElder: (lineUserId) =>
    request(`/liff/my-elder?line_user_id=${encodeURIComponent(lineUserId)}`),

  // SOS（走 /api 不是 /liff）
  triggerSos: (payload) =>
    request('/api/sos/trigger', { method: 'POST', body: payload }),
  cancelSos: (sosEventId) =>
    request('/api/sos/cancel', { method: 'POST', body: { sos_event_id: sosEventId } }),

  // 12. 常去醫院 CRUD
  //     每位 elder 最多 3 筆 hospital。schema:
  //       { id, elder_id, name*, address, phone, lat, lng, note, display_order 0-2, created_at }
  //     name 必填，其他全選填
  getHospitals: (elderId) => request(`/liff/hospitals/${elderId}`),

  // 12b. 新增一筆（elder 已達 3 筆回 409）
  addHospital: (elderId, hospital) =>
    request(`/liff/hospitals/${elderId}`, { method: 'POST', body: hospital }),

  // 12c. 編輯一筆（body 只傳要改的欄位，空字串 backend 會轉 null）
  updateHospital: (hospitalId, patch) =>
    request(`/liff/hospitals/${hospitalId}/edit`, { method: 'PATCH', body: patch }),

  // 12d. 刪除一筆
  deleteHospital: (hospitalId) =>
    request(`/liff/hospitals/${hospitalId}`, { method: 'DELETE' }),
}
