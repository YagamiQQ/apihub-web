## Why

На живой карточке `/party/[id]` вкладка «Связи» пустая («Связей не найдено»), хотя в API `party-check` для PRO приходят секции `graph`, `links`, `affiliations`, `graph_risks` с узлами/рёбрами (учредитель, руководитель, адрес), а в БД есть `company_relations`. Веб ожидает ключ `relations`, которого в живом ответе API нет (он есть только в demo-фикстуре).

## What Changes

- Веб определяет ключи вкладки «Связи»: `relations` (demo), иначе `links`, `graph`, `affiliations`, `graph_risks`.
- `PartyReportSection` рендерит `PartyRelationsSection` для `links`/`relations`; для `graph`/`affiliations`/`graph_risks` — открытые данные или маски (`PartyMaskedFields`) как для locked-секций.
- Мета вкладки/сводки «Связи» учитывает живые секции.
