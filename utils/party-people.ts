import { getSection, normalizeDisplayName, sectionState, type PartyCheck } from './party-report'

type Row = Record<string, any>

function decimal(value: unknown) {
  const text = String(value ?? '').trim().replace(',', '.')
  return /^\d+(?:\.\d+)?$/.test(text) && Number.isFinite(Number(text)) ? text : ''
}

function founder(row: Row) {
  const share = decimal(row.sharePercent ?? row.share_percent ?? row.share)
  const amount = decimal(row.shareAmount ?? row.share_amount)
  return {
    name: normalizeDisplayName(row.name || row.fio || row.short_name || row.person || row.company || 'Учредитель'),
    inn: String(row.inn || row.innfl || '—'),
    share: share ? `${share.replace('.', ',')}%` : '—',
    amount: amount ? `${new Intl.NumberFormat('ru-RU').format(Number(amount))} ₽` : '—',
  }
}

/** Одинаковый состав для счётчиков, сводки и таблицы. ФИО не идентифицирует человека. */
export function partyPeople(report: PartyCheck | null) {
  function data(key: string): Row | undefined {
    const section = getSection(report, key)
    if (sectionState(key, section) === 'has-data') return section?.data as Row
  }
  const egrul = data('egrul') || {}
  const relations = data('relations')
  const graph = data('links') || data('graph') || relations || {}
  const byId = new Map<string, Row>()
  for (const node of Array.isArray(graph.nodes) ? graph.nodes : []) {
    for (const id of [node?.id, node?.entityKey, node?.entity_key]) if (id) byId.set(String(id), node)
  }
  const root = Array.from(byId.values()).find(node =>
    (report?.inn && node.inn === report.inn) || (report?.ogrn && node.ogrn === report.ogrn))
  const linkedFounders = new Map<string, Row>()
  const linkedManagers = new Map<string, Row>()
  for (const edge of Array.isArray(graph.edges) ? graph.edges : []) {
    const type = String(edge?.type || edge?.edgeType || '').toUpperCase()
    if (!type.includes('FOUNDER') && !type.includes('MANAGER')) continue
    const evidence = edge.evidence || {}
    if (evidence.companyInn && report?.inn && String(evidence.companyInn) !== report.inn) continue
    const from = String(edge.from ?? edge.fromKey ?? '')
    const to = String(edge.to ?? edge.toKey ?? '')
    if (!from || !to || from === to) continue
    const a = byId.get(from)
    const b = byId.get(to)
    if (root && (a === root) === (b === root)) continue
    if (!root && (!report?.inn || String(evidence.companyInn) !== report.inn)) continue
    // FOUNDER_OF / MANAGER_OF направлены к организации, которой принадлежит запись.
    if (type.endsWith('_OF') && root && b !== root) continue
    const person = (root && a === root ? b : a) || {}
    const name = normalizeDisplayName(person.name || person.shortName || evidence.name)
    if (!name) continue
    const key = String(person.entityKey || person.entity_key || person.id || (root && a === root ? to : from))
    const inn = person.innfl || person.inn || evidence.innfl
    if (type.includes('FOUNDER')) {
      linkedFounders.set(key, { ...evidence, name, inn })
    } else {
      linkedManagers.set(key, { name, inn, position: evidence.role || evidence.roleType || 'Руководитель',
        since: edge.validFrom || edge.valid_from || evidence.date })
    }
  }
  const managers: Row[] = Array.isArray(egrul.managers) ? egrul.managers.filter((m: Row) => m?.name || m?.fio) : []
  if (!managers.length && (egrul.manager?.name || egrul.manager?.fio)) managers.push(egrul.manager)
  if (!managers.length) managers.push(...linkedManagers.values())
  let rows: Row[] = Array.isArray(egrul.founders) ? egrul.founders.filter(Boolean) : []
  if (!rows.length) rows = Array.from(linkedFounders.values())
  if (!rows.length && Array.isArray(relations?.items)) {
    rows = relations.items.filter((item: Row) => item && /учред|founder|owner|participant/i.test(
      [item.kind, item.role, item.basis, item.relation_type].join(' ')))
  }
  return { founders: rows.map(founder), managers }
}
