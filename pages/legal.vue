<script setup lang="ts">
useHead({
  title: 'Правовая информация — APIHub',
  meta: [
    { name: 'description', content: 'Публичная оферта и политика обработки персональных данных сервиса APIHub.' },
  ],
})
</script>

<template>
  <div class="legal">
    <div class="container">
      <h1>Правовая информация</h1>
      <p class="legal__lead">
        Документы, которые регулируют использование APIHub. Актуальная редакция
        предоставляется по запросу — напишите на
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
          Оферта описывает условия предоставления доступа к API подсказок и проверки
          контрагентов: порядок регистрации, выдачи ключа, тарификации запросов,
          ограничения бесплатного лимита и порядок расторжения.
        </p>
        <p>
          Используя API, вы принимаете условия действующей редакции. Полный текст
          действующей редакции выдаётся по запросу на
          <a href="mailto:support@apihub.ru">support@apihub.ru</a>.
        </p>
      </section>

      <section id="policy" aria-labelledby="policy-title">
        <h2 id="policy-title">Политика обработки персональных данных</h2>
        <p>
          Сервис обрабатывает данные учётной записи (email, платёжные реквизиты)
          для предоставления доступа и биллинга. Содержание запросов к API не
          используется для обучения моделей и не передаётся третьим лицам, кроме
          случаев, предусмотренных законом.
        </p>
        <p>
          Запросы на удаление данных и вопросы об обработке принимаются на
          <a href="mailto:support@apihub.ru">support@apihub.ru</a>.
        </p>
      </section>

      <section id="requisites" aria-labelledby="requisites-title">
        <h2 id="requisites-title">Реквизиты</h2>
        <dl class="legal__requisites">
          <div>
            <dt>Оператор</dt>
            <dd>ИП Бобков Б.</dd>
          </div>
          <div>
            <dt>ИНН</dt>
            <dd>0000000000</dd>
          </div>
          <div>
            <dt>ОГРНИП</dt>
            <dd>000000000000000</dd>
          </div>
          <div>
            <dt>Почта</dt>
            <dd><a href="mailto:support@apihub.ru">support@apihub.ru</a></dd>
          </div>
          <div>
            <dt>Поддержка</dt>
            <dd><a href="https://t.me/apihub_support" target="_blank" rel="noopener">@apihub_support</a></dd>
          </div>
        </dl>
      </section>
    </div>
  </div>
</template>

<style scoped>
.legal {
  padding: 56px 0 88px;
}

.legal h1 {
  margin: 0 0 12px;
  font-size: 40px;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.legal__lead {
  max-width: 62ch;
  margin: 0 0 28px;
  font-size: 17px;
  line-height: 1.6;
  color: var(--text-soft);
}

.legal__nav {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  margin-bottom: 40px;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--line);
  font-size: 14px;
  font-weight: 600;
  color: var(--brand);
}

.legal__nav a { text-decoration: underline; text-underline-offset: 3px; }

.legal section {
  max-width: 760px;
  padding: 0;
  margin-bottom: 40px;
}

.legal h2 {
  margin: 0 0 12px;
  font-size: 24px;
  font-weight: 700;
}

.legal p {
  margin: 0 0 12px;
  font-size: 15px;
  line-height: 1.7;
  color: var(--text-soft);
}

.legal a { color: var(--brand); text-decoration: underline; text-underline-offset: 2px; }

.legal__requisites {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px 24px;
  margin: 8px 0 0;
}

.legal__requisites dt {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-mute);
}

.legal__requisites dd {
  margin: 4px 0 0;
  font-size: 15px;
  color: var(--text);
}
</style>
