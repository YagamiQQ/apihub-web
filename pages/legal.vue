<script setup lang="ts">
useHead({
  title: 'Правовая информация — ApiHub',
  meta: [
    { name: 'description', content: 'Публичная оферта и политика обработки персональных данных сервиса ApiHub.' },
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
        <a href="#requisites">Реквизиты</a>
      </nav>

      <section id="oferta" aria-labelledby="oferta-title">
        <h2 id="oferta-title">Публичная оферта</h2>
        <p>
          Утверждённая редакция оферты для сайта не опубликована. До её публикации
          платные услуги в боевом режиме не открываются; доступны бесплатные
          сведения и тестовый контур оплаты.
        </p>
        <p>
          Сервис показывает справочные сведения из открытых источников (ЕГРЮЛ,
          открытые наборы ФНС и Росстата) с указанием источника и даты среза.
          Сайт не является официальной выпиской из ЕГРЮЛ и не заменяет
          первоисточники. Внешний программный доступ и выдача клиентских ключей в этой
          версии не предоставляются.
        </p>
        <p>
          Стоимость и состав тарифов указаны в разделе «Тарифы». Заказ
          оформляется после сохранения платёжных реквизитов владельца и
          подтверждения состава; доступ к платному составу активируется только
          после подтверждения оплаты платёжным провайдером. Повторное нажатие
          не создаёт второй заказ. Отмена и возврат оформляются по обращению
          на support@apihub.ru с указанием номера заказа; возврат возможен по
          оплаченному заказу и подтверждается закрывающим документом.
        </p>
      </section>

      <section id="policy" aria-labelledby="policy-title">
        <h2 id="policy-title">Политика обработки персональных данных</h2>
        <p>
          Утверждённая редакция политики для сайта не опубликована. Ниже
          описано фактическое обращение с данными в текущей версии сайта.
        </p>
        <p>
          Для входа и работы личного кабинета обрабатываются email, пароль в
          виде хеша, сведения о подтверждении почты, баланс, заказы, платёжные
          реквизиты владельца и обращения. Пароли и платёжные реквизиты не
          сохраняются в общем браузерном хранилище между пользователями;
          реквизиты хранятся на сервере в области владельца. Cookies с токенами
          сессии используются только для входа и не передаются третьим лицам.
        </p>
        <p>
          Данные компаний берутся из открытых реестров и справочников; cookies
          и локальное хранилище используются для сессии и настроек интерфейса.
          Запросы на исправление данных компании подаются через форму
          «Исправить данные» в карточке или кабинете. Запросы на доступ,
          исправление и удаление персональных данных, а также отзыв согласия
          принимаются на <a href="mailto:support@apihub.ru">support@apihub.ru</a>;
          документы, подлежащие обязательному хранению, сохраняются в течение
          установленного срока.
        </p>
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
