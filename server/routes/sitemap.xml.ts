export default defineEventHandler((event) => {
  const config = useRuntimeConfig()
  const origin = String(config.public.siteUrl || '').replace(/\/$/, '') || getRequestURL(event).origin
  const paths = ['/', '/companies', '/pricing', '/faq', '/legal', '/status']
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...paths.map(path => `  <url><loc>${origin}${path}</loc></url>`),
    '</urlset>',
  ].join('\n')
  setResponseHeader(event, 'Content-Type', 'application/xml; charset=UTF-8')
  return body
})
