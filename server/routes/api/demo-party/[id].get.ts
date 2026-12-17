import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Отдаёт демо-фикстуру из public/demo/party/<id>.json для SSR и клиента.
 * Нужен, чтобы страница карточки могла загрузить demo-ответ через внутренний
 * fetch на сервере (без собственного HTTP-origin) и тем же путём на клиенте.
 */
export default defineEventHandler(async (event) => {
  const id = String(getRouterParam(event, 'id') || '').replace(/\s/g, '')
  if (!/^\d{10,15}$/.test(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Некорректный идентификатор' })
  }

  const candidates = [
    join(process.cwd(), 'public'),
    join(process.cwd(), '.output', 'public'),
  ]
  for (const base of candidates) {
    try {
      const raw = await readFile(join(base, 'demo', 'party', `${id}.json`), 'utf8')
      const parsed = JSON.parse(raw)
      setResponseHeader(event, 'Content-Type', 'application/json; charset=utf-8')
      return parsed
    } catch {
      // пробуем следующий кандидат
    }
  }
  throw createError({ statusCode: 404, statusMessage: 'Демо-файл не найден' })
})
