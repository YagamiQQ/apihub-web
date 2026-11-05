export interface CatalogItem {
  slug: string
  name: string
  desc: string
  logo: string
  logoClass: string
  endpoint: string
  price: string
  enabled?: boolean
  responseExample?: string
}
export interface CatalogGroup {
  id: string
  icon: string
  title: string
  sort: number
  items: CatalogItem[]
}
export interface Catalog { groups: CatalogGroup[] }

export function useCatalog() {
  const { data, refresh } = useFetch<Catalog>('/content/catalog', {
    key: 'catalog',
    default: () => ({ groups: [] }),
  })
  return { catalog: data, refresh }
}
