# API Подсказки — Метро

Поиск станций метро всех городов России. Полезно для сервисов доставки, агрегаторов недвижимости и геосервисов.

## Запрос

**Метод:** `POST /v1/suggest/metro`

**Заголовки:**

| Заголовок | Значение |
|-----------|----------|
| `Authorization` | `Bearer {api_key}` |
| `Content-Type` | `application/json` |

**Тело запроса:**

| Параметр | Тип | Обязательный | Описание |
|----------|-----|--------------|----------|
| `query` | string | да | Название станции (или часть) |
| `count` | integer | нет | Количество результатов (по умолчанию 10, макс. 20) |

## Поля ответа

| Поле | Тип | Описание |
|------|-----|----------|
| `suggestions` | array | Список станций |
| `suggestions[].value` | string | Название станции |
| `suggestions[].data.city` | string | Город |
| `suggestions[].data.line_name` | string | Название линии |
| `suggestions[].data.line_id` | string | ID линии |
| `suggestions[].data.color` | string | Цвет линии (HEX) |
| `suggestions[].data.geo_lat` | string | Широта |
| `suggestions[].data.geo_lon` | string | Долгота |

## Пример запроса

```bash
curl -X POST https://apihub.ru/v1/suggest/metro \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"query": "Арбат", "count": 5}'
```

## Пример ответа

```json
{
  "suggestions": [
    {
      "value": "Арбатская",
      "data": {
        "city": "Москва",
        "line_name": "Арбатско-Покровская линия",
        "line_id": "3",
        "color": "#0078BE",
        "geo_lat": "55.751918",
        "geo_lon": "37.592767"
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
