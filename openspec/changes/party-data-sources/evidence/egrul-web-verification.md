# 6.12 web: PartyEgrulSection — полный рендер полей ЕГРЮЛ (2026-12-17)

Ветка: `party-egrul-all-fields-web` (apihub-web). Контейнеры не затрагивались;
проверка выполнена локально: mock `scripts/party-mock.mjs` (порт 4011, обновлённая
PRO-фикстура `fixtures/party-site-reorg/check/7017097811.json`) + собранный
Nuxt-сервер (`.output/server/index.mjs`, порт 3006).

## Что изменено

- `components/PartyEgrulSection.vue` переработан: секции-плитки с иконками,
  сетка 2 колонки на десктопе / 1 на мобильном, карточки сущностей, раскрытие
  длинных списков («Показать все (N)» / «Свернуть»).
- `utils/egrul-view.ts`: нормализация `egrul.data` с поддержкой camelCase и
  snake_case/старых алиасов (`shortName`/`fullName`/`englishName`, `dateReg`/
  `registration_date`, `charterCapital`/`capital`, `okvedText`/`okved_name`,
  `additionalOkved`, `registrationAuthority`/`currentTaxAuthority`/`СвУчетНО`,
  `pfrRegistration`/`fssRegistration`, `managingOrganization`,
  `shareholderRegistryHolder`/`holderRegistry`, `llcShares`, `charterType`,
  `corporateAgreement`, `powers`, `reorganization`/`liquidation`/`status`,
  `managers`/`manager`, `founders`, `licenses`, `branches`/`representatives`,
  `predecessors`/`successors`, `contacts`, `history`, `name_history`/
  `address_history`/`manager_history`). Выводятся только присутствующие поля;
  объекты никогда не рендерятся как `[object Object]`.
- `fixtures/party-site-reorg/check/7017097811.json`: в `egrul.data` добавлены
  репрезентативные новые поля/сущности (статус, наименования, ОКВЭД + 12
  доп. ОКВЭД, УК/устав/корпдоговор/полномочия/управляющая/держатель/доли,
  коды статистики, налоговые органы, ПФР/ФСС, 3 руководителя с флагами,
  5 учредителей всех типов, 5 лицензий, филиалы/представительство,
  правопредшественник/правопреемник, контакты, 14 записей истории).
  Старые ключи сохранены для совместимости с другими вкладками.

## Проверка

- `npm run build` — успешно.
- `npm run validate:party-fixtures` — успешно.
- Playwright (`/party/7017097811?tab=requisites`, PRO, полный `egrul.data`):

| Вьюпорт | Секции | `[object Object]` / null | Console errors | Overflow | axe serious/critical | «Показать все» |
|---|---|---|---|---|---|---|
| 1440×900 | 15 | нет | 0 | нет (`scrollWidth=1440`) | 0 | 12/5/5/5/14 раскрываются |
| 1024×900 | 15 | нет | 0 | нет (`scrollWidth=1024`) | 0 | 12/5/5/5/14 раскрываются |
| 390×844 | 15 | нет | 0 | нет (`scrollWidth=390`) | 0 | 12/5/5/5/14 раскрываются |

- Проверены fallback/совместимость: старый фикстурный отчёт `7017098759`
  (`snake_case` ключи) рендерится без ошибок; demo-карточка `?demo=1` с
  locked-секцией по-прежнему показывает 13 публичных и 13 маскированных полей
  (`PartyMaskedFields`), без ошибок консоли.
- Скриншоты: `egrul-desktop-1440.png`, `egrul-tablet-1024.png`,
  `egrul-mobile-390.png`.
