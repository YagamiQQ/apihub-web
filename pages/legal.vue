<script setup lang="ts">
useHead({
  title: 'Правовая информация — ApiHub',
  meta: [
    { name: 'description', content: 'Статус публикации документов ApiHub и контакты для обращений.' },
  ],
})
</script>

<template>
  <div class="legal">
    <div class="container">
      <h1>Правовая информация</h1>
      <p class="legal__lead">
        Вопросы по документам, оплате и обработке данных:
        <a href="mailto:support@apihub.ru">support@apihub.ru</a>.
      </p>

      <nav class="legal__nav" aria-label="Документы">
        <a href="#oferta">Публичная оферта</a>
        <a href="#policy">Политика обработки персональных данных</a>
        <a href="#payment">Условия оплаты</a>
        <a href="#refund">Возврат</a>
        <a href="#corrections">Исправление данных</a>
        <a href="#requisites">Реквизиты</a>
      </nav>

      <section id="oferta" aria-labelledby="oferta-title">
        <h2 id="oferta-title">Публичная оферта</h2>
        <p>
          Утверждённая редакция оферты для сайта не опубликована.
        </p>
        <p>
          Сервис показывает справочные сведения из открытых источников (ЕГРЮЛ,
          открытые наборы ФНС и Росстата) с указанием источника и даты среза.
          Сайт не является официальной выпиской из ЕГРЮЛ и не заменяет
          первоисточники. Внешний программный доступ и выдача клиентских ключей в этой
          версии не предоставляются.
        </p>
      </section>

      <section id="policy" aria-labelledby="policy-title">
        <h2 id="policy-title">Политика обработки персональных данных</h2>
        <p>
          Утверждённая редакция политики для сайта не опубликована.
        </p>
        <p>
          По вопросам доступа к персональным данным, их исправления и удаления,
          а также отзыва согласия напишите на
          <a href="mailto:support@apihub.ru">support@apihub.ru</a>.
        </p>
      </section>

      <section id="payment" aria-labelledby="payment-title">
        <h2 id="payment-title">Условия оплаты</h2>
        <p>Утверждённые условия оплаты не опубликованы.</p>
      </section>

      <section id="refund" aria-labelledby="refund-title">
        <h2 id="refund-title">Возврат</h2>
        <p>Утверждённые условия возврата не опубликованы.</p>
      </section>

      <section id="corrections" aria-labelledby="corrections-title">
        <h2 id="corrections-title">Исправление данных</h2>
        <p>Утверждённый порядок исправления данных не опубликован.</p>
        <p>Сообщить об ошибке можно через форму «Исправить данные» в карточке компании.</p>
      </section>

      <section id="requisites" aria-labelledby="requisites-title">
        <h2 id="requisites-title">Реквизиты</h2>
        <p>
          Подтверждённые реквизиты владельца сервиса не опубликованы. Связь по
          вопросам работы сайта: <a href="mailto:support@apihub.ru">support@apihub.ru</a>,
          Telegram <a href="https://t.me/apihub_support" target="_blank" rel="noopener">@apihub_support</a>.
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.legal { padding: 56px 0 88px; }
.legal h1 { margin: 0 0 12px; font-size: 40px; font-weight: 800; letter-spacing: -0.02em; }
.legal__lead { max-width: 62ch; margin: 0 0 28px; font-size: 17px; line-height: 1.6; color: var(--text-soft); }
.legal__nav { display: flex; flex-wrap: wrap; gap: 18px; margin-bottom: 40px; padding-bottom: 20px; border-bottom: 1px solid var(--line); font-size: 14px; font-weight: 600; color: var(--brand); }
.legal__nav a { display: inline-flex; align-items: center; min-height: 24px; text-decoration: underline; text-underline-offset: 3px; }
.legal section { max-width: 760px; padding: 0; margin-bottom: 40px; }
.legal h2 { margin: 0 0 12px; font-size: 24px; font-weight: 700; }
.legal p { margin: 0 0 12px; font-size: 15px; line-height: 1.7; color: var(--text-soft); }
.legal a { display: inline-flex; align-items: center; min-height: 24px; color: var(--brand); text-decoration: underline; text-underline-offset: 2px; }
@media (max-width: 640px) {
  .legal { padding: 32px 0 56px; }
  .legal h1 { font-size: 30px; }
  .legal h2 { font-size: 21px; }
}
</style>
