# API Подсказки — Адрес

Автодополнение адресов из реестра ГАР/ФИАС. Возвращает нормализованные адреса с кодами ФИАС, КЛАДР, почтовым индексом и координатами.

## Запрос

**Метод:** `POST /v1/suggest/address`

**Заголовки:**

| Заголовок | Значение |
|-----------|----------|
| `Authorization` | `Bearer {api_key}` |
| `Content-Type` | `application/json` |

**Тело запроса:**

| Параметр | Тип | Обязательный | Описание |
|----------|-----|--------------|----------|
| `query` | string | да | Часть адреса для поиска |
| `count` | integer | нет | Количество результатов (по умолчанию 10, макс. 20) |

## Поля ответа

| Поле | Тип | Описание |
|------|-----|----------|
| `suggestions` | array | Список найденных адресов |
| `suggestions[].value` | string | Полный адрес строкой |
| `suggestions[].unrestricted_value` | string | Полный адрес с индексом и страной |
| `suggestions[].data.postal_code` | string | Почтовый индекс |
| `suggestions[].data.region` | string | Регион |
| `suggestions[].data.city` | string | Город |
| `suggestions[].data.street` | string | Улица |
| `suggestions[].data.house` | string | Номер дома |
| `suggestions[].data.flat` | string | Квартира |
| `suggestions[].data.fias_id` | string | Код ФИАС |
| `suggestions[].data.kladr_id` | string | Код КЛАДР |
| `suggestions[].data.geo_lat` | string | Широта |
| `suggestions[].data.geo_lon` | string | Долгота |

## Пример запроса

```bash
curl -X POST https://apihub.ru/v1/suggest/address \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"query": "Москва Вавилова", "count": 5}'
```

## Пример ответа

```json
{
  "suggestions": [
    {
      "value": "г Москва, ул Вавилова",
      "unrestricted_value": "117997, Россия, г Москва, ул Вавилова",
      "data": {
        "postal_code": "117997",
        "region": "Москва",
        "city": "Москва",
        "street": "Вавилова",
        "house": null,
        "flat": null,
        "fias_id": "6efb7f01-e61f-4f9f-895a-6f0f75e5c87e",
        "kladr_id": "77000000000338200",
        "geo_lat": "55.694787",
        "geo_lon": "37.572981"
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
