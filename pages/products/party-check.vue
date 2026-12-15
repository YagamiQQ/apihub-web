<script setup lang="ts">
// Единая форма проверки контрагента теперь живёт только на главной (`/#ls-title`).
// Старый URL оставлен для совместимости: без параметров ведёт к форме на главной,
// а прямые ссылки `?inn=`/`?ogrn=` — на каноническую страницу отчёта `/party/[id]`.
const route = useRoute()

const inn = String(route.query.inn ?? '').trim()
const ogrn = String(route.query.ogrn ?? '').trim()
const companyId = inn || ogrn

const target = companyId
  ? `/party/${encodeURIComponent(companyId)}`
  : '/#ls-title'

await navigateTo(target, { replace: true, redirectCode: 302 })
</script>

<template>
  <div />
</template>
