<script setup lang="ts">
useHead({ title: 'Частые вопросы — APIHub' })

interface FaqGroup {
  title: string
  items: Array<{ q: string; a: string }>
}

const faqGroups: FaqGroup[] = [
  {
    title: 'Общее',
    items: [
      { q: 'С кем вы работаете?', a: 'Со всеми: физлица, ИП, ООО, иностранные юрлица. Для бизнеса — счёт и закрывающие документы; для физлиц — оплата картой и кассовый чек.' },
      { q: 'Какой формат ответа?', a: 'Стандартный JSON по REST API. Документация по каждому методу с примерами запроса и ответа на пяти языках.' },
      { q: 'Как попробовать перед оплатой?', a: 'На странице каждого продукта есть интерактивная форма — можно ввести данные и сразу увидеть JSON-ответ без регистрации.' },
    ],
  },
  {
    title: 'Оплата и документы',
    items: [
      { q: 'Какие способы оплаты?', a: 'Безналичный расчёт для юрлиц, карта для физлиц и ИП. Оплата по факту использования (pay-as-you-go) или подписка с фиксированной квотой.' },
      { q: 'Нужно ли подписывать договор?', a: 'Нет — регистрация на сайте автоматически означает акцепт публичной оферты. Бумажный экземпляр не нужен. NDA подписываем по запросу для крупных клиентов.' },
      { q: 'Где взять счёт и акт?', a: 'Счёт, акт, УПД доступны в личном кабинете в электронном виде. Бумажный оригинал с почтовой отправкой — 1 000 ₽ за документ.' },
    ],
  },
  {
    title: 'Технические',
    items: [
      { q: 'Можно ли кешировать ответы у себя?', a: 'Да, на любой срок. Мы сами кешируем повторные запросы до 60 минут — одинаковый запрос внутри этого окна не тарифицируется повторно.' },
      { q: 'Какие лимиты на запросы?', a: 'До 30 запросов в секунду и 60 новых соединений в минуту с одного IP. Сверх — код 429. Для больших объёмов — Корпоративный тариф.' },
      { q: 'Что если запрос не выполнился?', a: 'Неуспешные запросы (5xx, таймауты, ошибки источника) не списываются с баланса. Платите только за фактический результат.' },
    ],
  },
]

const openItems = ref<Set<string>>(new Set())

function toggle(key: string) {
  const next = new Set(openItems.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  openItems.value = next
}

function itemKey(groupTitle: string, idx: number) {
  return `${groupTitle}-${idx}`
}
</script>

<template>
  <section class="faq-page">
    <div class="container">
      <header class="faq-page__head">
        <h1>Частые вопросы</h1>
        <p>Если ответа нет здесь — напишите на <a href="mailto:support@apihub.ru">support@apihub.ru</a></p>
      </header>

      <div v-for="group in faqGroups" :key="group.title" class="faq-group">
        <h2 class="faq-group__title">{{ group.title }}</h2>
        <div class="faq__list">
          <div
            v-for="(it, idx) in group.items"
            :key="itemKey(group.title, idx)"
            class="faq__item"
          >
            <button
              class="faq__q"
              :aria-expanded="openItems.has(itemKey(group.title, idx))"
              @click="toggle(itemKey(group.title, idx))"
            >
              {{ it.q }}
              <svg
                class="faq__caret"
                :class="{ 'faq__caret--open': openItems.has(itemKey(group.title, idx)) }"
                viewBox="0 0 12 12"
                width="16"
                height="16"
                aria-hidden="true"
              >
                <path d="M2 4 L6 8 L10 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
            <Transition name="faq-expand">
              <div
                v-show="openItems.has(itemKey(group.title, idx))"
                class="faq__a"
              >
                {{ it.a }}
              </div>
            </Transition>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.faq-page {
  max-width: 820px;
  margin: 0 auto;
}

.faq-expand-enter-active,
.faq-expand-leave-active {
  transition: opacity 160ms ease, transform 160ms var(--ease-out);
  overflow: hidden;
}

.faq-expand-enter-from,
.faq-expand-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
