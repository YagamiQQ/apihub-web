# API Банкротство

Информация о процедурах банкротства из Единого федерального реестра сведений о банкротстве (ЕФРСБ). Проверка наличия действующих или завершённых процедур.

## Запрос

**Метод:** `GET /v1/bankrupt/{inn}`

**Заголовки:**

| Заголовок | Значение |
|-----------|----------|
| `Authorization` | `Bearer {api_key}` |

**Параметры пути:**

| Параметр | Тип | Обязательный | Описание |
|----------|-----|--------------|----------|
| `inn` | string | да | ИНН компании или ИП (10 или 12 цифр) |

## Поля ответа

| Поле | Тип | Описание |
|------|-----|----------|
| `inn` | string | ИНН |
| `is_bankrupt` | boolean | Есть ли активная процедура банкротства |
| `procedures` | array | Список процедур |
| `procedures[].case_number` | string | Номер дела в арбитражном суде |
| `procedures[].stage` | string | Стадия (`observation`, `rehabilitation`, `receivership`, `liquidation`) |
| `procedures[].start_date` | string | Дата начала процедуры (ISO 8601) |
| `procedures[].end_date` | string | Дата завершения (ISO 8601, `null` если активна) |
| `procedures[].arbitration_manager` | string | ФИО арбитражного управляющего |
| `procedures[].court` | string | Арбитражный суд |

## Пример запроса

```bash
curl https://apihub.ru/v1/bankrupt/7707083893 \
  -H "Authorization: Bearer YOUR_API_KEY"
```

## Пример ответа

```json
{
  "inn": "7707083893",
  "is_bankrupt": false,
  "procedures": []
}
```

## Пример ответа (с процедурой)

```json
{
  "inn": "0000000001",
  "is_bankrupt": true,
  "procedures": [
    {
      "case_number": "А40-123456/2024",
      "stage": "receivership",
      "start_date": "2024-03-15",
      "end_date": null,
      "arbitration_manager": "Иванов Иван Иванович",
      "court": "Арбитражный суд г. Москвы"
    }
  ]
}
```

## Коды ошибок

| Код | Описание |
|-----|----------|
| `400` | Некорректный формат ИНН |
| `401` | Отсутствует или недействителен `api_key` |
| `404` | Данные не найдены |
| `429` | Превышен лимит запросов |
