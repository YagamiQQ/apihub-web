// Экспорт табличных разделов карточки в CSV, совместимый с Excel:
// UTF-8 BOM, разделитель «;», кавычки для значений с разделителями/переносами.
// Один файл — до 200 строк (как у Rusprofile: при большем объёме уточняйте фильтры).

export const SECTION_EXPORT_MAX_ROWS = 200

export interface SectionExportColumn {
  label: string
  key?: string
  get?: (row: Record<string, any>) => unknown
}

export function sectionCsvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  if (/[";\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

export function buildSectionCsv(
  columns: SectionExportColumn[],
  rows: Array<Record<string, any>>,
): string {
  const lines = [
    columns.map(column => sectionCsvCell(column.label)).join(';'),
    ...rows.map(row => columns.map((column) => {
      const value = column.get ? column.get(row) : column.key ? row[column.key] : ''
      return sectionCsvCell(value)
    }).join(';')),
  ]
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

export function sectionExportFilename(sectionId: string, companyId?: string | null): string {
  const safeSection = String(sectionId || 'section').replace(/[^a-z0-9_-]/gi, '-').toLowerCase()
  const safeCompany = String(companyId || '').replace(/[^0-9a-z_-]/gi, '').slice(0, 20)
  const date = new Date().toISOString().slice(0, 10)
  return ['apihub', safeSection, safeCompany, date].filter(Boolean).join('-') + '.csv'
}

export function downloadSectionCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
