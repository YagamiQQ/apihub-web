<script setup lang="ts">
const sourceLinks = [
  { label: 'ЕГРЮЛ / ЕГРИП — ФНС', href: 'https://egrul.nalog.ru/' },
  { label: 'ГИР БО — Росстат / ФНС', href: 'https://bo.nalog.ru/' },
  { label: 'ЕИС закупки', href: 'https://zakupki.gov.ru/' },
  { label: 'Федресурс / ЕФРСБ', href: 'https://fedresurs.ru/' },
  { label: 'ФССП России', href: 'https://fssp.gov.ru/' },
  { label: 'ЕРП / ЕРКНМ — Генпрокуратура', href: 'https://proverki.gov.ru/' },
]

const year = new Date().getFullYear()
</script>

<template>
  <footer class="footer">
    <div class="container">
      <div class="footer__grid">
        <div class="footer__brand">
          <AppLogo />
          <p>
            ApiHub — проверка контрагентов по данным официальных реестров и открытых
            источников. JSON API без SDK, с указанием источника и даты у каждого факта.
          </p>
          <div class="footer__contacts">
            <a href="mailto:support@apihub.ru">support@apihub.ru</a>
            <a href="https://t.me/apihub_support" target="_blank" rel="noopener">Telegram @apihub_support</a>
            <span class="footer__hours">Пн–Пт 9:00–19:00 МСК</span>
          </div>
        </div>

        <div class="footer__col">
          <h2 class="footer__col-title">Сервис</h2>
          <NuxtLink to="/products/party-check">Проверка контрагента</NuxtLink>
          <NuxtLink to="/pricing">Тарифы</NuxtLink>
          <NuxtLink to="/docs/find-party">API/Документация</NuxtLink>
          <NuxtLink to="/faq">Вопросы и ответы</NuxtLink>
          <NuxtLink to="/monitoring">Мониторинг</NuxtLink>
        </div>

        <div class="footer__col">
          <h2 class="footer__col-title">Источники</h2>
          <a
            v-for="item in sourceLinks"
            :key="item.href"
            :href="item.href"
            target="_blank"
            rel="noopener noreferrer"
          >{{ item.label }}</a>
        </div>

        <div class="footer__col">
          <h2 class="footer__col-title">Документы</h2>
          <NuxtLink to="/legal#oferta">Публичная оферта</NuxtLink>
          <NuxtLink to="/legal#policy">Политика обработки ПД (152-ФЗ)</NuxtLink>
          <NuxtLink to="/legal#requisites">Реквизиты</NuxtLink>
          <NuxtLink to="/status">Статус сервиса</NuxtLink>
        </div>
      </div>

      <div class="footer__bottom">
        <p class="footer__disclaimer">
          Сайт не является официальным ресурсом государственных органов и не является
          официальной выпиской из ЕГРЮЛ/ЕГРИП. Сведения предоставляются «как есть» с
          указанием источника и даты; проверяйте актуальность данных в первоисточниках.
          Обработка персональных данных — в соответствии с 152-ФЗ.
        </p>
        <p>© {{ year }} ИП Бобков Б. · ИНН 0000000000 · ОГРНИП 000000000000000</p>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.footer__contacts {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 14px;
  font-size: 14px;
}

.footer__contacts a {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  color: var(--text-soft);
  overflow-wrap: anywhere;
}

.footer__contacts a:hover {
  color: var(--text);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.footer__contacts .footer__hours {
  color: var(--text-mute);
  font-size: 12px;
}
</style>
