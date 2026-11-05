// Каталог и docs живут в БД gateway'я. Роуты /content/catalog/* проксируют туда.
// Этот файл оставлен только как место для общих типов — в рантайме не используется.

export interface CatalogItem {
  slug: string
  name: string
  desc: string
  logo: string
  logoClass: string
  endpoint: string
  price: string
}
export interface CatalogGroup {
  id: string
  icon: string
  title: string
  sort: number
  items: CatalogItem[]
}
export interface Catalog { groups: CatalogGroup[] }
