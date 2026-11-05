export default defineEventHandler(async () => {
  const config = useRuntimeConfig()
  const gatewayBase = (config.gatewayBase as string) || 'http://localhost:8080'
  return await $fetch(`${gatewayBase}/api/v1/catalog`)
})
