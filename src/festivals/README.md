# Пакети фестивалів

Кожен `*.json` у цій теці — окрема подія. Апка підхоплює файл автоматично
(`import.meta.glob`), а тести перевіряють його через `validatePack` — зіпсований
пакет не пройде CI.

## Формат

```jsonc
{
  "meta": {
    "id": "bestsellerfest-2026",   // a-z, 0-9, «-»; під цим ключем лежать плани й групи на сервері — НЕ змінювати після запуску
    "title": "BestsellerFest",
    "edition": "2026",
    "city": "Львів",
    "venue": "!FESTrepublic",
    "timezone": "Europe/Kyiv",     // IANA; у ньому записані всі часи нижче
    "sourceUrl": "https://…",      // офіційна програма
    "dataAsOf": "2026-08-02",      // коли звіряли з джерелом
    "official": false,             // false → апка показує «неофіційний планувальник»
    "dayStart": "10:00",
    "dayEnd": "22:00",
    "featuredLabel": "ТОП-20",     // необов'язково: підпис бейджа для isFeatured
    "featuredTitle": "ТОП-20 BestsellerFest",
    "durations": {                 // як вивести кінець події, якщо джерело дає лише початок
      "capMin": 90,                // не довше, ніж
      "lastMin": 60,               // остання подія дня на сцені
      "fixedByStageType": { "autograph": 30 }
    }
  },
  "days":   [{ "id": "d1", "date": "2026-08-07", "label": "7 серпня", "weekday": "п'ятниця" }],
  "stages": [{ "id": "club", "name": "КЛУБ", "type": "stage" }],   // type: stage | autograph | fair
  "events": [{
    "id": "d1-club-1200",          // стабільний: до нього прив'язані оцінки користувачів
    "dayId": "d1", "stageId": "club",
    "start": "12:00",              // "end" — лише якщо відомий (для isBlock обов'язковий)
    "title": "…", "description": "…",
    "speakers": ["…"], "moderator": "…",
    "isFeatured": false, "isOnline": false, "isPaid": false,
    "isBlock": false,              // true → фоновий діапазон, не оцінюється
    "personSlugs": []              // посилання на people[].slug
  }],
  "people": [{ "slug": "artem-chekh", "name": "Артем Чех" }]   // + необов'язкові photo, books
}
```

## Правила

- **`meta.id` та `events[].id` — назавжди.** Якщо подію перенесли на інший час,
  змінюйте `start`, а не `id`: інакше оцінки користувачів «відклеяться».
- Пакет можна писати руками або генерувати скриптом — див.
  `scripts/festivals/bestsellerfest-2026.mjs` (`npm run data`).
- Перевірка: `npm test` (файл `src/festivals/packs.test.ts`).
