/** Нормализация контактов из egrul.data и отдельной секции `contacts`. */

export interface ContactEntry {
  label: string
  value: string
  href?: string
  kind: 'phone' | 'email' | 'site' | 'other'
}

function asList(value: unknown): unknown[] {
  if (value === null || value === undefined || value === '') return []
  if (Array.isArray(value)) return value
  if (typeof value === 'object') {
    const nested = (value as Record<string, unknown>).items
      ?? (value as Record<string, unknown>).values
      ?? (value as Record<string, unknown>).list
    if (Array.isArray(nested)) return nested
  }
  return [value]
}

function scalar(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim()
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>
    for (const key of ['value', 'number', 'phone', 'email', 'site', 'url', 'address', 'text', 'name']) {
      if (obj[key] !== null && obj[key] !== undefined && String(obj[key]).trim()) {
        return String(obj[key]).trim()
      }
    }
  }
  return ''
}

export function contactHref(kind: ContactEntry['kind'], value: string): string | undefined {
  if (!value) return undefined
  if (kind === 'phone') return `tel:${value.replace(/[^\d+]/g, '')}`
  if (kind === 'email') return `mailto:${value}`
  if (kind === 'site') return /^https?:\/\//i.test(value) ? value : `https://${value}`
  return undefined
}

export function extractContacts(raw: unknown): ContactEntry[] {
  if (!raw || typeof raw !== 'object') return []
  const source = raw as Record<string, any>
  const root = source.contacts && typeof source.contacts === 'object' && !Array.isArray(source.contacts)
    ? source.contacts as Record<string, any>
    : source

  const out: ContactEntry[] = []
  const seen = new Set<string>()
  const push = (label: string, kind: ContactEntry['kind'], value: string) => {
    const text = value.trim()
    if (!text) return
    const key = `${kind}|${text.toLowerCase()}`
    if (seen.has(key)) return
    seen.add(key)
    out.push({ label, value: text, href: contactHref(kind, text), kind })
  }

  const phones = asList(root.phones ?? root.phone ?? root.telephones)
  for (const item of phones.slice(0, 6)) {
    push('Телефон', 'phone', scalar(typeof item === 'object' && item ? (item as any).value ?? (item as any).number ?? (item as any).phone ?? item : item))
  }

  const emailsRaw = root.emails ?? root.email
  for (const item of asList(emailsRaw).slice(0, 6)) {
    push('Email', 'email', scalar(typeof item === 'object' && item ? (item as any).value ?? (item as any).email ?? item : item))
  }

  const sitesRaw = root.sites ?? root.site ?? root.websites ?? root.website
  for (const item of asList(sitesRaw).slice(0, 6)) {
    push('Сайт', 'site', scalar(typeof item === 'object' && item ? (item as any).value ?? (item as any).url ?? (item as any).site ?? item : item))
  }

  const items = root.items ?? root.records ?? root.entries
  if (Array.isArray(items)) {
    for (const item of items.slice(0, 20)) {
      if (!item) continue
      if (typeof item === 'string') {
        push('Контакт', 'other', item)
        continue
      }
      if (typeof item !== 'object') continue
      const obj = item as Record<string, any>
      const kindRaw = String(obj.kind ?? obj.type ?? obj.channel ?? obj.label ?? '').toLowerCase()
      const value = scalar(obj.value ?? obj.number ?? obj.phone ?? obj.email ?? obj.site ?? obj.url ?? obj.text ?? obj.name)
      if (!value) continue
      if (/phone|тел/.test(kindRaw)) push('Телефон', 'phone', value)
      else if (/mail|почт/.test(kindRaw)) push('Email', 'email', value)
      else if (/site|web|сайт/.test(kindRaw)) push('Сайт', 'site', value)
      else push('Контакт', 'other', value)
    }
  }

  return out
}
