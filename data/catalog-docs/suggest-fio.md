# API Подсказки — ФИО

Подсказки по фамилии, имени и отчеству. Помогает заполнять формы с именами, нормализует написание и определяет пол.

## Запрос

**Метод:** `POST /v1/suggest/fio`

**Заголовки:**

| Заголовок | Значение |
|-----------|----------|
| `Authorization` | `Bearer {api_key}` |
| `Content-Type` | `application/json` |

**Тело запроса:**

| Параметр | Тип | Обязательный | Описание |
|----------|-----|--------------|----------|
| `query` | string | да | Часть ФИО для поиска |
| `count` | integer | нет | Количество результатов (по умолчанию 10, макс. 20) |

## Поля ответа

| Поле | Тип | Описание |
|------|-----|----------|
| `suggestions` | array | Список вариантов |
| `suggestions[].value` | string | Полное ФИО |
| `suggestions[].data.surname` | string | Фамилия |
| `suggestions[].data.name` | string | Имя |
| `suggestions[].data.patronymic` | string | Отчество |
| `suggestions[].data.gender` | string | Пол (`MALE`, `FEMALE`, `UNKNOWN`) |

## Пример запроса

```bash
curl -X POST https://apihub.ru/v1/suggest/fio \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"query": "Ива", "count": 5}'
```

## Пример ответа

```json
{
  "suggestions": [
    {
      "value": "Иван",
      "data": {
        "surname": null,
        "name": "Иван",
        "patronymic": null,
        "gender": "MALE"
      }
    },
    {
      "value": "Иванов",
      "data": {
        "surname": "Иванов",
        "name": null,
        "patronymic": null,
        "gender": "MALE"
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
