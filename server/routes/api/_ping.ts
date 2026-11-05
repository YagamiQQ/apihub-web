// Тест: измеряем сколько Nuxt server сам по себе добавляет к ответу
// GET /api/_ping → {"pong": true, "ts": <timestamp>}
export default defineEventHandler(() => {
  return { pong: true, ts: Date.now() }
})
