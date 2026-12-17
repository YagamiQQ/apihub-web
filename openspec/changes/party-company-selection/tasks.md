# Tasks: party-company-selection (web)

- [x] 2.1 [web] Страница «Подбор компаний» `/companies`: поиск, вкладки Все/Юрлица/Физлица/ИП со счётчиками, сортировка, панель/дровер фильтров, активные чипы, сброс, «Показать ещё», URL sync, пусто/ошибка/скелетон, недоступные фильтры, наш дизайн; ссылка в AppHeader desktop/mobile и AppFooter.
- [x] 2.2 [web] API-интеграция `GET /api/v1/party/selection` с нормализацией snake/camel и fallback-аксессорами; локальный мок и фикстура для проверки.
- [x] 2.3 [web] Playwright-проверка: скриншоты 1440/1024/390, фильтры, вкладки, сортировка, пагинация, URL, пусто/ошибка, overflow 0, консоль 0, axe serious/critical 0; evidence в `openspec/changes/party-company-selection/evidence/`.
