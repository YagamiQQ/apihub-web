# API Подсказки — ОКТМО

Поиск муниципальных образований по классификатору ОКТМО. Используется при формировании налоговых деклараций и платёжных поручений.

## Запрос

**Метод:** `POST /v1/suggest/oktmo`

**Заголовки:**

| Заголовок | Значение |
|-----------|----------|
| `Authorization` | `Bearer {api_key}` |
| `Content-Type` | `application/json` |

**Тело запроса:**

| Параметр | Тип | Обязательный | Описание |
|----------|-----|--------------|----------|
| `query` | string | да | Код ОКТМО или название муниципального образования |
| `count` | integer | нет | Количество результатов (по умолчанию 10, макс. 20) |

## Поля ответа

| Поле | Тип | Описание |
|------|-----|----------|
| `suggestions` | array | Список муниципальных образований |
| `suggestions[].value` | string | Название |
| `suggestions[].data.code` | string | Код ОКТМО |
| `suggestions[].data.name` | string | Полное наименование |
| `suggestions[].data.region` | string | Регион |
| `suggestions[].data.area` | string | Район |
| `suggestions[].data.city` | string | Город |

## Пример запроса

```bash
curl -X POST https://apihub.ru/v1/suggest/oktmo \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"query": "45000000", "count": 5}'
```

## Пример ответа

```json
{
  "suggestions": [
    {
      "value": "Москва",
      "data": {
        "code": "45000000",
        "name": "Муниципальные образования города Москвы",
        "region": "Москва",
        "area": null,
        "city": "Москва"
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
