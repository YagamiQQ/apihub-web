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
      <div class="footer__top">
        <div class="footer__brand">
          <AppLogo />
          <p>
            ApiHub — проверка контрагентов по данным официальных реестров и
            открытых источников. JSON API без SDK, с указанием источника и даты
            у каждого факта.
          </p>
          <div class="footer__contacts">
            <a href="mailto:support@apihub.ru"><UIcon name="i-lucide-mail" aria-hidden="true" />support@apihub.ru</a>
            <a href="https://t.me/apihub_support" target="_blank" rel="noopener"><UIcon name="i-lucide-send" aria-hidden="true" />Telegram @apihub_support</a>
            <span class="footer__hours">Пн–Пт 9:00–19:00 МСК</span>
          </div>
        </div>

        <nav class="footer__col" aria-label="Сервис">
          <h3 class="footer__col-title">Сервис</h3>
          <NuxtLink to="/#ls-title">Проверка контрагента</NuxtLink>
          <NuxtLink to="/companies">Подбор компаний</NuxtLink>
          <NuxtLink to="/pricing">Тарифы</NuxtLink>
          <NuxtLink to="/docs/find-party">API/Документация</NuxtLink>
          <NuxtLink to="/faq">Вопросы и ответы</NuxtLink>
          <NuxtLink to="/monitoring">Мониторинг</NuxtLink>
        </nav>

        <div class="footer__col">
          <h3 class="footer__col-title">Источники</h3>
          <a
            v-for="item in sourceLinks"
            :key="item.href"
            :href="item.href"
            target="_blank"
            rel="noopener noreferrer"
          >{{ item.label }}</a>
        </div>

        <nav class="footer__col" aria-label="Документы">
          <h3 class="footer__col-title">Документы</h3>
          <NuxtLink to="/legal#oferta">Публичная оферта</NuxtLink>
          <NuxtLink to="/legal#policy">Политика обработки ПД (152-ФЗ)</NuxtLink>
          <NuxtLink to="/legal#requisites">Реквизиты</NuxtLink>
          <NuxtLink to="/status">Статус сервиса</NuxtLink>
        </nav>
      </div>

      <div class="footer__bottom">
        <p class="footer__disclaimer">
          Сайт не является официальным ресурсом государственных органов и не является
          официальной выпиской из ЕГРЮЛ/ЕГРИП. Сведения предоставляются «как есть» с
          указанием источника и даты; проверяйте актуальность данных в первоисточниках.
          Обработка персональных данных — в соответствии с 152-ФЗ.
        </p>
        <p class="footer__legal">© {{ year }} ApiHub · ИП Бобков Б.</p>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.footer {
  background: var(--bg-subtle);
  color: var(--text-soft);
  border-top: 3px solid var(--brand);
  padding: 52px 0 26px;
}
.footer__top {
  display: grid;
  grid-template-columns: 1.55fr 1fr 1.1fr 1fr;
  gap: 36px;
  padding-bottom: 30px;
  border-bottom: 1px solid var(--line);
}
.footer__brand :deep(.logo),
.footer__brand :deep(.logo__text) { color: white; }
.footer__brand :deep(.logo__mark) { color: var(--brand); }
.footer__brand p {
  margin-top: 14px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--text-soft);
  max-width: 34ch;
}
.footer__contacts {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 16px;
  font-size: 14px;
}
.footer__contacts a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  color: var(--brand);
  overflow-wrap: anywhere;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 3px;
  transition: text-decoration-color var(--dur-fast) ease, transform var(--dur-fast) var(--ease-out);
}
.footer__contacts a:hover { text-decoration-color: currentColor; transform: translateX(2px); }
.footer__contacts .footer__hours {
  color: var(--ink-secondary);
  font-family: var(--font-mono);
  font-size: 13px;
  letter-spacing: 0.02em;
  margin-top: 4px;
}
.footer__contacts a .iconify, .footer__contacts a :deep(svg) { width: 14px; height: 14px; color: var(--brand); }
.footer__col-title {
  margin: 0 14px 14px 0; display: inline-flex; align-items: center; gap: 6px;
  color: var(--brand);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
}
.footer__col a {
  display: flex;
  align-items: center;
  min-height: 30px;
  color: var(--text-soft);
  font-size: 14px;
  line-height: 1.4;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 3px;
  transition: color var(--dur-fast) ease, text-decoration-color var(--dur-fast) ease;
}
.footer__col a:hover { color: var(--brand); text-decoration-color: currentColor; }
.footer__bottom {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px 32px;
  padding-top: 22px;
}
.footer__disclaimer { margin: 0; max-width: 86ch; color: var(--text-mute); font-size: 12px; line-height: 1.65; }
.footer__legal { margin: 0; color: var(--text-mute); font-family: var(--font-mono); font-size: 11px; line-height: 1.6; }
@media (max-width: 1024px) { .footer__top { grid-template-columns: 1fr 1fr; } }
@media (max-width: 640px) {
  .footer { padding: 40px 0 24px; }
  .footer__top { grid-template-columns: 1fr; gap: 28px; }
  .footer__col a, .footer__contacts a { min-height: 44px; }
}
.footer { border-top: 1px solid var(--desk-line); }
.footer__top .footer__col-title { font: 500 13px/1.5 var(--font-mono); color: var(--desk-ink); letter-spacing: .06em; text-transform: uppercase; }
.footer .footer__bottom { border-top: 1px solid var(--desk-line); align-items: baseline; }
.footer__legal { font-variant-numeric: tabular-nums; }
.footer { background: var(--desk-ink); color: var(--ink-secondary); border: 0; padding: 48px 0 24px; }
.footer .footer__top .footer__col-title, .footer .footer__contacts a, .footer .footer__col a { color: white; }
.footer .footer__top .footer__col-title { color: var(--signal); }
.footer .footer__top :deep(.logo), .footer .footer__top :deep(.logo__mark) { color: var(--signal); }
.footer .footer__top :is(p,span:not(.logo__text,.logo__mark)), .footer .footer__bottom p { color: var(--ink-secondary); }
.footer .footer__bottom { border-color: var(--etch); }
.footer .footer__top a:hover { color: var(--signal); }
</style>
