interface CatalogItem {
  slug: string
  name: string
  desc?: string
  logo?: string
  logoClass?: string
  endpoint?: string
  price?: string
}
interface CatalogGroup {
  id: string
  icon: string
  title: string
  items: CatalogItem[]
}
interface Catalog {
  groups: CatalogGroup[]
}

export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug') || ''
  const config = useRuntimeConfig()
  const gatewayBase = (config.gatewayBase as string) || 'http://localhost:8080'

  const catalog = await $fetch<Catalog>(`${gatewayBase}/api/v1/catalog`)
  let found: { group: CatalogGroup; item: CatalogItem } | null = null
  for (const g of catalog.groups) {
    const it = g.items.find(i => i.slug === slug)
    if (it) { found = { group: g, item: it }; break }
  }
  if (!found) throw createError({ statusCode: 404, statusMessage: 'API not found' })

  const { doc } = await $fetch<{ doc: string }>(`${gatewayBase}/api/v1/catalog/docs/${encodeURIComponent(slug)}`)

  return {
    ...found.item,
    group: { id: found.group.id, title: found.group.title, icon: found.group.icon },
    doc,
  }
})
