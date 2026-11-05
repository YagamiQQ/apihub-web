# API Подсказки — Компания

Поиск компаний и ИП по ИНН, ОГРН или названию. Возвращает краткую карточку с реквизитами для автодополнения форм.

## Запрос

**Метод:** `POST /v1/suggest/party`

**Заголовки:**

| Заголовок | Значение |
|-----------|----------|
| `Authorization` | `Bearer {api_key}` |
| `Content-Type` | `application/json` |

**Тело запроса:**

| Параметр | Тип | Обязательный | Описание |
|----------|-----|--------------|----------|
| `query` | string | да | ИНН, ОГРН или название компании |
| `count` | integer | нет | Количество результатов (по умолчанию 10, макс. 20) |

## Поля ответа

| Поле | Тип | Описание |
|------|-----|----------|
| `suggestions` | array | Список найденных компаний |
| `suggestions[].value` | string | Краткое название |
| `suggestions[].unrestricted_value` | string | Полное официальное название |
| `suggestions[].data.inn` | string | ИНН |
| `suggestions[].data.kpp` | string | КПП |
| `suggestions[].data.ogrn` | string | ОГРН |
| `suggestions[].data.okved` | string | Основной ОКВЭД |
| `suggestions[].data.status` | string | Статус (`ACTIVE`, `LIQUIDATED`) |
| `suggestions[].data.address.value` | string | Юридический адрес |
| `suggestions[].data.management.name` | string | ФИО руководителя |
| `suggestions[].data.management.post` | string | Должность руководителя |

## Пример запроса

```bash
curl -X POST https://apihub.ru/v1/suggest/party \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"query": "Сбербанк", "count": 5}'
```

## Пример ответа

```json
{
  "suggestions": [
    {
      "value": "ПАО «Сбербанк России»",
      "unrestricted_value": "ПУБЛИЧНОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО «СБЕРБАНК РОССИИ»",
      "data": {
        "inn": "7707083893",
        "kpp": "773601001",
        "ogrn": "1027700132195",
        "okved": "64.19",
        "status": "ACTIVE",
        "address": {
          "value": "117997, г Москва, ул Вавилова, д 19"
        },
        "management": {
          "name": "Греф Герман Оскарович",
          "post": "Президент, Председатель Правления"
        }
      }
    }
  ]
}
```

## Коды ошибок

| Код | Описание |
|-----|----------|
| `400` | Некорректный запрос (пустой `query`) |
| `401` | Отсутствует или недействителен `api_key` |
| `429` | Превышен лимит запросов |
