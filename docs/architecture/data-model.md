# Схема збереження даних

## 1. Загальні домовленості

PostgreSQL зберігає:

- сесію;
- поточні структуровані знімки файлів;
- ручні зміни й підтвердження;
- один поточний запис аналізу.

Оригінали документів не зберігаються.

Позначення:

- UUID — UUID v4;
- Timestamp — UTC timestamp;
- Time — HH:mm;
- Week — integer 1..effectiveWeekCount (похідне значення, `api.md` §2; не зберігається);
- `?` біля JSON-поля означає необов’язковість;
- `| null` означає допустиме явне null.

Табличні поля обов’язкові, якщо NULL = ні.
JSON-схеми не допускають невідомих полів.

Версії схем незалежні:

- INPPayload — schemaVersion 1;
- SchedulePayload — schemaVersion 1;
- WorkspaceChanges — schemaVersion 1;
- StoredAnalysisPayload і публічний AnalysisDetails — schemaVersion 2.

Окремої таблиці календаря чи особистого вибору груп немає.

## 2. Таблиця sessions

| Поле | PostgreSQL / SQLAlchemy | NULL | Default |
| --- | --- | --- | --- |
| id | uuid / UUID(as_uuid=True) | ні | Backend UUID v4 |
| semester | text / String | ні | — |
| week_count | integer / Integer | ні | Backend (стандарт семестру) |
| input_revision | integer / Integer | ні | 0 |
| created_at | timestamptz / DateTime(timezone=True) | ні | now() |
| last_activity_at | timestamptz / DateTime(timezone=True) | ні | now() |
| expires_at | timestamptz / DateTime(timezone=True) | ні | Backend |

Ключі та обмеження:

- PK(id);
- CHECK semester IN ('AUTUMN', 'SPRING', 'SUMMER');
- CHECK week_count BETWEEN 1 AND 30;
- CHECK input_revision >= 0;
- CHECK expires_at > last_activity_at.

Індекси:

- PK(id) — доступ до сесії;
- INDEX(expires_at) — очищення прострочених записів.

week_count зберігає конкретне число: задане студентом або стандартне для семестру (AUTUMN 14, SPRING 15, SUMMER 6), яке backend підставляє при створенні сесії.
Навчальний рік не зберігається.

effectiveWeekCount = max(week_count, найбільший номер тижня серед занять ефективного набору) обчислюється при читанні й не зберігається (`api.md` §2).

id є секретом доступу.
Він не включається в експорт, URL або журнали.

## 3. Таблиця source_files

| Поле | PostgreSQL / SQLAlchemy | NULL | Default |
| --- | --- | --- | --- |
| id | uuid / UUID(as_uuid=True) | ні | Backend UUID v4 |
| session_id | uuid / UUID(as_uuid=True) | ні | — |
| source_type | text / String | ні | — |
| slot_number | integer / Integer | ні | Backend |
| filename | text / String | ні | Безпечне відображуване ім’я |
| format | text / String | ні | — |
| generation | integer / Integer | ні | 1 |
| content_hash | char(64) / CHAR(64) | ні | Backend SHA-256 |
| status | text / String | ні | — |
| payload | jsonb / JSONB | так | NULL |
| warnings | jsonb / JSONB | ні | [] |
| error | jsonb / JSONB | так | NULL |
| created_at | timestamptz / DateTime(timezone=True) | ні | now() |
| updated_at | timestamptz / DateTime(timezone=True) | ні | now() |

Ключі та обмеження:

- PK(id);
- FK(session_id) → sessions(id) ON DELETE CASCADE;
- UNIQUE(session_id, source_type, slot_number);
- source_type: INP або SCHEDULE;
- format: PDF, XLSX, DOCX або OTHER;
- status: PROCESSING, PROCESSED, PROCESSED_WITH_WARNINGS або FAILED;
- generation >= 1;
- INP має slot_number = 1;
- SCHEDULE має slot_number 1..20;
- PROCESSING: payload і error дорівнюють SQL NULL;
- FAILED: payload IS NULL, error IS NOT NULL;
- успішний стан: payload IS NOT NULL, error IS NULL;
- warnings — JSON-масив.

Індекси:

- UNIQUE(session_id, source_type, slot_number) — перелік джерел сесії;
- INDEX(session_id, source_type, content_hash) — пошук повторного файлу.

Однакові назви файлів не є порушенням унікальності.

filename не містить ПІБ студента або номера заліковки.
Якщо назву неможливо безпечно зберегти, використовується нейтральний підпис.
Поточний вибраний файл також ідентифікується через clientFileId на frontend.

Чинний рядок під час заміни не переводиться в PROCESSING.
Кандидат обробляється тимчасово, а рядок оновлюється після успіху.

## 4. Таблиця workspaces

| Поле | PostgreSQL / SQLAlchemy | NULL | Default |
| --- | --- | --- | --- |
| session_id | uuid / UUID(as_uuid=True) | ні | — |
| changes | jsonb / JSONB | ні | Порожній WorkspaceChanges |
| updated_at | timestamptz / DateTime(timezone=True) | ні | now() |

Ключі:

- PK(session_id);
- FK(session_id) → sessions(id) ON DELETE CASCADE;
- CHECK changes є JSON-об’єктом.

Додаткові індекси не потрібні.
Workspace читається й змінюється як агрегат своєї сесії.

Тиждень календаря та фокус на групі не є змінами WorkspaceChanges.
Вони не встановлюють особистий вибір.

## 5. Таблиця analysis_results

| Поле | PostgreSQL / SQLAlchemy | NULL | Default |
| --- | --- | --- | --- |
| id | uuid / UUID(as_uuid=True) | ні | Backend UUID v4 |
| session_id | uuid / UUID(as_uuid=True) | ні | — |
| input_revision | integer / Integer | ні | Поточна ревізія |
| execution_status | text / String | ні | NOT_CALCULATED |
| coverage | text / String | так | NULL |
| outcome | text / String | ні | UNDETERMINED |
| classification_complete | boolean / Boolean | ні | false |
| run_id | uuid / UUID(as_uuid=True) | так | NULL |
| run_lease_until | timestamptz / DateTime(timezone=True) | так | NULL |
| payload | jsonb / JSONB | так | NULL |
| error | jsonb / JSONB | так | NULL |
| calculated_at | timestamptz / DateTime(timezone=True) | так | NULL |
| updated_at | timestamptz / DateTime(timezone=True) | ні | now() |

Ключі та обмеження:

- PK(id);
- UNIQUE(session_id);
- FK(session_id) → sessions(id) ON DELETE CASCADE;
- input_revision >= 0;
- execution_status належить п’яти погодженим станам;
- coverage: FULL, PARTIAL або SQL NULL до запуску;
- outcome належить погодженому набору;
- RUNNING вимагає run_id і run_lease_until;
- RUNNING має payload = NULL і calculated_at = NULL;
- COMPLETED вимагає classification_complete = true, payload і calculated_at;
- COMPLETED вимагає details.overlapOverviewComplete = true (перевіряє сервіс, а не SQL CHECK; див. нижче);
- TIMED_OUT вимагає classification_complete = false;
- TIMED_OUT допускає payload = NULL або попередній payload версії 2;
- NOT_CALCULATED має outcome = UNDETERMINED, classification_complete = false, coverage = NULL, payload = NULL, error = NULL, calculated_at = NULL, run_id = NULL, run_lease_until = NULL;
- FAILED має error IS NOT NULL і payload = NULL.

Умови всередині JSONB перевіряються сервісом.
Вони не є автоматичним наслідком типу JSONB у SQLAlchemy.
SQL CHECK за шляхом усередині JSONB (зокрема `details.overlapOverviewComplete`) не додається; міграція `0004` і її тести цього не перевіряють. Умову гарантують сервіс запису результату та тест domain/service (рішення від 22.11, `docs/epics/03-analysis.md` §14.5).

run_id ідентифікує конкретний запуск.
Це захист від старого обчислення, а не історія запусків.

Індекс UNIQUE(session_id) достатній для читання поточного запису.

### 5.1. StoredAnalysisPayload

```
{
  schemaVersion: 2,
  referenceSelection: ReferenceSelectionItem[],
  details: AnalysisDetails
}
```

AnalysisDetails, CalendarOverlapDTO, контексти замін і пакети визначені в `api.md`.

Верхньорівневі табличні поля та details належать одному запуску й одній input_revision.

`referenceSelection` — внутрішній серверний опорний набір.
Він не повертається в публічному AnalysisDTO та не визначає склад календаря.

ReferenceSelectionItem:

```
{
  disciplineId: UUID,
  groupId: UUID | null,
  reason:
    "REFERENCE" |
    "NO_SCHEDULED_CLASSES" |
    "UNACCOUNTED"
}
```

Якщо опорний набір сформований:

- кожна дисципліна ІНП семестру присутня рівно один раз;
- для врахованої дисципліни із заняттями groupId не null;
- для NO_SCHEDULED_CLASSES і UNACCOUNTED groupId = null;
- неврахована дисципліна не отримує вигадану групу.

Якщо при таймауті опорний набір не сформовано, referenceSelection = [].

Публічні пояснення не залежать від доступу frontend до цього поля:

- SINGLE містить SingleReplacementContext;
- LINKED містить changes і conditions;
- для локальних пакетів передаються remainingConflicts.

Публічні поля currentSelection, exampleKind і resultingSelection у схемі версії 2 відсутні.

### 5.2. Каталог і календарні дані результату

details.catalog містить усі дисципліни, групи й заняття обраного семестру, доступні в ефективній моделі, а також нерозміщені записи й проблеми.

Каталог не обмежується групами referenceSelection або includedGroupIds.

calendarPlacement обчислюється backend із чинних даних та їхніх проблем. Воно не є ручною властивістю джерела.

details.calendarOverlaps містить перевірені часові перетини загального календаря, включно з альтернативними групами однієї дисципліни.

details.overlapOverviewComplete означає завершеність цієї перевірки для всіх придатних за наявними даними занять.

Список не обмежується конфліктами одного опорного набору.
Не потрібно зберігати повну матрицю всіх пар або всі комбінації груп.

### 5.3. Перехід зі старої схеми результату

Старий payload із currentSelection/exampleKind не вважається результатом версії 2.

Простого перейменування поля недостатньо: старий результат може не містити всіх календарних перетинів і явних контекстів замін.

Міграція або контрольоване оновлення даних:

1. Скасовує активні запуски старого формату.
2. Переводить наявні результати старого формату в NOT_CALCULATED.
3. Очищує їхні обчислені поля, run_id і lease.
4. Зберігає сесії, файли й ручні зміни.
5. Залишає поточну input_revision, оскільки навчальні дані не змінювалися.

Після цього студент явно запускає новий аналіз.

Якщо БД ще не містить старих результатів, окреме перетворення наявних записів не потрібне.

## 6. Структури джерел

### 6.1. Спільні типи

PeriodEvidence:

```
{
  academicYearStart: integer | null,
  semester: "AUTUMN" | "SPRING" | "SUMMER" | null
}
```

academicYearStart — довідкове значення з документа. Сесія навчального року не має, тому воно не порівнюється з сесією й не блокує обробку.
Розбіжність визначається лише за semester.

SourceLocation:

string — адреса аркуша/рядка або абзацу без сирого тексту документа.

Warning:

```
{
  code:
    "PERIOD_UNCONFIRMED" |
    "MISSING_FIELD" |
    "AMBIGUOUS_NAME" |
    "POSSIBLE_DUPLICATE" |
    "UNSUPPORTED_LESSON_MODEL" |
    "UNRESOLVED_MEMBERSHIP",
  message: string,
  recordIds: UUID[],
  location: SourceLocation | null
}
```

ErrorObject визначений в `api.md`.

### 6.2. ІНП

INPPayload:

```
{
  schemaVersion: 1,
  academicYearStart: integer | null,
  disciplines: [
    {
      id: UUID,
      name: string,
      semester: "AUTUMN" | "SPRING" | "SUMMER" | null,
      type:
        "MANDATORY" |
        "ELECTIVE_PROFESSIONAL" |
        "ELECTIVE_FREE_CHOICE" |
        null,
      sourceLocation: SourceLocation
    }
  ]
}
```

academicYearStart — довідкове значення. Парсер ІНП його не заповнює (null): рік не використовується ні в обробці, ні в календарі.

Правила розбору ІНП (еталон — `backend/tests/fixtures/inp_sample_2025_2026.pdf` та `inp_sample_2025_2026.expected.json`):

- читаються лише таблиці PDF; текст поза таблицями (шапка, підписи, дата, ПІБ, номер заліковки) не читається й не зберігається;
- колонки семестрів визначаються за заголовками таблиці: «Осінь» → AUTUMN, «Весна» → SPRING, «ДПВС» → SUMMER. Позиції колонок не задаються жорстко; якщо заголовків немає, файл не розпізнано (FILE_PARSE_FAILED);
- рядок дисципліни — рядок із числовим номером у першій комірці. Рядки «Разом», «Всього», шапки й назви розділів дисципліною не є;
- заповнена комірка семестру має вигляд «години/кредити» (наприклад, `3/4`). Для кожної заповненої колонки створюється окремий запис з відповідним semester і власним id. Дисципліна з двома заповненими колонками дає два записи;
- рядок без жодної розпізнаної колонки семестру дає один запис із semester = null;
- type визначає розділ: 1.1 і 1.2 → MANDATORY; 2.1 → ELECTIVE_PROFESSIONAL; 2.2 → ELECTIVE_FREE_CHOICE. Для нерозпізнаного розділу type = null;
- назва, розбита на кілька рядків у комірці, склеюється одним пробілом;
- практика (розділ 1.2) є нормативною дисципліною. Наявність регулярних занять визначає студент: `PUT /disciplines/{id}/attendance`;
- повторювані шапки таблиці на наступних сторінках ігноруються.

semester = null означає нерозпізнану належність до семестру річного ІНП.
Таку дисципліну потрібно уточнити: вона отримує `InputIssue.code = DISCIPLINE_PERIOD_UNCONFIRMED` (`api.md` §3) і не вважається підтвердженим пунктом ІНП обраного семестру сесії, доки студент не вкаже її семестр через `PATCH /disciplines/{id}`: семестр сесії залишає її в переліку, інший семестр виводить із переліку цієї сесії. До цього `POST /input/confirm` відхиляється (`api.md` §6).

Кредити не потрібні для перевірки часу й не входять до обов’язкового контракту.

### 6.3. Розклад

SchedulePayload:

```
{
  schemaVersion: 1,
  periodEvidence: PeriodEvidence,
  courses: [
    {
      id: UUID,
      name: string,
      sourceLocation: SourceLocation
    }
  ],
  groups: [
    {
      id: UUID,
      courseId: UUID,
      name: string,
      sourceLocation: SourceLocation
    }
  ],
  lessons: [
    {
      id: UUID,
      courseId: UUID | null,
      type: "LECTURE" | "PRACTICE" | null,
      groupRecordIds: UUID[],
      day: integer | null,
      startTime: Time | null,
      endTime: Time | null,
      weeks: Week[] | null,
      room: string | null,
      teacher: string | null,
      sourceLocation: SourceLocation
    }
  ],
  unresolvedRecords: [
    {
      id: UUID,
      courseId: UUID | null,
      groupRecordIds: UUID[],
      code: "UNSUPPORTED_LESSON_MODEL" | "UNRESOLVED_MEMBERSHIP",
      sourceLocation: SourceLocation,
      message: string
    }
  ]
}
```

Усі UUID знімка унікальні.
groupRecordIds без повторів і посилаються на групи цього джерела.

Назва й розташування курсу передаються студенту в `InputDTO.scheduleCourses` (`api.md` §3), щоб зіставлення підтверджувалося з видимою назвою курсу.

Для LECTURE групи при формуванні ефективної моделі визначаються всіма групами зіставленої дисципліни.

Для PRACTICE потрібна встановлена належність до груп.

Нерозпізнана належність є прогалиною, а не відсутністю заняття.

## 7. WorkspaceChanges

```
{
  schemaVersion: 1,
  planListConfirmed: boolean,

  manualDisciplines: ManualDiscipline[],
  manualGroups: ManualGroup[],
  manualLessons: ManualLesson[],

  mappings: Mapping[],
  disciplineTypeEdits: DisciplineTypeEdit[],
  disciplineSemesterEdits: DisciplineSemesterEdit[],
  recordEdits: RecordEdit[],
  suppressedRecords: SuppressedRecord[],

  noScheduledClassesDisciplineIds: UUID[],
  confirmedGroupIds: UUID[],
  periodConfirmations: PeriodConfirmation[],

  duplicateDecisions: DuplicateDecision[]
}
```

### ManualDiscipline

```
{
  id: UUID,
  name: string,
  type:
    "MANDATORY" |
    "ELECTIVE_PROFESSIONAL" |
    "ELECTIVE_FREE_CHOICE" |
    null,
  semester: "AUTUMN" | "SPRING" | "SUMMER",
  confirmedPresentInInp: true
}
```

`semester` ручної дисципліни завжди дорівнює семестру сесії.
`DisciplineSemesterEdit` до неї не застосовується: `PATCH /disciplines/{id}` відхиляє інший семестр (`api.md` §6).

Дозволено лише відновлення пункту свого ІНП.

### ManualGroup

```
{
  id: UUID,
  disciplineId: UUID,
  name: string
}
```

### ManualLesson

```
{
  id: UUID,
  disciplineId: UUID,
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

Для LECTURE groupIds порожній: лекція спільна для дисципліни.
Для PRACTICE groupIds непорожній.

Ручне збереження заняття вимагає повних часових даних.
Неповні імпортовані заняття зберігаються для уточнення.

### Mapping

```
{
  disciplineId: UUID,
  courseRecordIds: UUID[]
}
```

Містить тільки підтверджені відповідники.
Масив непорожній, без повторів.
Один courseRecordId не зіставляється з двома дисциплінами ІНП.

### DisciplineTypeEdit

```
{
  disciplineId: UUID,
  type: "MANDATORY" | "ELECTIVE_PROFESSIONAL" | "ELECTIVE_FREE_CHOICE"
}
```

### DisciplineSemesterEdit

```
{
  disciplineId: UUID,
  semester: "AUTUMN" | "SPRING" | "SUMMER"
}
```

Задає ефективний семестр запису ІНП.
Перекриває `INPPayload.disciplines[].semester`, зокрема null.
Не більше одного запису на disciplineId.
Не змінює склад ІНП.

### RecordEdit

```
{
  recordType: "GROUP" | "LESSON",
  recordId: UUID,
  patch: GroupPatch | LessonPatch
}
```

GroupPatch:

```
{
  name?: string
}
```

LessonPatch:

```
{
  disciplineId?: UUID,
  type?: "LECTURE" | "PRACTICE",
  groupIds?: UUID[],
  day?: integer,
  startTime?: Time,
  endTime?: Time,
  weeks?: Week[]
}
```

Patch непорожній.
Непередане поле не змінюється.

`disciplineId` змінює належність лише спільної лекції (`type = LECTURE`) до іншої дисципліни ІНП тієї самої сесії (US-08). Для практичного заняття зміна `disciplineId` не допускається: його групи належать дисципліні.

`room` і `teacher` у MVP не редагуються: US-08 їх не передбачає, і на аналіз вони не впливають. Їх можна задати лише при ручному додаванні заняття.

Правки до імпортованих записів зберігаються окремо від їхніх початкових значень.

### SuppressedRecord

```
{
  recordType: "GROUP" | "LESSON",
  recordId: UUID,
  reason: "PARSING_ERROR"
}
```

Це виправлення помилки розпізнавання, а не виключення недоступної групи.

### PeriodConfirmation

```
{
  fileId: UUID,
  generation: integer
}
```

Підтверджує раніше невідомий період.
Не дозволяє прийняти явно інший період.

### DuplicateDecision

```
{
  recordType: "GROUP" | "LESSON",
  recordIds: UUID[],
  decision: "MERGE_SAME" | "KEEP_DISTINCT"
}
```

Щонайменше два різні записи.
Підтвердження MERGE_SAME зберігає всі джерела й різні заняття.

Суперечливі дані не вирішуються мовчки.

## 8. Ефективний набір і походження

Backend:

1. Читає чинні знімки джерел.
2. Відбирає обраний період: для розкладів — за семестром файлу; для ІНП — дисципліни, чий ефективний семестр (з урахуванням `disciplineSemesterEdits`) збігається із семестром сесії.
3. Застосовує зіставлення.
4. Застосовує підтверджені рішення щодо дублів.
5. Застосовує ручні виправлення й видалення помилкових записів.
6. Додає ручні сутності.
7. Обчислює повноту груп.
8. Визначає calendarPlacement для календарного представлення.

Імпортована сутність має:

fileId + generation + source recordId + sourceLocation.

Об’єднана сутність зберігає всі свої джерела.

Виправлення об’єднаної сутності застосовується до її чинних записів-джерел.
Заміна одного файлу прибирає лише пов’язані з ним частини правок.
Правки типу й семестру дисципліни ІНП є правками записів ІНП: вони враховуються в наслідках заміни файлу ІНП.

Ефективний вхід не зберігається окремою матеріалізованою копією.

Каталог у поточному результаті аналізу є узгодженим знімком для читання й експорту та не використовується як незалежне джерело наступних ручних змін.

## 9. Атомарна заміна файлу

До заміни backend повертає:

- поточне generation;
- кількість залежних правок;
- залежні ручні сутності;
- зіставлення та рішення щодо дублів, які потребуватимуть повторної перевірки.

Після успішного парсингу в одній транзакції:

1. Перевірити сесію, input_revision та generation.
2. Перевірити підтвердження втрати залежних змін.
3. Замінити payload і збільшити generation.
4. Видалити посилання на старі записи цього джерела.
5. Зберегти незалежні джерела й ручні зміни.
6. Скасувати підтвердження зачеплених груп і зіставлень.
7. Збільшити input_revision.
8. Скинути поточний результат.

Залежності враховуються транзитивно.
Ручне заняття, прив’язане лише до групи замінюваного файлу, показується в наслідках заміни.

Невдала заміна не змінює чинний агрегат.

## 10. Інваріанти

### Забезпечує PostgreSQL

- ключі й табличні FK;
- один workspace на сесію;
- не більше одного result на сесію;
- унікальність файлового слота;
- допустимі табличні enum-значення;
- прості числові межі;
- каскадне видалення.

CHECK-обмеження перевіряються під час створення міграцій.
Їх не слід вважати автоматичним наслідком типів SQLAlchemy.

### Забезпечує сервіс

- повну валідацію JSONB;
- існування й тип усіх вкладених посилань;
- належність усіх вкладених посилань поточній сесії;
- відсутність дублів UUID і пар;
- коректність часу й тижнів;
- правильне членство занять;
- правила зіставлення та об’єднання;
- допустимість ручної операції;
- збереження незалежних правок;
- скасування підтвердження зачеплених груп;
- ревізію та захист одночасних запусків;
- відповідність каталогу, перетинів, категорій і контекстів одній input_revision;
- правильне розрізнення альтернативних і обов’язкових разом занять;
- відсутність внутрішнього referenceSelection у публічному DTO;
- повноту умов, необхідних для контекстних пояснень замін.

JSONB-посилання не є SQL foreign keys.

## 11. Кардинальності й видалення

| Зв’язок | Кардинальність | Видалення |
| --- | --- | --- |
| Session → Workspace | 1:1 | CASCADE |
| Session → Uploaded File | 1:0..21 | CASCADE |
| Session → Analysis Result | 1:0..1 | CASCADE |
| Discipline → Group | 1:N | Перевіряє сервіс |
| Discipline → Lesson | 1:N | Перевіряє сервіс |
| Group ↔ Lesson | M:N у межах дисципліни | Перевіряє сервіс |

Дисципліни ІНП не видаляються користувачем.

Процедура очищення:

- виконується при запуску backend;
- повторюється щогодини, поки процес працює;
- видаляє прострочені sessions із каскадами.

Доступ припиняється точно за expires_at.
Фізичне видалення може відбутися пізніше.
