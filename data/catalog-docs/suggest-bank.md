# API Подсказки — Банк

Поиск банков и финансовых организаций по БИК, SWIFT-коду или названию. Возвращает реквизиты для автозаполнения платёжных реквизитов.

## Запрос

**Метод:** `POST /v1/suggest/bank`

**Заголовки:**

| Заголовок | Значение |
|-----------|----------|
| `Authorization` | `Bearer {api_key}` |
| `Content-Type` | `application/json` |

**Тело запроса:**

| Параметр | Тип | Обязательный | Описание |
|----------|-----|--------------|----------|
| `query` | string | да | БИК, SWIFT или название банка |
| `count` | integer | нет | Количество результатов (по умолчанию 10, макс. 20) |

## Поля ответа

| Поле | Тип | Описание |
|------|-----|----------|
| `suggestions` | array | Список найденных банков |
| `suggestions[].value` | string | Краткое название банка |
| `suggestions[].unrestricted_value` | string | Полное официальное название |
| `suggestions[].data.bic` | string | БИК |
| `suggestions[].data.swift` | string | SWIFT-код |
| `suggestions[].data.inn` | string | ИНН |
| `suggestions[].data.kpp` | string | КПП |
| `suggestions[].data.correspondent_account` | string | Корреспондентский счёт |
| `suggestions[].data.registration_number` | string | Номер лицензии ЦБ |
| `suggestions[].data.payment_city` | string | Город для платежей |
| `suggestions[].data.address.value` | string | Юридический адрес |

## Пример запроса

```bash
curl -X POST https://apihub.ru/v1/suggest/bank \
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
      "unrestricted_value": "ПУБЛИЧНОЕ АКЦИОНЕРНОЕ ОБЩЕСТВО «СБЕРБАНК РОССИЯ»",
      "data": {
        "bic": "044525225",
        "swift": "SABRRUMM",
        "inn": "7707083893",
        "kpp": "773601001",
        "correspondent_account": "30101810400000000225",
        "registration_number": "1481",
        "payment_city": "г Москва",
        "address": {
          "value": "117997, г Москва, ул Вавилова, д 19"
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
