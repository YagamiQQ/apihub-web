# Tasks — party-web-ux-fixes

- [ ] 1.1 Финансы: проекция finance_history.rawLines (2110/2120/2400/2410) →
  finance.years в utils/party-report.ts; вкладка «Финансы» рендерит все годы;
  fallback на top-level finance сохранён.
- [ ] 2.1 Словари: глобальный кэш (загружаются один раз на сессию), состав
  okopf/okfs/bik/okpo/okato/oktmo/okogu; убрать okved2/status_codes/gar;
  расшифровки ОКПО/ОКАТО/ОКТМО/ОКОГУ работают.
- [ ] 3.1 «Отслеживать изменения»: вызов monitoring API (контракт
  pages/monitoring.vue), состояния loading/auth/error/success; не ломать
  страницу /monitoring.
- [ ] 4.1 Главный поиск: «показать ещё» (limit до 50) + переход к полной
  выдаче /companies?q=…; счётчик «Найдено: N» согласован.
- [ ] 5.1 Карточка ИП: ветвление INDIVIDUAL (ФИО, ОГРНИП, без КПП/УК),
  тексты валидации 10/12 ИНН, 13/15 ОГРН.
- [ ] 6.1 Сборка (npm run build), точечные тесты, браузерная проверка
  карточки ЮЛ/ИП/финансы/словари/подписка; evidence.
- [ ] 6.2 `openspec validate party-web-ux-fixes`.