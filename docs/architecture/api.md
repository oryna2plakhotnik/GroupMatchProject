# REST API GroupMatch

## 1. Загальні домовленості

Базовий префікс: `/api/v1`.
Шляхи: lowercase-kebab-case.
JSON-поля: camelCase.
Enum: UPPER_SNAKE_CASE.

Формати:

- UUID v4;
- timestamps: RFC 3339, UTC;
- час заняття: HH:mm, локальний час навчального розкладу;
- day: 1..7, понеділок = 1;
- weeks: явний відсортований масив номерів тижнів;
- semester: AUTUMN, SPRING або SUMMER.

Розклад не переводиться в UTC.

Content-Type:

- application/json;
- multipart/form-data для файлів.

`Cache-Control: no-store`.

Для сесійних операцій:

`X-Session-ID: <UUID>`.

Для змін входу, підтверджень та запуску:

`If-Match: "input-<revision>"`.

Успішні відповіді:

`ETag: "input-<revision>"`.

### Поля

- відсутнє поле PATCH — не змінювати;
- null — явне невідоме значення тільки для nullable-поля;
- [] — порожня колекція, якщо дозволена;
- "" не є невідомим часом або назвою;
- false відрізняється від відсутнього поля.

Невідомі JSON-поля відхиляються.
PATCH застосовується цілком або не застосовується.

Нижче наведено типові структури контрактів.
Позначення UUID, Time, Week і timestamp не є рядковими значеннями прикладів.

### Успішна відповідь

```
{
  data: DTO,
  meta: {
    inputRevision: integer,
    expiresAt: timestamp
  }
}
```

Усі показані поля обов’язкові, якщо прямо не зазначено інше.

Секрет сесії повертається тільки при створенні.
У звичайних DTO і помилках його немає.

### Версія результату

AnalysisDetails використовує `schemaVersion: 2`.

Публічні поля:

- currentSelection;
- exampleKind;
- resultingSelection

у цій версії відсутні.

Внутрішній опорний набір не повертається як план користувача.
Умови окремих і пов’язаних замін передаються явно.

## 2. Сесія

### POST /sessions

Не потребує X-Session-ID або If-Match.

Body:

```
{
  semester: "AUTUMN" | "SPRING" | "SUMMER",
  weekCount?: integer
}
```

Валідація:

- weekCount: 1..30;
- відсутній weekCount означає стандартну тривалість семестру (див. «Кількість тижнів»).

Навчальний рік не передається й не зберігається.
ІНП охоплює навчальний рік, але аналізується один обраний семестр.

201:

```
{
  data: {
    sessionId: UUID,
    period: PeriodDTO
  },
  meta: {
    inputRevision: 0,
    expiresAt: timestamp
  }
}
```

Створення sessions і workspaces атомарне.

Повторний POST створює іншу сесію.
Автоматичного retry немає.

### Кількість тижнів

Стандартна тривалість семестру, яку backend застосовує, коли weekCount не передано:

| Семестр | Тижнів |
| --- | --- |
| AUTUMN | 14 |
| SPRING | 15 |
| SUMMER | 6 |

Стандартні значення визначає backend (шар domain). Frontend може показувати їх лише як підказку.
Збережене `weekCount` завжди є конкретним числом, а не ознакою «за замовчуванням».

`effectiveWeekCount` — похідне значення, яке backend обчислює під час читання й не зберігає:

```
effectiveWeekCount = max(weekCount, найбільший номер тижня серед усіх занять ефективного набору)
```

Заняття імпортованих розкладів розширюють `effectiveWeekCount` автоматично: документ є фактом.
Календар, перемикач тижнів і перевірка ручних занять використовують `effectiveWeekCount`.

Ручне заняття з тижнем, більшим за `effectiveWeekCount`, відхиляється:
422 VALIDATION_FAILED, `details[].code = OUT_OF_RANGE`, `path = /weeks/{index}`.
Ручний ввід не розширює семестр автоматично, щоб помилка набору не змінювала тривалість семестру.
Студент спочатку збільшує weekCount через `PATCH /session`.

Якщо `effectiveWeekCount > weekCount`, frontend показує повідомлення про розбіжність.
Розбіжність не є помилкою й не блокує роботу.

### PATCH /session

Змінює лише weekCount.

If-Match обов’язковий.

Body:

```
{
  weekCount: integer
}
```

Валідація: 1..30.

200 data:

```
{
  period: PeriodDTO,
  mutation: MutationDTO
}
```

Те саме значення — no-op: ревізія й результат не змінюються.
Фактична зміна збільшує inputRevision і скидає поточний результат.

Зменшення weekCount нижче номерів тижнів наявних занять допустиме:
`effectiveWeekCount` не опускається нижче цих номерів, і frontend це показує.

Семестр сесії не змінюється.
Для іншого семестру створюється нова сесія.

### GET /session

200 data:

```
{
  period: PeriodDTO,
  planListConfirmed: boolean,
  readiness: "EMPTY" | "FULL" | "PARTIAL",
  analysisState:
    "NOT_STARTED" |
    "NOT_CALCULATED" |
    "RUNNING" |
    "COMPLETED" |
    "TIMED_OUT" |
    "FAILED"
}
```

NOT_STARTED означає відсутність рядка analysis_results.

### Доступ

| Випадок | HTTP / code |
| --- | --- |
| Немає заголовка | 400 SESSION_REQUIRED |
| Некоректний UUID | 400 INVALID_SESSION_ID |
| Невідомий UUID | 404 SESSION_NOT_FOUND |
| Наявна прострочена сесія | 410 SESSION_EXPIRED |
| Чужий або невідомий ресурс | 404 RESOURCE_NOT_FOUND |

Після фізичного видалення простроченої сесії повертається SESSION_NOT_FOUND, оскільки запису вже немає.

Frontend обробляє SESSION_EXPIRED і SESSION_NOT_FOUND як неможливість відновити цей робочий простір.

### Продовження строку

Успішний користувацький 2xx-запит:

- фіксує активність;
- встановлює expiresAt = час активності + 7 днів.

Бізнес-результати без рішення й таймаут обчислення при HTTP 200 також є успішним зверненням.

4xx/5xx та health-check строк не продовжують.

Автоматичного polling для утримання сесії немає.

Перед доступом і перед commit перевіряється expiresAt.

### Захист

- HTTPS у розгорнутому сервісі;
- X-Session-ID вилучається з логів;
- ресурс перевіряється в межах поточної сесії;
- CORS дозволяє погоджені frontend-origin і потрібні заголовки;
- чужі ресурси не розкриваються.

## 3. Спільні DTO

Типи даних із `data-model.md` використовуються без зміни enum.

### PeriodDTO

```
{
  semester: "AUTUMN" | "SPRING" | "SUMMER",
  weekCount: integer,
  effectiveWeekCount: integer
}
```

weekCount — значення, задане студентом або стандартне.
effectiveWeekCount — похідне значення з розділу 2.

### FileDTO

```
{
  id: UUID,
  filename: string,
  sourceType: "INP" | "SCHEDULE",
  format: "PDF" | "XLSX" | "DOCX" | "OTHER",
  generation: integer,
  status: "PROCESSING" | "PROCESSED" | "PROCESSED_WITH_WARNINGS" | "FAILED",
  periodConfirmed: boolean,
  warnings: Warning[],
  error: ErrorObject | null
}
```

### ProvenanceDTO

```
{
  sources: [
    {
      fileId: UUID,
      generation: integer,
      sourceRecordId: UUID,
      location: string
    }
  ],
  addedManually: boolean,
  manuallyEditedFields: string[]
}
```

### DisciplineDTO

```
{
  id: UUID,
  name: string,
  type: "MANDATORY" | "ELECTIVE_PROFESSIONAL" | "ELECTIVE_FREE_CHOICE" | null,
  semester: "AUTUMN" | "SPRING" | "SUMMER" | null,
  status:
    "NEEDS_MATCHING_CONFIRMATION" |
    "NOT_FOUND_IN_SCHEDULE" |
    "NO_SCHEDULED_CLASSES" |
    "CONFIRMED",
  dataComplete: boolean,
  provenance: ProvenanceDTO
}
```

semester — ефективний семестр запису ІНП з урахуванням `disciplineSemesterEdits`.
null означає нерозпізнаний семестр (`DISCIPLINE_PERIOD_UNCONFIRMED`).
Для ручно відновленої дисципліни це семестр сесії.

dataComplete і readiness визначені в `domain-model.md` §3.5.

### GroupDTO

```
{
  id: UUID,
  disciplineId: UUID,
  name: string,
  displayName: string,
  status: "COMPLETE" | "UNCHECKED_MISSING_DATA",
  lessonIds: UUID[],
  provenance: ProvenanceDTO
}
```

`name` — назва групи з файлу чи введена вручну; за нею працюють рішення щодо дублів, перейменування й перевірка
унікальності (`GROUP_NAME_CONFLICT`). `displayName` — назва для показу в календарі, перетинах, списках і звіті.
Вона дорівнює `name`, а для груп тієї самої дисципліни з однаковою назвою (без урахування регістру) додає джерело:
`1 (Розклад 2)`; якщо така група обʼєднана з кількох файлів, `1 (Розклад 1, 2)`; для ручної `1 (додано вручну)`. Одинока (зокрема обʼєднана) група з унікальною назвою помітки не має. Помітка
обчислюється за поточним станом даних і не зберігається: після `MERGE_SAME`, перейменування чи заміни файлу вона
оновлюється. `displayName` лише для показу, у запитах не передається.

### CalendarPlacementDTO

```
{
  status: "PLACEABLE" | "UNPLACED",
  reasons: (
    "MAPPING_UNCONFIRMED" |
    "PERIOD_UNCONFIRMED" |
    "UNRESOLVED_MEMBERSHIP" |
    "UNRESOLVED_DUPLICATE" |
    "UNSUPPORTED_LESSON_MODEL" |
    "MISSING_DAY" |
    "MISSING_TIME" |
    "INVALID_TIME" |
    "MISSING_WEEKS" |
    "AMBIGUOUS_DATA"
  )[]
}
```

PLACEABLE:

- reasons = [];
- належність і період підтверджені;
- day, startTime, endTime і weeks відомі та коректні;
- weeks непорожній;
- немає невирішеної неоднозначності, яка перешкоджає розміщенню.

UNPLACED:

- reasons непорожній;
- заняття доступне в переліку уточнень;
- frontend не вигадує для нього координати або тижні.

Статус групи UNCHECKED_MISSING_DATA сам по собі не забороняє PLACEABLE для конкретного заняття з підтвердженими координатами.

calendarPlacement визначає backend.
Це не висновок про сумісність усієї групи.

### LessonDTO

```
{
  id: UUID,
  disciplineId: UUID,
  type: "LECTURE" | "PRACTICE" | null,
  groupIds: UUID[],
  day: integer | null,
  startTime: Time | null,
  endTime: Time | null,
  weeks: Week[] | null,
  room: string | null,
  teacher: string | null,
  calendarPlacement: CalendarPlacementDTO,
  provenance: ProvenanceDTO
}
```

LECTURE має один ID і groupIds усіх відповідних груп.

Одне заняття не дублюється як окрема подія для кожної групи.

### InputIssue

```
{
  code:
    "MISSING_SCHEDULE" |
    "MAPPING_UNCONFIRMED" |
    "INCOMPLETE_GROUP" |
    "PERIOD_UNCONFIRMED" |
    "DISCIPLINE_PERIOD_UNCONFIRMED" |
    "UNRESOLVED_DUPLICATE" |
    "UNSUPPORTED_LESSON_MODEL" |
    "UNRESOLVED_MEMBERSHIP",
  disciplineId: UUID | null,
  groupId: UUID | null,
  recordId: UUID | null,
  message: string
}
```

`INCOMPLETE_GROUP` створюється для групи зі статусом `UNCHECKED_MISSING_DATA`, крім груп дисципліни зі статусом `NO_SCHEDULED_CLASSES`: така дисципліна повна й не потребує вибору групи (`domain-model.md` §3.5).

`PERIOD_UNCONFIRMED` стосується невідомого періоду цілого файлу (`PeriodEvidence` розкладу) і вирішується через `periodConfirmations` у `POST /input/confirm` (`fileId` + `generation`).
Issue створюється одне на кожну зіставлену дисципліну, що має записи такого файлу: `disciplineId` заповнений, `groupId` і `recordId` — `null`; заняття цих записів `UNPLACED` з причиною `PERIOD_UNCONFIRMED`. Файл без зіставлених дисциплін issue не отримує, його видно через `FileDTO.warnings` і `periodConfirmed = false`. У MVP підтвердити період неможливо: Епік 2 приймає лише `periodConfirmations: []` (рішення Т1 від 24.11, `docs/epics/04-schedules-mapping.md` §14 п. 8).

`DISCIPLINE_PERIOD_UNCONFIRMED` — окремий код для дисципліни ІНП, чий рядок у `INPPayload` має `semester = null` (`data-model.md` §6.2): систему не вдалося однозначно зіставити цей рядок із жодним конкретним семестром річного ІНП. `disciplineId` обов’язковий; `recordId` вказує на вихідний рядок ІНП. Дисципліна з цим issue не вважається підтвердженим пунктом ІНП обраного семестру сесії, доки проблему не вирішено. Як і будь-який інший issue, вона блокує `readiness = FULL`. На відміну від інших issues, вона також блокує `planListConfirmed = true`: `POST /input/confirm` відхиляється, доки в переліку є дисципліна з `DISCIPLINE_PERIOD_UNCONFIRMED`. Інші issues підтвердження переліку не блокують: з ними можливий частковий аналіз (`VERIFIED_SUBSET`).

Вирішення не потребує окремого endpoint: студент переглядає перелік дисциплін і issues на кроці перевірки (US-06) і для кожної дисципліни з `DISCIPLINE_PERIOD_UNCONFIRMED` вказує її семестр через `PATCH /disciplines/{id}` (`semester`):

- семестр сесії — дисципліна залишається в переліку як підтверджений пункт ІНП цього семестру, issue знімається;
- інший семестр — дисципліна залишається в даних ІНП, але не входить до переліку й аналізу цієї сесії, issue знімається.

Сам факт підтвердженого зіставлення чи повних груп issue не прибирає. Дисципліна не вилучається з переліку автоматично.

### InputDTO

```
{
  period: PeriodDTO,
  planListConfirmed: boolean,
  readiness: "EMPTY" | "FULL" | "PARTIAL",
  files: FileDTO[],
  disciplines: DisciplineDTO[],
  groups: GroupDTO[],
  lessons: LessonDTO[],
  mappings: Mapping[],
  scheduleCourses: ScheduleCourseDTO[],
  mappingCandidates: [
    {
      disciplineId: UUID,
      courseRecordIds: UUID[],
      matchKind: "EXACT" | "APPROXIMATE"
    }
  ],
  unresolvedRecords: UnresolvedRecordDTO[],
  issues: InputIssue[]
}
```

ScheduleCourseDTO:

```
{
  id: UUID,
  fileId: UUID,
  name: string,
  location: string
}
```

`scheduleCourses` — курси з чинних знімків розкладів сесії (`SchedulePayload.courses`, `data-model.md` §6.3), зокрема ті, для яких немає кандидата зіставлення. `id` — це `courseRecordId`, на який посилаються `mappingCandidates[].courseRecordIds`, `Mapping` і `PUT /disciplines/{id}/mapping`. Назва показується студенту, щоб він бачив, яке саме зіставлення підтверджує (US-06, НП-8).

`matchKind`:

- `EXACT` — назва курсу й назва дисципліни збігаються після нормалізації: без урахування регістру, крайніх і повторних пробілів та варіантів апострофа;
- `APPROXIMATE` — інша подібність назв за детермінованим правилом `domain/`: назви розбито на слова (літери й цифри, без розділових знаків), кількість слів однакова, і кожна пара слів або рівна, або одне слово є префіксом іншого довжиною щонайменше 3 літери (лише для літерних слів; слова з цифрами збігаються точно). Порядок слів важливий. Приклади: «Англ. мова» ↔ «Англійська мова»; «веб-аналітики» ↔ «веб аналітики».

Жоден вид кандидата не підтверджує зіставлення автоматично.

Кандидатів формує `domain/matching.py` для дисциплін без підтвердженого зіставлення: один кандидат на пару (дисципліна, `matchKind`), `courseRecordIds` — усі курси цього виду без повторів. Курс, уже підтверджений для будь-якої дисципліни, не пропонується; курс, що підходить кільком дисциплінам, пропонується кожній.

UnresolvedRecordDTO:

```
{
  id: UUID,
  fileId: UUID,
  disciplineId: UUID | null,
  groupIds: UUID[],
  location: string,
  code: InputIssue.code,
  message: string
}
```

Пропозиція зіставлення не є підтвердженням.

InputDTO містить ефективні дані обраного семестру.
Групи не відфільтровуються за допустимістю або участю у внутрішньому опорному наборі.

Записи, які ще неможливо включити до канонічних занять, залишаються в unresolvedRecords та issues.

### MutationDTO

```
{
  changed: boolean,
  affectedEntityIds: UUID[],
  resultReset: boolean
}
```

При changed = true:

- inputRevision збільшується;
- resultReset = true, якщо поточний запис результату існував;
- його стан стає NOT_CALCULATED.

При no-op ревізія й результат не змінюються.

## 4. Каталог операцій

Усі операції, крім створення та health-check, потребують чинної сесії.

| Операція | Метод і шлях | Джерело | Успіх |
| --- | --- | --- | --- |
| Створення сесії | POST /sessions | US-02, ADR-0005 | 201 |
| Відновлення роботи | GET /session | ADR-0005 | 200 |
| Зміна кількості тижнів | PATCH /session | US-18 | 200 |
| Перевірка API і БД | GET /health | Walking Skeleton | 200, 503 |
| Додавання файлів | POST /files | US-04, US-05.1, US-09.1 | 200 |
| Наслідки заміни | GET /files/{id}/replacement-impact | US-05.2 | 200 |
| Заміна файлу | PUT /files/{id} | US-05.2 | 200 |
| Отримання входу й даних календаря | GET /input | US-06, US-18 | 200 |
| Підтвердження зіставлення | PUT /disciplines/{id}/mapping | US-06, US-08 | 200 |
| Тип або семестр дисципліни | PATCH /disciplines/{id} | US-06, US-08 | 200 |
| Відновлення пункту ІНП | POST /disciplines | US-09.2 | 201 |
| Відсутність планових занять | PUT /disciplines/{id}/attendance | US-06 | 200 |
| Додавання групи | POST /disciplines/{id}/groups | US-09.2 | 201 |
| Виправлення групи | PATCH /groups/{id} | US-08 | 200 |
| Видалення помилкової групи | DELETE /groups/{id} | US-08 | 200 |
| Додавання заняття | POST /disciplines/{id}/lessons | US-09.2 | 201 |
| Виправлення заняття | PATCH /lessons/{id} | US-08 | 200 |
| Видалення помилкового заняття | DELETE /lessons/{id} | US-08 | 200 |
| Рішення щодо дубля | PUT /input/duplicate-resolution | US-04, US-09.1 | 200 |
| Підтвердження групи | PUT /groups/{id}/confirmation | US-06 | 200 |
| Підтвердження переліку і періоду | POST /input/confirm | US-06 | 200 |
| Запуск або повторний запуск | POST /analysis | US-10, US-17, US-21–24 | 200 |
| Поточний запис аналізу | GET /analysis | ADR-0005 | 200 |
| HTML-експорт | Клієнтська операція | US-25 | — |

Окремого endpoint для перемикання тижня, фокуса на групі або отримання прикладу плану немає.

Типові помилки:

- усі сесійні операції: 400, 404, 410, 500;
- усі мутації та запуск: також 412 і 428;
- валідація полів: 422;
- конфлікт стану: 409;
- файли: додатково 413 і 415.

Відповідні машинні коди визначено в розділі 11.

## 5. Файли

### POST /files

Multipart:

- manifest: JSON-масив;
- file_<clientFileId>: бінарна частина.

manifest:

```
[
  {
    clientFileId: UUID,
    sourceType: "INP" | "SCHEDULE"
  }
]
```

If-Match обов’язковий.

Дозволено один ІНП та кілька розкладів у спільному запиті.
Ліміти визначено в `overview.md`.

Backend перевіряє:

- формат і контейнер;
- наявність текстового шару PDF;
- підтримуваний табличний шаблон;
- розмір і межі розпакування;
- кількість записів;
- відповідність семестру (для розкладів; ІНП охоплює навчальний рік і семестром сесії не відхиляється).

Сама назва або MIME не доводять підтримки.

Помилки поділяються на два рівні.

Помилки всього запиту (HTTP-помилка у форматі розділу 10; жоден файл пакета не зберігається):

- запит не є multipart: 415 UNSUPPORTED_MEDIA_TYPE;
- некоректний manifest, відсутня або зайва бінарна частина: 400 INVALID_MULTIPART;
- multipart-запит більший за ліміт або файлів більше за ліміт (`overview.md` §8): 413 PAYLOAD_TOO_LARGE;
- у manifest більше одного ІНП або ІНП уже є в сесії: 409 FILE_SLOT_EXISTS;
- немає вільних файлових слотів: 409 FILE_LIMIT_EXCEEDED;
- помилки сесії та ревізії: 400, 404, 410, 412, 428.

Помилки окремого файлу (лише у `FileDTO.error` при HTTP 200; інші файли пакета обробляються):

- UNSUPPORTED_FILE_FORMAT, PDF_TEXT_LAYER_MISSING, FILE_PARSE_FAILED, FILE_PERIOD_MISMATCH, IMPORT_LIMIT_EXCEEDED;
- файл більший за ліміт одного файлу: PAYLOAD_TOO_LARGE.

HTTP-статус у словнику (розділ 11) для кодів окремого файлу застосовується лише тоді, коли той самий код повертається як помилка запиту (`PUT /files/{id}`).

200 data:

```
{
  items: [
    {
      clientFileId: UUID,
      outcome: "CREATED",
      file: FileDTO
    }
    |
    {
      clientFileId: UUID,
      outcome: "ALREADY_PRESENT",
      existingFileId: UUID,
      warning: {
        code: "DUPLICATE_FILE",
        message: string
      }
    }
  ],
  inputChanged: boolean
}
```

Помилка окремого файлу міститься в FileDTO.error.
Вона не змінює успіх усього обробленого пакета на HTTP-помилку.

FAILED-файл не має частково активного payload.

Оригінали очищуються при успіху, попередженнях і помилках.

### Атомарність

Парсинг виконується поза транзакцією.

У короткій транзакції:

1. Повторно перевіряються сесія, If-Match, слоти й дублікати.
2. Зберігаються завершені результати файлів.
3. Якщо активні дані змінилися, ревізія збільшується один раз.
4. Скидається поточний результат.

Помилка транзакції не зберігає частину пакета.

Якщо всі нові файли FAILED або вже присутні:

- вхід не змінюється;
- результат не скидається.

Слот FAILED можна виправити заміною.

Повторний імпорт того самого активного файлу не дублює заняття.

### GET /files/{id}/replacement-impact

200 data:

```
{
  fileId: UUID,
  generation: integer,
  affectedEditCount: integer,
  affectedManualEntityIds: UUID[],
  affectedMappingDisciplineIds: UUID[],
  affectedDuplicateDecisionCount: integer
}
```

Операція нічого не змінює.

Залежними вважаються:

- для розкладу: правки й видалення його записів, а також правки заняття, що посилаються на його групи
  (`groupIds`); зіставлення його курсів; рішення щодо дублів його записів; ручні заняття, усі групи яких
  належать цьому файлу;
- для ІНП: правки типу й семестру його дисциплін, правки заняття з його дисципліною (`disciplineId`) або з його
  ручними групами; усі зіставлення його дисциплін; ручні групи й заняття його дисциплін.

`affectedEditCount` рахує правки й видалення разом. Заміна також прибирає службові записи, що посилаються лише на
замінюваний файл і не є правками студента: підтвердження періоду цього файлу (`periodConfirmations`) і позначки
«немає планових занять» дисциплін ІНП (їхні `id` після заміни ІНП недійсні). Вони не входять до відповіді; для
розкладу заміна ще скасовує підтвердження груп зачеплених дисциплін, а для ІНП — `planListConfirmed`.

### PUT /files/{id}

Multipart:

- file: один файл;
- expectedGeneration: integer;
- acceptDependentChangesLoss: "true" або "false".

If-Match обов’язковий.

sourceType слота не змінюється.

За залежних правок і false:

409 REPLACEMENT_CONFIRMATION_REQUIRED.

За іншого generation:

409 FILE_GENERATION_CONFLICT.

Невдалий кандидат:

- повертає ErrorObject з HTTP-статусом зі словника (розділ 11): 413 PAYLOAD_TOO_LARGE, 415 UNSUPPORTED_FILE_FORMAT, 422 PDF_TEXT_LAYER_MISSING / FILE_PARSE_FAILED / FILE_PERIOD_MISMATCH / IMPORT_LIMIT_EXCEEDED;
- не змінює чинний файл, generation, правки або результат.

Кандидат, чий вміст уже є серед розкладів сесії (включно з FAILED; сам файл, що замінюється, не враховується): 422 VALIDATION_FAILED з `details[]` `{ path: "/file", code: "INCONSISTENT_VALUE" }` і текстом «Цей файл уже додано.»; чинний файл, generation, правки та результат не змінюються. Це відповідає `ALREADY_PRESENT` у `POST /files`, але як помилка запиту. Помилка розбору кандидата має пріоритет над перевіркою дубля. Дубль визначається лише в межах сесії.

Успіх атомарно застосовує правила `data-model.md`.

200 data:

```
{
  file: FileDTO,
  removedDependentChanges: {
    editCount: integer,
    manualEntityIds: UUID[],
    mappingDisciplineIds: UUID[],
    duplicateDecisionCount: integer
  },
  mutation: MutationDTO
}
```

Автоматичного повторення завантаження або заміни після втрати відповіді немає.
Frontend спочатку отримує /input.

## 6. Зіставлення, редагування й підтвердження

Усі операції зміни розділу:

- потребують If-Match;
- перевіряють належність усіх ID сесії;
- атомарні;
- при фактичній зміні входу збільшують ревізію й скидають результат;
- при невдалій валідації нічого не змінюють.

### GET /input

Повертає InputDTO з узгодженою поточною inputRevision.

Операція не потребує If-Match.

Календар формується з усіх lessons, а не з одного вибору груп.
Навчальні тижні календаря — 1..`period.effectiveWeekCount`.


- PLACEABLE фільтруються тільки за обраним навчальним тижнем;
- UNPLACED показуються окремо з причинами;
- unresolvedRecords та issues залишаються доступними;
- групи не зникають через NOT_FEASIBLE або UNCHECKED.

До завершеного аналізу або після його очищення цей DTO дозволяє показувати загальний розклад, але не старі категорії й докази неминучості.

### PUT /disciplines/{id}/mapping

Body:

```
{
  courseRecordIds: UUID[]
}
```

Масив непорожній і без повторів.
Курс не може одночасно належати іншій дисципліні ІНП.

200 MutationDTO.
Конфлікт: 409 MAPPING_CONFLICT.
Повтор того самого значення — no-op.

Підтвердження зіставлення не підтверджує повноту груп.

### PATCH /disciplines/{id}

Body:

```
{
  type?: "MANDATORY" | "ELECTIVE_PROFESSIONAL" | "ELECTIVE_FREE_CHOICE",
  semester?: "AUTUMN" | "SPRING" | "SUMMER"
}
```

Patch непорожній.
Непередане поле не змінюється.
Значення `null` для `type` і `semester` не допускається: тіло `{ "semester": null }` відхиляється як 422 VALIDATION_FAILED.

200 MutationDTO.

type виправляє помилково розпізнаний тип.

semester задає або виправляє семестр запису ІНП.
Це шлях вирішення `DISCIPLINE_PERIOD_UNCONFIRMED`, а також виправлення помилково визначеного семестру, доки запис лишається в ефективному наборі сесії (після переведення в інший семестр запис недоступний, див. нижче).
Дисципліна входить до переліку, якщо її ефективний семестр збігається із семестром сесії.
Якщо студент задає інший семестр, дисципліна залишається в даних ІНП, але не входить до переліку й аналізу цієї сесії.

Операція змінює позначення запису, а не склад ІНП.
Дисципліна не видаляється.

Дисципліна шукається лише в ефективному наборі сесії, як і в решти операцій зрізу.
Якщо запис ІНП має інший семестр, ніж сесія, він не входить до ефективного набору й `PATCH` повертає 404 `RESOURCE_NOT_FOUND`.
Повернути такий запис через UI в MVP не можна, тому перед вибором семестру, відмінного від семестру сесії, інтерфейс показує підтвердження: дисципліна зникне з переліку цієї сесії.

Для дисципліни, відновленої через `POST /disciplines`, `type` змінюється, а `semester`, відмінний від семестру сесії, відхиляється:
422 VALIDATION_FAILED, `details[].code = INCONSISTENT_VALUE`, `path = /semester`.
Її семестр завжди дорівнює семестру сесії.

Зміна `semester` скидає planListConfirmed; зміна лише `type` — ні.

### POST /disciplines

Body:

```
{
  name: string,
  type: "MANDATORY" | "ELECTIVE_PROFESSIONAL" | "ELECTIVE_FREE_CHOICE" | null,
  confirmedPresentInInp: true
}
```

Семестр береться із сесії.
Створюється тільки відновлений пункт свого ІНП.

Назва перевіряється на сервері:

- пробіли нормалізуються так само, як у `normalize_group_name`;
- порожня після нормалізації — 422 VALIDATION_FAILED, `details[].code = REQUIRED`, `path = /name`;
- довша за 200 символів — 422 VALIDATION_FAILED, `details[].code = OUT_OF_RANGE`, `path = /name`;
- збіг без урахування регістру з дисципліною ефективного набору обраного семестру — 422 VALIDATION_FAILED, `details[].code = INCONSISTENT_VALUE`, `path = /name`: такий пункт не пропущений (US-09.2).

Дубль перевіряється лише серед дисциплін ефективного набору. Відомий наслідок MVP: якщо дисципліну ІНП переведено в інший семестр, її назва вже не дає дубліката, і можна створити ручну копію.

Нових кодів помилок немає.

201 data:

```
{
  disciplineId: UUID,
  mutation: MutationDTO
}
```

Скидає planListConfirmed.
Автоматичного retry немає.

### PUT /disciplines/{id}/attendance

Body:

```
{
  value: "REGULAR" | "NO_SCHEDULED_CLASSES"
}
```

200 MutationDTO.

NO_SCHEDULED_CLASSES встановлюється тільки явно.
Воно не видаляє дисципліну.

Повернення REGULAR знову вимагає даних груп.

### POST /disciplines/{id}/groups

Body:

```
{
  name: string
}
```

Назва непорожня, до 100 символів.
Дубль у межах ефективної дисципліни: 409 GROUP_NAME_CONFLICT.

Нова група спочатку UNCHECKED_MISSING_DATA.
Спільні лекції дисципліни вже належать їй.

201 data:

```
{
  groupId: UUID,
  mutation: MutationDTO
}
```

Автоматичного retry немає.

### PATCH /groups/{id}

Епік 8 (8.1–8.2): виправляються й видаляються ручні та імпортовані групи й заняття. Правка імпортованого запису
зберігається в `recordEdits`, видалення — в `suppressedRecords`; знімок джерела не змінюється (`data-model.md` §7).
Запис, якого немає в ефективному наборі сесії (чужий, невідомий, поза зіставленими курсами, уже видалений):
404 RESOURCE_NOT_FOUND (стосується `PATCH`/`DELETE` груп і занять).

Body:

```
{
  name: string
}
```

200 MutationDTO.

### DELETE /groups/{id}

Query:

- reason=PARSING_ERROR;
- confirm=true.

Немає підтвердження:

409 CORRECTION_CONFIRMATION_REQUIRED.

200 MutationDTO.

Операція видаляє помилковий запис з ефективного набору.
Спільні лекції не видаляються.

Залежні практичні включаються до підтверджених наслідків виправлення.
Практичне заняття, у якого після видалення не лишається груп, видаляється разом із групою.
Практичне з іншими групами лише втрачає цю групу.
Видалені заняття й сама група входять до `MutationDTO.affectedEntityIds`.

Повтор для відсутньої групи: 404 RESOURCE_NOT_FOUND.

### POST /disciplines/{id}/lessons

Body:

```
{
  type: "LECTURE" | "PRACTICE",
  groupIds: UUID[],
  day: integer,
  startTime: Time,
  endTime: Time,
  weeks: Week[],
  room: string | null,
  teacher: string | null
}
```

Для LECTURE groupIds = [].
Для PRACTICE groupIds непорожній і належить дисципліні.

Посилання на групу:

- groupId, якого немає в сесії (невідомий або чужий): 404 RESOURCE_NOT_FOUND (розділ 2, «Доступ»: чужий ресурс не розкривається);
- група існує в сесії, але належить іншій дисципліні: 422 VALIDATION_FAILED з `details[].code = INVALID_REFERENCE`.

weeks непорожній, без повторів, кожен тиждень у межах 1..`period.effectiveWeekCount`.
Тиждень поза межами: 422 VALIDATION_FAILED, `details[].code = OUT_OF_RANGE`, `path = /weeks/{index}`.
endTime > startTime.

201 data:

```
{
  lessonId: UUID,
  mutation: MutationDTO
}
```

Автоматичного retry немає.

### PATCH /lessons/{id}

Body: LessonPatch з `data-model.md`.

200 MutationDTO.

Перевіряється весь отриманий стан заняття, а не лише формат переданих полів.

Зміна спільної лекції стосується всіх її груп.

disciplineId:

- допускається лише для LECTURE; лекція стає обов’язковою для всіх груп нової дисципліни;
- нова дисципліна належить тій самій сесії;
- для PRACTICE або дисципліни іншої сесії: 422 VALIDATION_FAILED з `details[].code = INVALID_REFERENCE`.

room і teacher через PATCH не змінюються (`data-model.md`, LessonPatch).

Межа тижнів: `max(period.weekCount, найбільший тиждень інших занять ефективного набору,
найбільший тиждень вихідного імпортованого запису цього заняття)`.
Для ручного заняття власні тижні межу не розширюють.

Зміна складу або часу скасовує підтвердження зачеплених груп.

### DELETE /lessons/{id}

Query:

- reason=PARSING_ERROR;
- confirm=true.

200 MutationDTO.

Допускається видалення ручного й імпортованого запису.
Немає підтвердження: 409 CORRECTION_CONFIRMATION_REQUIRED, дані не змінюються; інший `reason`: 422 VALIDATION_FAILED.
Повтор для відсутнього заняття: 404.

### PUT /input/duplicate-resolution

Body: DuplicateDecision з `data-model.md`.

200 MutationDTO.

`MERGE_SAME` для груп обʼєднує записи в одну групу (рішення координаторки 03.12, #198; епік 4 §14 п. 24): в
ефективному вході лишається група з id першого за порядком запису, її `provenance.sources` містить усі файли, а заняття
всіх записів стають заняттями цієї групи. Практичні заняття з різних файлів зводяться в одне заняття з джерелами обох
файлів, лише якщо збігаються **всі** поля: групи, день, початок, кінець, тижні, аудиторія, викладач і стан підтвердження
періоду; будь-яка відмінність лишає обидва заняття, а заняття з невідомими днем, часом чи тижнями не зводяться.
Id поглиненого запису в `GET /input` більше немає, але його можна називати в `recordIds` наступного рішення (наприклад,
`KEEP_DISTINCT` повертає окремі групи). Підтвердження складу групи після рішення скасовується. Перейменування чи
видалення обʼєднаної групи й правка чи видалення зведеного заняття діють на всі записи-джерела. Збіг назви групи сам
собою не об’єднує записи.

Однакові **спільні лекції** з різних файлів зводяться в одну лекцію автоматично, без рішення студента, за тим самим
ключем (день, початок, кінець, тижні, аудиторія, викладач, стан періоду; групи не входять, бо лекція спільна); якщо
чимось відрізняються, лишаються окремими, а їхні перетини показує аналіз.

Зміна зіставлення (`PUT /disciplines/{id}/mapping`) скасовує підтвердження груп, склад занять чи джерел яких через
неї змінився (наприклад, з обʼєднаної групи прибрано файл або додано курс із новою лекцією); решта підтверджень
лишається. Такі групи входять до `MutationDTO.affectedEntityIds`.

`KEEP_DISTINCT` лишає записи окремими групами й знімає позначку `UNRESOLVED_DUPLICATE`. Якщо до цього записи були обʼєднані, ручні заняття, додані до обʼєднаної групи, потрапляють в усі колишні групи, а підтвердження цих груп скасовується. Для `recordType = "LESSON"`
рішення зберігається й валідується, але дублі занять не виявляються, тож ефекту немає.

Нове рішення замінює попередні того самого `recordType`, що перетинаються з ним за `recordIds`, тож суперечливі рішення
не зберігаються разом. Записи замінених рішень входять до `MutationDTO.affectedEntityIds`: якщо рішення охоплювало
більше записів, ніж нове, решта знову може стати `UNRESOLVED_DUPLICATE`. Рішення покриває лише названі записи.
Повтор того самого рішення для тієї самої множини записів — no-op (`changed = false`).
Для `GROUP` записи мають бути імпортованими групами однієї дисципліни з однаковою назвою з різних файлів (інакше
422 `INCONSISTENT_VALUE`); для `LESSON` рішення зберігається, але виявлення дублів занять не реалізовано
(епік 4 §14 п. 24), тож ефекту воно не має.

Суперечливі дані потребують уточнення.

### PUT /groups/{id}/confirmation

Body:

```
{
  confirmed: boolean
}
```

true підтверджує склад обов’язкових занять.

Сервер перевіряє:

- зіставлення;
- відомі день, час і тижні;
- коректність членства;
- відсутність невирішених дублів і непідтримуваних занять.

Група без жодного заняття підтвердженою бути не може.
Для дисципліни, відновленої вручну, та для групи, всі заняття якої додано вручну, перевірка зіставлення не застосовується: їхніх записів розкладу немає.

Прогалини: 409 GROUP_INCOMPLETE. `details[]` містить по одному елементу на кожну прогалину групи
(`path = /confirmed`, `message` — пояснення українською, без повторів), `details[].code` — один із:

- `NO_LESSONS` — у групі немає жодного заняття;
- `UNPLACED_LESSON` — є заняття (практичне чи спільна лекція) без відомих часу, тижнів чи підтвердженого періоду;
- `UNRESOLVED_DUPLICATE` — можливий дубль групи з іншого файлу;
- `UNRESOLVED_RECORD` — є нерозв’язані записи розкладу, що можуть стосуватися групи.

Ці коди визначає `domain/` (ті самі, що `INCOMPLETE_GROUP` у `issues`); клієнт показує їх як причини
й не виводить власних правил повноти. Порядок елементів сталий: як у переліку вище. Для масового підтвердження
клієнт збирає причини з відповідей 409 пропущених груп.

Накладка всередині групи сама собою не є прогалиною:
вона може бути відомим конфліктом і має потрапити в аналіз.

200 MutationDTO.
Те саме чинне підтвердження — no-op.

### POST /input/confirm

Body:

```
{
  confirmPlanList: true,
  periodConfirmations: [
    {
      fileId: UUID,
      generation: integer
    }
  ]
}
```

Підтверджує перелік дисциплін і невідомі періоди джерел.
Не підтверджує неповні групи автоматично.

Явно інший період підтвердити не можна.

Відмова — 422 `VALIDATION_FAILED` (`details[].code = INCONSISTENT_VALUE`):

- `readiness = EMPTY`;
- у переліку є дисципліна з `DISCIPLINE_PERIOD_UNCONFIRMED`.

Інші issues підтвердження не блокують.

planListConfirmed скидається, коли змінюється склад дисциплін обраного семестру: `POST /disciplines`, `PATCH /disciplines/{id}` зі зміною `semester`, заміна файлу ІНП. Зміни груп, занять, зіставлень, підтверджень груп і `attendance` його не скидають.

200 data:

```
{
  mutation: MutationDTO,
  readiness: "FULL" | "PARTIAL",
  includedDisciplineIds: UUID[],
  unaccountedDisciplineIds: UUID[],
  uncheckedGroupIds: UUID[],
  issues: InputIssue[]
}
```

`uncheckedGroupIds` не містить груп дисципліни зі статусом `NO_SCHEDULED_CLASSES` (`domain-model.md` §3.5, §4).

## 7. Виконання аналізу

### POST /analysis

Body:

```
{
  scope: "FULL" | "VERIFIED_SUBSET"
}
```

If-Match обов’язковий.

Передумови:

- чинна сесія;
- підтверджений перелік дисциплін;
- хоча б одна підтверджена дисципліна із COMPLETE-групою та заняттями;
- немає іншого чинного запуску.

Порядок перевірок, якщо порушено кілька умов: сесія й If-Match → `ANALYSIS_IN_PROGRESS` → `PLAN_LIST_NOT_CONFIRMED` → `INPUT_NOT_READY` → `INPUT_INCOMPLETE`. Повертається перша порушена.

Немає придатної основи:

409 INPUT_NOT_READY.

Перелік не підтверджено:

409 PLAN_LIST_NOT_CONFIRMED.

FULL вимагає повних даних усіх дисциплін і відомих груп.
Інакше: 409 INPUT_INCOMPLETE.

VERIFIED_SUBSET:

- включає COMPLETE-групи підтверджених дисциплін;
- зберігає видимість неповних груп;
- перелічує невраховані дисципліни;
- встановлює PARTIAL за наявності прогалин.

Якщо фактично всі дані повні, coverage = FULL навіть за scope = VERIFIED_SUBSET.

Вибір `scope` клієнтом (рішення Т1, 23.11): `FULL`, якщо `InputDTO.readiness = FULL`; інакше `VERIFIED_SUBSET` з текстом про часткове покриття. `INPUT_INCOMPLETE` за `FULL` лишається запасним шляхом (стан гонки або застарілий клієнт).

Область підбору не звужує каталог календаря.

### Початок

У короткій транзакції:

1. Заблокувати sessions.
2. Перевірити сесію та If-Match.
3. Перевірити відсутність активного запуску.
4. Отримати узгоджений вхід.
5. Створити або перезаписати поточний запис.
6. Встановити RUNNING, новий run_id та lease на 20 секунд.
7. Очистити попередні обчислені поля цього запису.

Передумови перевіряються до очищення результату.
Помилка передумов залишає чинний результат незмінним.

### Обчислення

- Перевірка календарних перетинів, пошук і категоризація виконуються поза транзакцією.
- Бюджет обчислювальної частини — 15 секунд.
- Використовується монотонний годинник.
- Перевірки deadline виконуються регулярно.
- Обчислення виконується в межах HTTP-запиту як синхронний цикл (ADR-0006); endpoint оголошується звичайною функцією `def`, тож FastAPI виконує його в пулі потоків, а не в event loop (ADR-0008).
- Зупинку забезпечують лише перевірки deadline усередині обходу; таймаут frontend, `AbortController`, `asyncio.wait_for` чи `asyncio.timeout` не вважаються зупинкою циклу.
- Холодний старт і мережа не входять у бюджет обчислення.
- Знаходження першої комбінації не завершує категоризацію.
- Календарні перетини перевіряються для всіх придатних до розміщення занять каталогу, а не лише для опорного набору.
- Перетини альтернатив однієї дисципліни відрізняються від конфліктів обов’язкових разом занять.
- Внутрішній опорний набір використовується тільки для перевірки залежностей.
- Умови окремих і пов’язаних замін формуються явно.
- Не потрібно матеріалізувати всі комбінації груп або повну матрицю пар занять.
- Якщо перевірки не завершено, результат не видається за COMPLETED.

### Завершення

У короткій транзакції:

1. Заблокувати sessions і поточний результат.
2. Перевірити чинність сесії.
3. Перевірити input_revision.
4. Перевірити run_id, RUNNING і чинний lease.
5. Записати COMPLETED або TIMED_OUT.
6. Очистити run_lease_until.
7. Повернути поточний AnalysisDTO без внутрішнього опорного набору.

Вхід змінився:

409 INPUT_CHANGED_DURING_ANALYSIS.

Старий запуск не записує дані.

Інший активний запуск:

409 ANALYSIS_IN_PROGRESS.

Власний lease сплив до «Завершення» (рішення Т1, 23.11; бюджет 15 с менший за lease 20 с, тож це випадок зависання):

- рядок ще `RUNNING` з тим самим `run_id` — атомарно записати FAILED з `error.code = ANALYSIS_INTERRUPTED` і повернути 500 `ANALYSIS_INTERRUPTED`;
- уже почато інший запуск (інший `run_id`) — 409 `ANALYSIS_IN_PROGRESS`;
- результат не записується в жодному разі (ADR-0010).

Умова атомарності: перехід у `FAILED` виконується одним умовним оновленням «лише якщо рядок усе ще `RUNNING` із цим `run_id`». Якщо його вже виконало інше звернення (`GET`/`POST`, що закриває прострочений запуск), друге оновлення не змінює жодного рядка, і відповідь визначається вже записаним станом без повторного запису.

Якщо lease завершився без термінального стану, наступне звернення (`POST /analysis`, `GET /analysis` або `GET /session`) атомарно переводить старий запуск у FAILED з кодом ANALYSIS_INTERRUPTED.

Новий запуск отримує новий run_id.
Старий процес після цього не може записати результат.

Технічна помилка після початку виконання встановлює FAILED з `error.code = INTERNAL_ERROR`; сам `POST /analysis` у цьому разі повертає HTTP 500 `INTERNAL_ERROR`. `GET /analysis` далі повертає запис зі станом FAILED.

Зміна входу під час виконання має пріоритет і залишає актуальний запис у NOT_CALCULATED.

### GET /analysis

200 data:

- null — до першого запуску;
- AnalysisDTO — для поточного запису.

NOT_CALCULATED є нормальним станом, а не HTTP-помилкою.

`meta.inputRevision` конверта завжди відображає поточну `Session.input_revision`. `AnalysisDTO.inputRevision` у `data` — редакція, для якої обчислено саме цей запис результату. Одразу після редагування, що очистило результат, `AnalysisDTO.inputRevision` дорівнює новій поточній редакції (запис перезаписано за НП-6), а `executionStatus = NOT_CALCULATED`: немає окремого проміжного стану, коли ці два значення різняться при чинному запису. Невідповідність між `meta.inputRevision` і `AnalysisDTO.inputRevision` можлива лише для вже завершеного (`COMPLETED`/`TIMED_OUT`/`FAILED`) запису, що не встиг оновитися до появи новішої редакції (гонка запитів) — такий запис також не вважається чинним для новішої редакції.

Рядок для іншої input_revision не повертається як чинний результат.

Результат старої JSON-схеми не повертається як версія 2.
Правила його інвалідації визначено в `data-model.md`.

## 8. AnalysisDTO

```
{
  id: UUID,
  inputRevision: integer,

  executionStatus:
    "NOT_CALCULATED" |
    "RUNNING" |
    "COMPLETED" |
    "TIMED_OUT" |
    "FAILED",

  coverage: "FULL" | "PARTIAL" | null,

  outcome:
    "COMPATIBLE_SELECTION_FOUND" |
    "NO_COMPATIBLE_SOLUTION" |
    "UNDETERMINED",

  classificationComplete: boolean,
  calculatedAt: timestamp | null,
  error: ErrorObject | null,

  details: AnalysisDetails | null
}
```

NOT_CALCULATED і RUNNING:

- details = null;
- calculatedAt = null;
- classificationComplete = false;
- outcome = UNDETERMINED.

FAILED:

- details = null;
- error != null.

TIMED_OUT:

- details може містити каталог і вже перевірені календарні перетини;
- остаточні категорії та кількості допустимих груп відсутні;
- linkedPackages = [];
- registrationGuide = [];
- classificationComplete = false;
- calculatedAt = null;
- outcome = COMPATIBLE_SELECTION_FOUND дозволений лише за вже доведеного існування набору;
- інакше outcome = UNDETERMINED;
- NO_COMPATIBLE_SOLUTION при TIMED_OUT не встановлюється;
- приклад комбінації не повертається.

COMPLETED:

- details обов’язковий;
- calculatedAt обов’язковий;
- classificationComplete = true;
- details.overlapOverviewComplete = true.

### AnalysisDetails

```
{
  schemaVersion: 2,
  period: PeriodDTO,

  scope: {
    includedDisciplineIds: UUID[],
    includedGroupIds: UUID[],
    unaccountedDisciplineIds: UUID[],
    uncheckedGroupIds: UUID[]
  },

  disciplineAnalysis: DisciplineAnalysis[],
  groupCategories: GroupAnalysis[],
  linkedPackages: ChangePackage[],

  catalog: {
    disciplines: DisciplineDTO[],
    groups: GroupDTO[],
    lessons: LessonDTO[],
    unresolvedRecords: UnresolvedRecordDTO[],
    issues: InputIssue[]
  },

  calendarOverlaps: CalendarOverlapDTO[],
  overlapOverviewComplete: boolean,

  forcedConflicts: ForcedConflict[],   // завжди є у відповіді; у збережених до 2026-12-02 результатах поля немає, backend читає його як []

  registrationGuide: RegistrationHint[],
  warnings: ResultWarning[]
}

ForcedConflict {
  disciplineId: UUID,
  groups: {
    groupId: UUID,
    overlapLessonIds: [UUID, UUID][]   // пари `CalendarOverlapDTO.lessonIds` цієї групи
  }[],
  proofScope: "FULL_PLAN" | "VERIFIED_SUBSET",
  explanation: string
}
```

### ForcedConflict — «неминучий за будь-якої групи»

Рішення Т1, 2026-12-02. Дисципліна має щонайменше дві повні групи, і кожна з них перетинається із заняттям, що входить до кожного повного вибору: спільна лекція іншої дисципліни, заняття її єдиної групи або фіксована лекція дисципліни без вибору групи чи без груп (`domain-model.md` §4, §9). Уникнути накладки заміною групи неможливо — можна лише обрати, з ким перетинатися.

- Пари з `groups[].overlapLessonIds` — реальні `CROSS_DISCIPLINE` перетини з `calendarOverlaps`; їхній `isInevitable` лишається `null` (кожну пару усувають заміною групи, але заміна створює інший перетин).
- Пара, обидва заняття якої входять до кожного вибору, сюди не входить: вона вже `isInevitable = true`.
- Блок формується лише за `outcome = NO_COMPATIBLE_SOLUTION` і завершеного огляду перетинів. Для TIMED_OUT масив порожній.
- `proofScope = FULL_PLAN` за `coverage = FULL`. За PARTIAL — `VERIFIED_SUBSET`, і лише якщо в самої дисципліни й у дисциплін занять-контексту немає неперевірених груп (неперевірена група могла б уникнути перетину); інакше блок не формується.

Це самодостатній snapshot для перегляду та експорту.

`scope.includedDisciplineIds` містить дисципліни, що потребують вибору групи (з COMPLETE-групою), і дисципліни зі статусом `NO_SCHEDULED_CLASSES`; дисципліна без жодної повної групи й без позначки, навіть із фіксованою лекцією, сюди не входить, а лишається в `unaccountedDisciplineIds`; `scope.includedGroupIds` — лише COMPLETE-групи дисциплін, які потребують вибору (`domain-model.md` §4).

Каталог містить також неперевірені й несумісні групи.
includedGroupIds визначає область підбору, а не склад календаря.

currentSelection і exampleKind відсутні.

overlapOverviewComplete означає завершеність перевірки часових пар усіх PLACEABLE-занять каталогу.

Це не означає повноту всіх імпортованих даних:
UNPLACED-заняття, unresolvedRecords та issues залишаються явними.

Якщо overlapOverviewComplete = false, відсутність пари в calendarOverlaps не доводить відсутності перетину.

### DisciplineAnalysis

```
{
  disciplineId: UUID,

  classificationMode: "GLOBAL" | "LOCAL" | "NONE",

  category:
    "ONLY_COMPATIBLE" |
    "LINKED" |
    "INDEPENDENT" |
    "NO_CONFLICT_FREE_GROUP" |
    null,

  qualification:
    "ONLY_VERIFIED_OPTION" |
    "UNVERIFIED" |
    "NO_GROUP_CHOICE" |
    "NOT_FINISHED" |
    null,

  foundGroupCount: integer,
  admissibleGroupCount: integer | null,
  explanation: string
}
```

За PARTIAL одиничний перевірений варіант має:

- category = null;
- qualification = ONLY_VERIFIED_OPTION.

За NO_SCHEDULED_CLASSES:

- category = null;
- qualification = NO_GROUP_CHOICE.

За незавершеної категоризації:

- остаточна category не публікується;
- admissibleGroupCount = null;
- для незавершеної перевірки qualification = NOT_FINISHED.

foundGroupCount — кількість знайдених груп у каталозі, а не доведена кількість допустимих груп.

### GroupAnalysis

```
{
  groupId: UUID,
  disciplineId: UUID,

  compatibility:
    "FEASIBLE" |
    "NOT_FEASIBLE" |
    "UNCHECKED" |
    "UNDETERMINED",

  replacementType: "SINGLE" | "LINKED" | null,
  singleReplacement: SingleReplacementContext | null,
  packageIds: UUID[]
}
```

FEASIBLE і NOT_FEASIBLE стосуються classificationMode дисципліни та області поточного результату.

NOT_FEASIBLE відображається клієнту як «Немає безконфліктного варіанта» в обох значеннях classificationMode. За `classificationMode = LOCAL` напис доповнюється суфіксом «— локально за П-1», так само як для ONLY_COMPATIBLE («Єдина сумісна група — локально за П-1»). NOT_FEASIBLE групи не означає, що саме її заняття мають доведений прямий перетин: конкретна пара отримує власний `isInevitable`/`proofScope` незалежно (розділ про CalendarOverlapDTO нижче).

Неповна група має UNCHECKED.
Її пропуск із підбору не означає NOT_FEASIBLE.

Для SINGLE:

- singleReplacement обов’язковий;
- packageIds = [].

Для LINKED:

- singleReplacement = null;
- packageIds непорожній;
- умови зазначені у відповідних ChangePackage.

За replacementType = null:

- singleReplacement = null;
- packageIds = [].

Група внутрішнього опорного набору може мати replacementType = null.
Це не позначає її як обрану користувачем.

При TIMED_OUT непідтверджені типи замін не публікуються.
Для повної, але не перевіреної до кінця групи використовується UNDETERMINED.

Групи дисципліни зі статусом `NO_SCHEDULED_CLASSES` також мають `compatibility = UNDETERMINED`: допустимість таких груп не обчислюється, бо вибору групи дисципліна не потребує (`domain-model.md` §6.1). `UNCHECKED` для них не використовується (`domain-model.md` §3.5).

### SelectionCondition

```
{
  disciplineId: UUID,
  groupId: UUID
}
```

Це умова перевіреного пояснення: воно доведене за зазначеної групи цієї дисципліни.

У conditions немає двох різних груп однієї дисципліни.

Усі посилання належать каталогу поточного результату та його області перевірки.

### SingleReplacementContext

```
{
  fromGroupId: UUID,
  toGroupId: UUID,
  mode: "GLOBAL" | "LOCAL",
  conditions: SelectionCondition[],
  proofScope: "FULL_PLAN" | "VERIFIED_SUBSET",
  explanation: string
}
```

fromGroupId і toGroupId:

- різні;
- належать одній цільовій дисципліні;
- toGroupId збігається з groupId відповідного GroupAnalysis.

conditions перелічує групи всіх інших врахованих дисциплін із заняттями, на фіксованому виборі яких перевірено заміну.

За GLOBAL:

- вихідний контекст сумісний;
- заміна тільки fromGroupId → toGroupId зберігає повну сумісність цього контексту.

За LOCAL:

- заміна забезпечує відсутність накладок цільової дисципліни в зазначеному контексті;
- конфлікти між іншими дисциплінами можуть залишатися;
- пояснення не обіцяє сумісність усього плану.

Це контекстна перевірка, а не гарантія для будь-яких груп календаря.

### ChangePackage

```
{
  id: UUID,
  targetDisciplineId: UUID,
  targetGroupId: UUID,
  mode: "GLOBAL" | "LOCAL",
  proofScope: "FULL_PLAN" | "VERIFIED_SUBSET",

  changes: [
    {
      disciplineId: UUID,
      fromGroupId: UUID,
      toGroupId: UUID
    }
  ],

  conditions: SelectionCondition[],
  remainingConflicts: ConflictDTO[],
  isExample: true,
  explanation: string
}
```

changes містить конкретні переходи між групами.
Одна дисципліна не повторюється в changes.

conditions містить групи незмінюваних врахованих дисциплін із заняттями, на фіксованому виборі яких перевірено весь пакет.

Дисципліна не може одночасно бути в changes і conditions.

Для GLOBAL:

- весь пакет перевірений цілком;
- remainingConflicts = [].

Для LOCAL:

- пакет усуває накладки цільової дисципліни;
- remainingConflicts перелічує конкретні конфлікти після всього пакета;
- весь план не називається сумісним.

isExample означає приклад перевіреного пакета, а не календар прикладу плану.

Мінімальність або єдиність пакета не стверджується.

resultingSelection у публічному DTO відсутній.
Наслідки пакета пояснюються через changes, conditions і remainingConflicts.

### CalendarOverlapDTO

```
{
  lessonIds: [UUID, UUID],

  kind:
    "CROSS_DISCIPLINE" |
    "INTERNAL_GROUP" |
    "ALTERNATIVE_GROUPS" |
    "FIXED_LECTURES",

  jointGroupIds: UUID[],

  day: integer,
  overlapStartTime: Time,
  overlapEndTime: Time,
  weeks: Week[],

  isInevitable: boolean | null,
  proofScope: "FULL_PLAN" | "VERIFIED_SUBSET" | null,
  explanation: string
}
```

Правила:

- lessonIds містить два різні канонічні ID;
- пара канонічно впорядкована (за зростанням рядкового значення UUID, рішення Т1, 23.11) і не дублюється;
- обидва заняття є в catalog.lessons;
- day однаковий для обох;
- overlapStartTime < overlapEndTime;
- weeks — непорожній перетин тижнів цих занять;
- час кожного заняття й належність до груп доступні в catalog.lessons.

CROSS_DISCIPLINE:

- різні disciplineId;
- jointGroupIds = [];
- пояснення: перетин при поєднанні відповідних груп.

INTERNAL_GROUP:

- одна дисципліна;
- jointGroupIds — непорожній перелік груп, для яких обидва заняття обов’язкові;
- доступна підказка перевірити дані.

ALTERNATIVE_GROUPS:

- одна дисципліна;
- немає групи, для якої обидва заняття обов’язкові;
- jointGroupIds = [];
- isInevitable = null;
- proofScope = null;
- пояснення вказує, що це альтернативні групи, які не потрібно відвідувати разом.

FIXED_LECTURES (issue #205; фіксовані лекції — рішення Т1, 02.12):

- одна дисципліна;
- обидва заняття — лекції (`type = LECTURE`), а жодної групи, до якої вони належали б, немає (фіксовані лекції
  дисципліни без груп, `domain-model.md` §4): вони обов'язкові разом за будь-якого вибору;
- jointGroupIds = [];
- це перетин обов'язкових занять, а не альтернатив: пояснення вказує, що лекції обов'язкові за будь-якого вибору й
  потрібно перевірити їхні дані;
- isInevitable і proofScope — за загальними правилами нижче: `true` / `FULL_PLAN` за FULL; за PARTIAL — `true` / `VERIFIED_SUBSET` для врахованої дисципліни (з позначкою «Немає планових занять») без неперевірених груп, інакше `null` / `null` (дисципліна без груп і без позначки не врахована).

Для пари поза областю перевірки сумісності:

- відомий часовий перетин може бути показаний;
- isInevitable = null;
- proofScope = null.

За наявності доказу:

- true — неминучість конкретної пари доведена;
- false — доведено можливість уникнути цієї пари;
- null — не встановлено.

За PARTIAL proofScope не може бути FULL_PLAN.
За PARTIAL isInevitable = true допустимий лише з proofScope = VERIFIED_SUBSET (рішення Т1, 2026-12-03, issue #210): обидва заняття пари входять до кожного вибору, а обидві їхні дисципліни враховані й не мають жодної неперевіреної групи. Неперевірена група дисципліни пари могла б не містити заняття, тож тоді `null`; неперевірені групи й невраховані дисципліни решти ІНП на пару не впливають. Лекція дисципліни без повних груп і без позначки (дисципліна не врахована) true за PARTIAL не отримує. Пояснення такої пари містить «лише для перевіреної частини». false допустимий з proofScope = VERIFIED_SUBSET.

Встановлення `false` не обов'язкове (рішення Т1, 23.11): для пар, неминучість яких не доведена, допустимо `null`. Якщо `false` встановлено, має існувати перевірена повна комбінація без цієї пари. За F ≠ ∅ ця комбінація сумісна; за F = ∅ вона може містити інші накладки (`requirements.md`, US-23) і не є сумісним планом — пояснення це зазначає. Реалізація встановлює `false` за F = ∅ лише за достатньої умови локального правила П-1 (`domain-model.md` §9), в інших випадках лишає `null`.

Сам факт існування календарного перетину не визначає outcome.
Сам факт NO_COMPATIBLE_SOLUTION не робить усі пари неминучими.

### ConflictDTO

```
{
  lessonIds: [UUID, UUID],
  day: integer,
  overlapStartTime: Time,
  overlapEndTime: Time,
  weeks: Week[],

  isInevitable: boolean | null,
  proofScope: "FULL_PLAN" | "VERIFIED_SUBSET",
  explanation: string
}
```

Використовується для remainingConflicts перевіреного пакета.

Для isInevitable і proofScope діють ті самі правила, що й у CalendarOverlapDTO, зокрема обмеження true за PARTIAL (лише `VERIFIED_SUBSET` і лише для повністю перевірених дисциплін пари).

Містить лише конфлікти занять, які обов’язкові разом у контексті після пакета.

Часовий збіг взаємовиключних альтернатив не включається як конфлікт такого контексту.

Час кожного заняття доступний у catalog.lessons.

### RegistrationHint

```
{
  disciplineId: UUID,
  groupId: UUID | null,
  kind: "FIRST_BY_LIMITED_CHOICE" | "OPTIONS_OVERVIEW",
  admissibleGroupCount: integer,
  reserveTypes: ("SINGLE" | "LINKED")[],
  proofScope: "FULL_PLAN" | "VERIFIED_SUBSET",
  message: string
}
```

Числового rank немає.

Орієнтири доступні лише для:

- executionStatus = COMPLETED;
- classificationComplete = true;
- outcome = COMPATIBLE_SELECTION_FOUND.

За відсутності спільного рішення registrationGuide = [].
При TIMED_OUT registrationGuide = [].

ONLY_VERIFIED_OPTION не отримує безумовної позначки FIRST_BY_LIMITED_CHOICE для всього ІНП.
За PARTIAL така дисципліна може мати FIRST_BY_LIMITED_CHOICE лише з proofScope = VERIFIED_SUBSET і позначкою «лише для перевіреної частини» в message (рішення Епіку 3 §14 п. 7).

Орієнтир не приховує інші групи календаря.

### ResultWarning

```
{
  code:
    "PARTIAL_DATA" |
    "NO_SOLUTION_IN_SCOPE" |
    "LOCAL_CLASSIFICATION" |
    "TIME_LIMIT" |
    "SINGLE_REPLACEMENTS_NOT_COMPOSABLE" |
    "CHECK_INTERNAL_GROUP_CONFLICT" |
    "OVERLAP_OVERVIEW_NOT_FINISHED",
  disciplineIds: UUID[],
  message: string
}
```

Умови кодів (рішення Т1, 23.11):

| Код | Умова | `disciplineIds` |
| --- | --- | --- |
| PARTIAL_DATA | `coverage = PARTIAL` | невраховані дисципліни й дисципліни з `UNCHECKED`-групами |
| NO_SOLUTION_IN_SCOPE | `outcome = NO_COMPATIBLE_SOLUTION` за `coverage = PARTIAL` | усі враховані дисципліни, що потребують вибору групи (у перевіреній частині жодна їхня група не входить до спільного набору); порожній перелік — лише коли таких дисциплін немає |
| LOCAL_CLASSIFICATION | є дисципліни з `classificationMode = LOCAL` | ці дисципліни |
| TIME_LIMIT | `executionStatus = TIMED_OUT` | `[]` |
| SINGLE_REPLACEMENTS_NOT_COMPOSABLE | `SINGLE`-альтернативи мають щонайменше дві різні дисципліни | дисципліни з `SINGLE`-альтернативами |
| CHECK_INTERNAL_GROUP_CONFLICT | є пара `kind = INTERNAL_GROUP` | дисципліни цих пар |
| OVERLAP_OVERVIEW_NOT_FINISHED | перевірку всіх придатних календарних пар не завершено | `[]` |

Для `NO_COMPATIBLE_SOLUTION` за `PARTIAL` див. `domain-model.md` §8.

## 9. Приклади складних операцій

UUID у прикладах умовні, але мають коректний формат.

### 9.1. Пакет із невдалим файлом

```
POST /api/v1/files
X-Session-ID: <session-secret>
If-Match: "input-2"
Content-Type: multipart/form-data
```

manifest:

```json
[
  {
    "clientFileId": "11111111-1111-4111-8111-111111111111",
    "sourceType": "SCHEDULE"
  },
  {
    "clientFileId": "22222222-2222-4222-8222-222222222222",
    "sourceType": "SCHEDULE"
  }
]
```

Бінарні частини:

```
file_11111111-1111-4111-8111-111111111111: schedule.xlsx
file_22222222-2222-4222-8222-222222222222: damaged.docx
```

200:

```json
{
  "data": {
    "items": [
      {
        "clientFileId": "11111111-1111-4111-8111-111111111111",
        "outcome": "CREATED",
        "file": {
          "id": "33333333-3333-4333-8333-333333333333",
          "filename": "Розклад 1.xlsx",
          "sourceType": "SCHEDULE",
          "format": "XLSX",
          "generation": 1,
          "status": "PROCESSED",
          "periodConfirmed": true,
          "warnings": [],
          "error": null
        }
      },
      {
        "clientFileId": "22222222-2222-4222-8222-222222222222",
        "outcome": "CREATED",
        "file": {
          "id": "44444444-4444-4444-8444-444444444444",
          "filename": "Розклад 2.docx",
          "sourceType": "SCHEDULE",
          "format": "DOCX",
          "generation": 1,
          "status": "FAILED",
          "periodConfirmed": false,
          "warnings": [],
          "error": {
            "code": "FILE_PARSE_FAILED",
            "message": "Структуру таблиці не розпізнано.",
            "details": []
          }
        }
      }
    ],
    "inputChanged": true
  },
  "meta": {
    "inputRevision": 3,
    "expiresAt": "2026-11-03T18:00:00.000Z"
  }
}
```

### 9.2. Успішна заміна

```
PUT /api/v1/files/33333333-3333-4333-8333-333333333333
X-Session-ID: <session-secret>
If-Match: "input-3"
Content-Type: multipart/form-data

file: corrected.xlsx
expectedGeneration: 1
acceptDependentChangesLoss: true
```

200:

```json
{
  "data": {
    "file": {
      "id": "33333333-3333-4333-8333-333333333333",
      "filename": "Розклад 1.xlsx",
      "sourceType": "SCHEDULE",
      "format": "XLSX",
      "generation": 2,
      "status": "PROCESSED",
      "periodConfirmed": true,
      "warnings": [],
      "error": null
    },
    "removedDependentChanges": {
      "editCount": 1,
      "manualEntityIds": [],
      "mappingDisciplineIds": [
        "55555555-5555-4555-8555-555555555555"
      ],
      "duplicateDecisionCount": 0
    },
    "mutation": {
      "changed": true,
      "affectedEntityIds": [
        "55555555-5555-4555-8555-555555555555"
      ],
      "resultReset": true
    }
  },
  "meta": {
    "inputRevision": 4,
    "expiresAt": "2026-11-03T18:05:00.000Z"
  }
}
```

Результат тепер NOT_CALCULATED.
Невдала заміна залишила б inputRevision = 3 і generation = 1.

Календар після отримання нового InputDTO показує виправлені заняття без попередніх категорій і розрахованих позначок.

### 9.3. Аналіз, який не завершив категоризацію

```
POST /api/v1/analysis
X-Session-ID: <session-secret>
If-Match: "input-7"
Content-Type: application/json
```

Body:

```json
{
  "scope": "FULL"
}
```

200:

```json
{
  "data": {
    "id": "66666666-6666-4666-8666-666666666666",
    "inputRevision": 7,
    "executionStatus": "TIMED_OUT",
    "coverage": "FULL",
    "outcome": "UNDETERMINED",
    "classificationComplete": false,
    "calculatedAt": null,
    "error": null,
    "details": null
  },
  "meta": {
    "inputRevision": 7,
    "expiresAt": "2026-11-03T18:10:00.000Z"
  }
}
```

Це приклад без опублікованих проміжних details.
Він не доводить відсутності сумісного рішення.

Загальний календар залишається доступним із актуального InputDTO.
Приклад комбінації не відображається.

## 10. Єдина структура помилок

### ErrorObject

```
{
  code: string,
  message: string,
  details: [
    {
      path: string,
      code:
        "REQUIRED" |
        "INVALID_TYPE" |
        "INVALID_FORMAT" |
        "OUT_OF_RANGE" |
        "DUPLICATE" |
        "INVALID_REFERENCE" |
        "INCONSISTENT_VALUE" |
        "NO_LESSONS" |
        "UNPLACED_LESSON" |
        "UNRESOLVED_DUPLICATE" |
        "UNRESOLVED_RECORD",
      message: string
    }
  ]
}
```

Усі поля обов’язкові.
details може бути [].

Коди `NO_LESSONS`, `UNPLACED_LESSON`, `UNRESOLVED_DUPLICATE`, `UNRESOLVED_RECORD` використовує лише
`409 GROUP_INCOMPLETE` (§6 `PUT /groups/{id}/confirmation`); решта кодів — для `422 VALIDATION_FAILED`.

path — JSON Pointer.

Для заголовків: `/headers/If-Match`.
Для multipart: `/files/0`.

Відхилене значення поля не повертається.

HTTP-помилка:

```
{
  error: ErrorObject
}
```

Помилка окремого файлу:

`FileDTO.error = ErrorObject`.

### Приклади

422:

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Перевірте дані заняття.",
    "details": [
      {
        "path": "/endTime",
        "code": "INCONSISTENT_VALUE",
        "message": "Час завершення має бути пізнішим за час початку."
      }
    ]
  }
}
```

410:

```json
{
  "error": {
    "code": "SESSION_EXPIRED",
    "message": "Строк роботи із сесією завершився.",
    "details": []
  }
}
```

415:

```json
{
  "error": {
    "code": "UNSUPPORTED_FILE_FORMAT",
    "message": "Завантажте файл підтримуваного формату.",
    "details": []
  }
}
```

500:

```json
{
  "error": {
    "code": "INTERNAL_ERROR",
    "message": "Не вдалося виконати операцію.",
    "details": []
  }
}
```

Формат поширюється на обробку JSON/multipart, Pydantic-валідацію, FastAPI-ендпойнти, невідомі API-маршрути та фінальний exception handler.

Stack trace, SQL, секрети й персональні дані не повертаються.

## 11. Словник кодів

| code | HTTP | Умова | Дія frontend |
| --- | --- | --- | --- |
| INVALID_JSON | 400 | Некоректний JSON | Показати помилку запиту |
| INVALID_MULTIPART | 400 | Некоректний multipart | Повторно сформувати завантаження |
| SESSION_REQUIRED | 400 | Немає секрету | Перевірити локальну сесію |
| INVALID_SESSION_ID | 400 | Некоректний UUID | Очистити некоректне значення |
| SESSION_NOT_FOUND | 404 | Сесії немає | Запропонувати нову |
| SESSION_EXPIRED | 410 | Строк завершено | Пояснити завершення й почати заново |
| RESOURCE_NOT_FOUND | 404 | Ресурс відсутній або чужий | Оновити вхід |
| ROUTE_NOT_FOUND | 404 | Невідомий API-шлях | Загальна помилка клієнта |
| METHOD_NOT_ALLOWED | 405 | Неправильний метод | Загальна помилка клієнта |
| PRECONDITION_REQUIRED | 428 | Немає If-Match | Отримати чинну ревізію |
| INPUT_REVISION_MISMATCH | 412 | Застаріла ревізія | Оновити /input; не повторювати зміну автоматично |
| VALIDATION_FAILED | 422 | Невалідні поля | Показати details |
| FILE_SLOT_EXISTS | 409 | Уже є ІНП | Запропонувати заміну |
| FILE_LIMIT_EXCEEDED | 409 | Немає файлових слотів | Пояснити ліміт |
| PAYLOAD_TOO_LARGE | 413 | Завеликий запит або файл | Показати межу |
| UNSUPPORTED_MEDIA_TYPE | 415 | Неправильний Content-Type | Виправити API-запит |
| UNSUPPORTED_FILE_FORMAT | 415 | Непідтримуваний формат | Попросити підтримуваний |
| PDF_TEXT_LAYER_MISSING | 422 | PDF без текстового шару | Запропонувати текстовий PDF |
| FILE_PARSE_FAILED | 422 | Немає придатного розпізнавання | Замінити файл |
| FILE_PERIOD_MISMATCH | 422 | Семестр розкладу не збігається із семестром сесії | Завантажити відповідний |
| IMPORT_LIMIT_EXCEEDED | 422 | Забагато записів або розпакованих даних | Пояснити обмеження |
| FILE_GENERATION_CONFLICT | 409 | Файл уже змінено | Оновити impact |
| REPLACEMENT_CONFIRMATION_REQUIRED | 409 | Не підтверджено втрату правок | Показати наслідки |
| MAPPING_CONFLICT | 409 | Курс уже зіставлено інакше | Показати конфлікт |
| GROUP_NAME_CONFLICT | 409 | Повтор групи | Уточнити дубль або назву |
| CORRECTION_CONFIRMATION_REQUIRED | 409 | Видалення не підтверджено | Показати підтвердження |
| GROUP_INCOMPLETE | 409 | Групу не можна підтвердити | Показати прогалини |
| PLAN_LIST_NOT_CONFIRMED | 409 | Перелік ІНП не підтверджено | Повернути до перевірки |
| INPUT_NOT_READY | 409 | Немає основи для аналізу | Показати потрібні дії |
| INPUT_INCOMPLETE | 409 | FULL неможливий | Уточнення або VERIFIED_SUBSET |
| ANALYSIS_IN_PROGRESS | 409 | Уже є активний запуск | Не запускати другий |
| INPUT_CHANGED_DURING_ANALYSIS | 409 | Вхід змінився | Отримати актуальний вхід |
| ANALYSIS_INTERRUPTED | 500 | Запуск перервано без завершення | Показати FAILED і можливість повтору |
| DATABASE_UNAVAILABLE | 503 | БД недоступна (лише GET /health) | Показати стан помилки й дозволити повтор |
| INTERNAL_ERROR | 500 | Інша технічна помилка | Зберегти локальний ввід і дозволити повтор |

ANALYSIS_INTERRUPTED може міститися в AnalysisDTO.error при GET /analysis із HTTP 200: запит читання успішний, але прочитаний запуск завершився технічною невдачею.

Для пакетного імпорту (`POST /files`) коди окремого файлу вкладаються в `FileDTO.error` при загальному HTTP 200; поділ на помилки запиту й файлу визначено в розділі «POST /files».

DUPLICATE_FILE — попередження.

Відсутність сумісного рішення, PARTIAL і TIMED_OUT не є технічними HTTP-помилками.

401 і 403 не додаються: login та ролі відсутні.

### GET /health

Не потребує X-Session-ID, не продовжує строк сесії. Виконує `SELECT 1` в обмежений час (за замовчуванням 5 с). Повний шлях — `/api/v1/health`. Не використовує конверт `{data, meta}`.

200:

```json
{ "status": "ok", "database": "ok" }
```

503 — ErrorObject з кодом `DATABASE_UNAVAILABLE`, без рядка підключення, credentials і stack trace.

## 12. Повторні запити та кеш

Ідемпотентні за значенням:

- PUT mapping;
- PUT attendance;
- PUT confirmation;
- PUT duplicate-resolution.

Повтор із застарілим If-Match усе одно повертає 412.

POST створення сесії, групи, дисципліни, заняття або файлового слота не повторюється автоматично після втрати відповіді.

Після невідомого результату мутації:

GET /input.

Після невідомого результату запуску:

GET /analysis.

Після успішної зміни входу frontend:

1. Оновлює inputRevision.
2. Скидає локальний результат, включно з категоріями, пакетами й календарними перетинами.
3. Інвалідує відповідні TanStack Query-запити.
4. Отримує актуальний вхід.
5. Відображає загальний календар нової редакції без старих обчислених позначок.

Пізня відповідь аналізу не застосовується, якщо її inputRevision не збігається з поточною.

Каталог, категорії, перетини й контексти різних редакцій не змішуються.

Перед експортом виконується GET /analysis.
При поверненні до вкладки frontend звіряє /session.

Перемикання тижня, відкриття картки й фокус на групі:

- не виконують мутацій;
- не змінюють inputRevision;
- не очищують результат;
- не запускають POST /analysis.

## 13. Мережеві помилки

Коли HTTP-відповіді немає, клієнт формує:

```
{
  source: "CLIENT",
  code: "NETWORK_ERROR" | "REQUEST_TIMEOUT" | "REQUEST_ABORTED",
  message: string,
  httpStatus: null
}
```

Це не серверний ErrorObject.

Клієнтський таймаут не доводить зупинку серверного аналізу.
Стан уточнюється окремим запитом.

## 14. HTML-експорт

Окремого серверного endpoint немає.

Експорт доступний тільки для:

- чинної inputRevision;
- executionStatus = COMPLETED;
- classificationComplete = true;
- details.schemaVersion = 2;
- details.overlapOverviewComplete = true.

Дозволені:

- повний сумісний результат;
- повний результат без спільного рішення;
- завершений частковий результат.

Звіт формується з одного узгодженого AnalysisDTO.

Звіт містить:

- період, дату й статус;
- категоризацію;
- всі знайдені групи та їхні статуси;
- загальний календар усіх занять для явно зазначеного тижня (тиждень, обраний на сторінці результату; якщо його не обирали — тиждень 1);
- повний перелік занять усіх груп із днями, часом і тижнями, включно з заняттями поза показаним тижнем;
- нерозміщені заняття, unresolvedRecords та причини уточнення;
- спільні лекції без дублювання;
- контексти окремих замін і перевірені пакети змін;
- календарні перетини з розрізненням альтернатив, внутрішніх накладок і доведеної неминучості;
- залишкові конфлікти локальних пакетів;
- невраховані дисципліни та неперевірені групи;
- ручне походження й правки;
- орієнтири, якщо вони дозволені;
- пояснення меж сервісу.

Приклад сумісної або діагностичної комбінації не експортується.
Внутрішній referenceSelection у файл не потрапляє.

Файл:

- самодостатній;
- має інлайнові стилі;
- не викликає API;
- не містить sessionId;
- не завантажує зовнішні ресурси;
- використовує екранований текст;
- дозволяє прочитати всі заняття й пояснення без JavaScript.

Звіт пояснює, що всі видимі групи не потрібно відвідувати одночасно.

Це статичний знімок, а не спосіб відновлення сесії.
