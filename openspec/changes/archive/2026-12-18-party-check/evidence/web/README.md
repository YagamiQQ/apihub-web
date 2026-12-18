# Evidence: party-check (web)

Дата: 2026-12-13. Ветка `party/check`, репозиторий `apihub-web`.

## Проверки

| Проверка | Команда | Результат |
|---|---|---|
| Сборка | `npm run build` | exit 0, build complete |
| Typecheck | `npx nuxi typecheck` | недоступен в репозитории: нет `tsconfig.json`/`vue-tsc`; сборка Nuxt прошла |
| Скриншоты | `WIDTHS=1440 node scripts/design/screenshots.mjs ...?demo=...` | 3 состояния, `scrollWidth = 1440` |
| Доступность | `WIDTH=1440 node scripts/design/a11y.mjs ...?demo=...` | 0 нарушений, 0 serious/critical в 3 состояниях |

## Состояния

Скриншоты сняты на production-сборке (`node .output/server/index.mjs`,
порт 3101) через `?demo=clean|medium|high`:

- `party-check-clean-1440.png` — низкий риск, все секции заполнены;
- `party-check-medium-1440.png` — средний риск, `REVENUE_DROP` и `LOSS` с evidence;
- `party-check-high-1440.png` — высокий риск, `TAX_DEBT` и
  `NO_FINANCIAL_REPORTING`; пустые финансы и численность показаны как
  «нет данных». `NO_HEADCOUNT` в high-демо отсутствует: при
  `headcount.available=false` и `sources.sshr.matched=false` риск не создаётся.
- В clean/medium `status.active=null`: MVP не заявляет статус ЕГРЮЛ.
- `sources[]` во всех демо содержит 11 источников backend
  (`msp,bfo,paytax,snr,sshr,debtam,egrul,courts,fssp,bankruptcy,sanctions`).

`find-party-1440.png` — существующая карточка компании со ссылкой
«Проверить контрагента по ИНН».

axe-отчёты: `a11y/party-check-{clean,medium,high}-a11y-1440.json`.

## Замечания

- Демо-данные включаются только явным `?demo=...`; реальный запрос по
  ИНН/ОГРН при 400/404/502 показывает ошибку, а не подменяется демо.
- Полнота данных и список источников отображаются из ответа; отсутствующие
  источники не считаются нулевыми значениями.
- Приёмка платформенного change — отдельный шаг координатора; здесь только
  результаты web-проверок.
