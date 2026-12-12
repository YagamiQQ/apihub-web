<template>
  <footer class="footer">
    <div class="container">
      <div class="footer__grid">
        <div class="footer__brand">
          <AppLogo />
          <p>JSON API к государственным реестрам и открытым источникам. Один ключ — все данные.</p>
          <div class="footer__social">
            <a href="https://t.me/apihub_support" class="footer__social-link" aria-label="Telegram" target="_blank" rel="noopener">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.562 8.248-1.97 9.289c-.145.658-.537.818-1.084.508l-3-2.21-1.447 1.394c-.16.16-.295.295-.605.295l.213-3.053 5.56-5.023c.242-.213-.054-.333-.373-.12l-6.871 4.326-2.962-.924c-.643-.204-.657-.643.136-.953l11.57-4.461c.537-.194 1.006.131.833.932z"/>
              </svg>
            </a>
          </div>
        </div>

        <div class="footer__col">
          <h2 class="footer__col-title">Продукты</h2>
          <NuxtLink to="/products/suggestions">Подсказки</NuxtLink>
          <NuxtLink to="/products/find-party">Компания по ИНН</NuxtLink>
          <NuxtLink to="/products/party-check">Проверка контрагента</NuxtLink>
          <NuxtLink to="/products/email-company">Компания по email</NuxtLink>
          <NuxtLink to="/pricing">Тарифы</NuxtLink>
        </div>

        <div class="footer__col">
          <h2 class="footer__col-title">Компания</h2>
          <NuxtLink to="/faq">Вопросы и ответы</NuxtLink>
          <NuxtLink to="/status">Статус сервиса</NuxtLink>
          <a href="mailto:support@apihub.ru">Контакты</a>
          <NuxtLink to="/legal#oferta">Публичная оферта</NuxtLink>
          <NuxtLink to="/legal#policy">Политика обработки ПД</NuxtLink>
        </div>

        <div class="footer__col">
          <h2 class="footer__col-title">Поддержка</h2>
          <a href="mailto:support@apihub.ru">support@apihub.ru</a>
          <a href="https://t.me/apihub_support" target="_blank" rel="noopener">@apihub_support</a>
          <p class="footer__hours">Пн–Пт 9:00–19:00 МСК</p>
        </div>
      </div>

      <div class="footer__bottom">
        <p class="footer__disclaimer">
          Сайт не является официальным ресурсом государственных органов. Сервис предоставляет удобный
          программный доступ к информации, находящейся в открытом доступе. Мы не храним содержание ваших запросов.
        </p>
        <p>© 2026 ИП Бобков Б. · ИНН 0000000000 · ОГРНИП 000000000000000</p>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.footer__social {
  display: flex;
  gap: 10px;
  margin-top: 16px;
}

.footer__social-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: #1e293b;
  color: #94a3b8;
  transition: background 150ms ease, color 150ms ease;
}

.footer__social-link:hover {
  background: #334155;
  color: #e2e8f0;
}
</style>
