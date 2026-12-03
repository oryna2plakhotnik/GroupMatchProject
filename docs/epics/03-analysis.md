# Епік 3: аналіз сумісності (ядро)

> **Ролі:** Т1 — Рената Гомон, Т2 — Орина Плахотнік, ГР — Михайло Мартиненко, Р1 — Дарʼя Вереітінова, Р2 — Софія Барабанова (перелік і відповідальності — `docs/epics/README.md` §2).

Документ визначає, що саме реалізується в ядрі аналізу: контракт `AnalysisDTO`, накладки, категоризація, правило П-1, таймаут, запуск і перезапис результату. Бізнес-правила й точні форми даних беруться з `docs/requirements.md`, прийнятих ADR і технічних контрактів. Тут вони не дублюються: документ фіксує лише обсяг, рішення зрізу й порядок роботи. UI аналізу й календаря належить Епіку 5, HTML-звіт — Епіку 6.

## 1. Мета і сценарій

Після епіку через API (UI підключає Епік 5):

1. Студент із підтвердженими даними (Епік 2) запускає `POST /analysis` з `scope = FULL` або `VERIFIED_SUBSET`.
2. Отримує `AnalysisDTO`: `outcome`, `coverage`, `classificationComplete`; категорію кожної врахованої дисципліни й `compatibility` кожної COMPLETE-групи; контексти окремих замін і перевірені пакети з явними умовами; усі календарні перетини з `kind` та `isInevitable`; каталог усіх занять. Без спільного рішення — локальний розбір за П-1; за вичерпаного бюджету — `TIMED_OUT` без недоведених висновків.
3. Після перезавантаження `GET /analysis` відновлює результат без нового обчислення. Будь-яка успішна зміна входу скидає результат у `NOT_CALCULATED`. Другий одночасний запуск відхиляється.

Критерій готовності: очікування наборів D1–D5 (`requirements.md` §6) проходять на рівні `domain/`, ключові з них — наскрізно через API → PostgreSQL.

## 2. Власниця, виконавці, дедлайни

Власниця й приймання — **Т1**. Т1 також пише предикат накладки (3.2) і `calendarOverlaps` (3.3) у `backend/app/domain/`; ці PR у `domain/` додатково переглядає ГР. ГР пише категоризацію й П-1 (3.4, 3.5); їхні PR у `domain/` переглядає Т1 як власниця.

| Частина | Хто | До | Залежить від |
| --- | --- | --- | --- |
| 3.1 Контракт: Pydantic-схеми, `GET /analysis` (`data = null`), міграція `0004`, сигнатура входу `domain`, `npm run gen:api`; оновлення `test_head_schema` (Т1, окремий коміт) | ГР (рев'ю Т1) | 23.11 | — |
| 3.2 Тести до реалізації: D1–D5 і D5.1–D5.3, таймаут, детермінізм, часткові дані, запуск. **Разом із ними — предикат накладки** (`backend/app/domain/analysis/overlap.py`, чиста функція, `domain-model.md` §5.3): Т1 передає його ГР до 24.11, ГР використовує його в 3.4 | Т1 | 24.11 | 3.1 |
| 3.6 Запуск: `POST /analysis`, `run_id`/lease, помилки, скидання результату | Т1 | 28.11 | 3.1; Епік 2 (26.11, КТ-1) — для наскрізних тестів |
| 3.4 Категоризація | ГР | 27.11 | 3.2 (предикат) |
| 3.3 `calendarOverlaps`: усі пари PLACEABLE-занять, `kind`, `jointGroupIds`, `overlapOverviewComplete` (предикат уже в 3.2). PR у `domain/` переглядає ГР | Т1 | 27.11 | 3.1, 3.2 |
| 3.5 Немає рішення: П-1, локальні категорії, `isInevitable`, `TIMED_OUT` | ГР | 29.11 (30.11 — резерв) | 3.4; 3.3 — для `isInevitable` пар |
| 3.7 Хвиля 2: `RegistrationHint` (US-22) | ГР | 01.12 | 3.4 |
| 3.8 Приймання епіку за §12 (інтеграція `analyze`, наскрізні тести) | Т1 | 30.11 | 3.1–3.6 |

Контрольні точки: **КТ-1, 26.11** — злито 3.1, тести 3.2 зафіксовано в гілках частин (§11); **КТ-2, 28.11** — якщо D1/D2 не проходять (3.4 не зелена), діє §6.8. Feature freeze — **02.12 23:59**. 30.11 — приймання обов'язкової частини та перевірка станів П-1/`TIMED_OUT` на реальних даних; 3.7 (US-22) — хвиля 2, PR до 01.12 18:00. Блокуюча послідовність: контракт 3.1 (23.11) → тести 3.2 і предикат накладки (24.11) → ядро: 3.4 і 3.3 (27.11) → 3.6 (28.11) → 3.5 (29.11) → інтеграція (30.11). 3.3 іде разом із 3.4, щоб до КТ-2 (28.11) `analyze` вже збирав і категорії, і `calendarOverlaps` (COMPLETED вимагає `overlapOverviewComplete = true`).

## 3. Обсяг і пріоритети

| Історія / можливість | Що входить | Пріоритет |
| --- | --- | --- |
| Контракт (`api.md` §7–§8, `data-model.md` §5) | Усі DTO §8; таблиця `analysis_results`; `GET /session.analysisState` і `MutationDTO.resultReset` за фактичним станом | Обов'язково |
| US-23, НП-2, НП-9 | Предикат накладки; `calendarOverlaps` усіх PLACEABLE-занять каталогу (`kind`, `jointGroupIds`, спільні тижні); `overlapOverviewComplete` | Обов'язково |
| US-17, НП-3, US-10 | Існування спільного рішення; `FEASIBLE`/`NOT_FEASIBLE`/`UNCHECKED` для груп; `ONLY_COMPATIBLE`/`INDEPENDENT`/`LINKED`; `PARTIAL` і `ONLY_VERIFIED_OPTION`; `scope` | Обов'язково |
| US-21 | Контекст `SINGLE` (`singleReplacement`); пакети `LINKED` (`ChangePackage`) з `changes` і `conditions` | Обов'язково |
| US-24.1, US-24.2, П-1, НП-10 | `NO_COMPATIBLE_SOLUTION`; локальні категорії (`classificationMode = LOCAL`); `NO_CONFLICT_FREE_GROUP`; локальні `SINGLE` і пакети з `remainingConflicts` | Обов'язково |
| US-23 (неминучість) | `isInevitable`/`proofScope` для пар у межах перевірки | Обов'язково |
| НП-4, ADR-0006 | Бюджет 15 с на монотонному годиннику, перевірка всередині обходу, `TIMED_OUT` | Обов'язково |
| НП-6, ADR-0010 | `run_id`, lease 20 с, `ANALYSIS_IN_PROGRESS`, `INPUT_CHANGED_DURING_ANALYSIS`, `ANALYSIS_INTERRUPTED`, скидання при зміні `input_revision` | Обов'язково |
| US-22 | `registrationGuide` (`RegistrationHint`) | Бажано |
| `TIMED_OUT` із проміжними `details` | Каталог і вже перевірені перетини при таймауті (`api.md` §8 «TIMED_OUT») | Якщо лишиться час |

Поза епіком: UI запуску, результату й календаря (Епік 5); HTML-експорт (Епік 6); обчислення `UNPLACED` і `unresolvedRecords` з розкладів (Епік 4) — аналіз бере `calendarPlacement` з ефективного набору; `PATCH /lessons` (Епік 8); окремий потік, процес чи черга (ADR-0006 «Відкладається»); скасування запуску, історія, застосування пакетів, плани А/Б/В, побажання, прогноз місць (`AGENTS.md` §1).

## 4. Джерела істини

| Що | Де |
| --- | --- |
| Критерії й Gherkin | `docs/requirements.md`: US-10, US-17, US-21, US-22, US-23, US-24.1, US-24.2; НП-2, НП-3, НП-4, НП-6, НП-9, П-1, НП-10 |
| Контрольні приклади (єдине канонічне джерело очікувань) | `docs/requirements.md` §6.0–§6.8 (D1, D2.1, D2.2, D3.1, D3.2, фіксовані лекції §6.6, D4, D5, D5.1–D5.3) |
| Виконання, таймаут, запуски | `docs/adr/0006-analysis-execution.md`, `docs/adr/0010-analysis-run-concurrency.md`, `docs/adr/0005-sessions-and-results.md` |
| Календар і перетини | `docs/adr/0007-calendar-overview.md` §3, §5, §6 |
| API | `docs/architecture/api.md`: §1 («Версія результату»), §2 (`GET /session`, «Продовження строку»), §3 (`MutationDTO`), §4, §7, §8 (усі підрозділи), §9.3, §10–§12 |
| Дані | `docs/architecture/data-model.md`: §5, §5.1–§5.3, §8, §10 |
| Домен | `docs/architecture/domain-model.md`: §3.4–§3.5, §4, §5.1–§5.4, §6.1–§6.4, §7–§11 |
| Ліміти | `docs/architecture/overview.md` §8, §10 |
| Наскрізні продуктові правила | `AGENTS.md` §6 |

## 5. Операції API

Шляхи відносні до `/api/v1`. Форми запитів, відповідей і помилок — `api.md`.

| Операція | Пріоритет | Обмеження у зрізі |
| --- | --- | --- |
| `POST /analysis` | Обов'язково | З'являється лише в 3.6; коду `501` немає. Передумови, «Початок», «Обчислення», «Завершення» за `api.md` §7. Відповідь 200 — `AnalysisDTO` (`COMPLETED` або `TIMED_OUT`); технічна помилка — 500 `INTERNAL_ERROR` (§6.6) |
| `GET /analysis` | Обов'язково | 3.1: `data = null` («до першого запуску», `api.md` §7). Запуск ще неможливий, тому це правдива поведінка, а не заглушка. 3.6: поточний запис; сплив lease обробляється тут (§6.6) |
| `GET /session` | Обов'язково | `analysisState` з `analysis_results`; `NOT_STARTED` — рядка немає; сплив lease обробляється й тут (§6.6). Зараз `analysisState` — заглушка в `services/input.py: session_state_dto` |
| Усі мутації входу | Обов'язково | `resultReset = true` і стан `NOT_CALCULATED`, якщо запис існував (`api.md` §3 `MutationDTO`). Зараз `services/manual.py` і `services/files.py` повертають `result_reset=False` |

Загальні вимоги вже реалізовані (`first-scenario.md` §4) і повторно використовуються, а не пишуться заново: `X-Session-ID` і 400/404/410 (`api.md` §2); `If-Match`/`ETag`, 428/412 — запуск є мутацією (`api.md` §1, §4); `{ error: ErrorObject }` (`api.md` §10); продовження строку лише за успішного 2xx (`api.md` §2). Механізми лежать у `backend/app/services/access.py`: `parse_session_id`, `require_if_match`, `load_active(..., for_update=True)`, `touch`, `meta`, `run_read`, `run_mutation`. Для помилок — `services/errors.py: ApiError`, для конверта — `api/common.py: envelope`.

## 6. Правила зрізу

### 6.1. Контракт (3.1)

- `backend/app/schemas/analysis.py` містить DTO `api.md` §8 дослівно за назвами полів і enum (`AnalysisDTO`, `AnalysisDetails`, `DisciplineAnalysis`, `GroupAnalysis`, `SelectionCondition`, `SingleReplacementContext`, `ChangePackage`, `CalendarOverlapDTO`, `ConflictDTO`, `RegistrationHint`, `ResultWarning`) і тіло запиту `{ scope }`. Каталог повторно використовує `DisciplineDTO`, `GroupDTO`, `LessonDTO`, `UnresolvedRecordDTO`, `InputIssue` (`schemas/input.py`), `PeriodDTO` (`schemas/session.py`) і `ErrorObject` (`schemas/errors.py`). Паралельних копій не створюємо.
- Інваріанти станів `api.md` §8 закріплюються валідатором моделі `AnalysisDTO`. Приклад: `NOT_CALCULATED`/`RUNNING` → `details = null`, `outcome = UNDETERMINED`.
- `StoredAnalysisPayload` і `ReferenceSelectionItem` (`data-model.md` §5.1) — внутрішні моделі. Вони не потрапляють у `response_model` і OpenAPI. Полів `currentSelection`, `exampleKind`, `resultingSelection`, `referenceSelection` у публічних DTO немає.
- `api/analysis.py` у 3.1 реєструє лише `GET /analysis` з `response_model`: після перевірки сесії (`run_read`) він повертає `data = null`. `POST /analysis` реєструється в 3.6. Заглушки `501` немає.
- Міграція `0004` суперечить зафіксованому тесту першого епіку `backend/tests/test_migrations.py::test_head_schema` (`"analysis_results" not in`). Т1 оновлює це твердження окремим комітом до реалізації 3.1, з поясненням у PR (`docs/epics/README.md` §6). Виконавці тест не змінюють.
- Сигнатура входу `domain` фіксується в 3.1, бо 3.2 пише тести до коду: `app/domain/analysis/__init__.py: analyze(snapshot, scope, deadline)`, тіло — `NotImplementedError`. Форма `snapshot` — §6.2.
- Після 3.1 — `npm run gen:api`; оновлені `shared/openapi.json` і `shared/src/api.d.ts` комітяться.

### 6.2. Межі шарів

| Шар | Що робить | Чого не робить |
| --- | --- | --- |
| `app/domain/analysis/` | Чисті функції. Вхід — незмінний знімок: дисципліни (id, статус, `dataComplete`), групи (id, дисципліна, статус, `lessonIds`), заняття (id, дисципліна, тип, `groupIds`, `day`/`startTime`/`endTime`/`weeks` — nullable, статус розміщення), `scope`, об'єкт `deadline` з методом перевірки. Вихід — DTO з `schemas/analysis.py` для `details` (крім каталогу), `outcome`, `coverage`, прапорці, `referenceSelection` | Не імпортує `sqlalchemy`, `repositories`, `services`, `fastapi`; не читає системний час (лише через `deadline`); не пише логи з даними |
| `app/services/analysis.py` | Транзакції «Початок» і «Завершення»; `run_id`, lease; побудова знімка з `services/input.py: load_input` (ефективний набір `domain/effective.py`, `data-model.md` §8); каталог через `services/input.py: input_dto`; створення `deadline` на `time.monotonic()`; запис `StoredAnalysisPayload` | Не містить правил категоризації |
| `app/repositories/analysis.py` | Читання з `FOR UPDATE`, створення/перезапис, скидання рядка `analysis_results` | Бізнес-правил немає |
| `app/api/analysis.py` | HTTP: заголовки, тіло, конверт, `ETag` | Логіки немає |

Предикат накладки — єдиний, у `domain/analysis/overlap.py` (3.2, Т1). Його викликають `calendarOverlaps` (3.3, Т1) і пошук та категоризація (3.4, ГР); власних копій предиката не пишемо.

Ефективний набір не дублюється: аналіз використовує те саме `EffectiveInput`, що й `GET /input`. Лекція вже входить у `Group.lesson_ids` усіх груп дисципліни (`domain/effective.py`), тому обов'язкові заняття групи — це її `lessonIds` (НП-2, `requirements.md` §6.6).

### 6.3. Накладки (предикат — 3.2, `calendarOverlaps` — 3.3; обидві частини — Т1)

- Предикат накладки (3.2, `domain/analysis/overlap.py`, передається ГР до 24.11) — `domain-model.md` §5.3: однаковий день, `max(start) < min(end)`, хоча б один спільний тиждень. Суміжні заняття не перетинаються. Заняття з невідомими координатами чи тижнями не порівнюються.
- `calendarOverlaps` (3.3, `domain/analysis/calendar_overlaps.py`, до 27.11) охоплює всі пари PLACEABLE-занять каталогу, включно з неперевіреними й недопустимими групами (`api.md` §8 `CalendarOverlapDTO`, `data-model.md` §5.2). Лекція — один ID, сама з собою не порівнюється, пара не дублюється.
- `kind` визначається за `domain-model.md` §5.4: `CROSS_DISCIPLINE`, `INTERNAL_GROUP` (`jointGroupIds`), `ALTERNATIVE_GROUPS` (`isInevitable = null`, `proofScope = null`), `FIXED_LECTURES` (дві лекції однієї дисципліни без груп; issue #205). Внутрішня накладка робить групу недопустимою в пошуку (`domain-model.md` §5.4).
- Повна матриця пар не потрібна (`overview.md` §8). Підказка: групування за днем і впорядкування за часом. `overlapOverviewComplete = true` лише після перевірки всіх пар.
- **Порядок бюджету в `analyze`:** спершу пошук і категоризація, потім огляд перетинів із бюджетом, що лишився. Огляд не може вичерпати бюджет раніше, ніж пошук доведе існування рішення (`api.md` §8 «TIMED_OUT»). `COMPLETED` вимагає `overlapOverviewComplete = true` (`api.md` §8), тому якщо пошук завершено, а огляд ні, результат — `TIMED_OUT` (`outcome = COMPATIBLE_SELECTION_FOUND`, `classificationComplete = false`, категорії не публікуються). Окремих бюджетів контракт не описує, їх не введено. Рішення Т1 з PR #172; підтвердження ГР — у рев'ю цього PR.
- 3.4 і 3.3 виконуються паралельно (обидві до 27.11): 3.4 стартує на предикаті з 3.2 і не чекає 3.3; `analyze` збирає категорії (3.4) і `calendarOverlaps` (3.3) через точку входу, зафіксовану в 3.1. До КТ-2 (28.11) обидві частини злиті, тож результат COMPLETED валідний (`overlapOverviewComplete = true`); тест-функції для категорій і для перетинів Т1 розділяє в 3.2 (§11).

### 6.4. Категоризація (3.4)

- Накладку груп визначає предикат `overlap.py` із 3.2, без власної копії.
- Область перевірки — `domain-model.md` §6.1, §4: враховуються COMPLETE-групи; `NO_SCHEDULED_CLASSES` вибору не потребує, а її групи (якщо є) не входять до `uncheckedGroupIds` і не отримують `UNCHECKED` (`domain-model.md` §3.5); дисципліни без COMPLETE-груп — у `unaccountedDisciplineIds`; неповні групи інших дисциплін — у `uncheckedGroupIds` з `UNCHECKED`; `coverage` — за `api.md` §7 «VERIFIED_SUBSET».
- Пошук — backtracking з раннім відкиданням конфліктних часткових виборів (ADR-0006). Повний перебір декартового добутку не є вимогою. Перший знайдений вибір не завершує категоризацію: кожна COMPLETE-група отримує доведене `FEASIBLE` або `NOT_FEASIBLE` (US-17).
- Категорії, `qualification`, `admissibleGroupCount` — `domain-model.md` §6.2 і `api.md` §8 `DisciplineAnalysis`. `ONLY_COMPATIBLE` лише за `FULL`. За `PARTIAL` одна допустима група має `category = null` і `ONLY_VERIFIED_OPTION`; правило діє для всього результату.
- Типи замін і контекст — `domain-model.md` §6.3–§6.4, `api.md` §8. Опорний набір детермінований (НП-4; тест у §11.3). Група опорного набору має `replacementType = null`. `conditions` перелічує всі незмінювані враховані дисципліни із заняттями. Пакет — один перевірений приклад (`isExample = true`).

### 6.5. Немає рішення, неминучість, таймаут (3.5)

- Якщо F = ∅ — локальний розбір П-1 (`requirements.md` П-1, НП-10; `domain-model.md` §7): `classificationMode = LOCAL`, той самий набір категорій. Конфліктні дисципліни не вилучаються.
  - Цільова група без локально допустимого вибору — `NOT_FEASIBLE` у `LOCAL` («Немає безконфліктного варіанта — локально за П-1»); дисципліна без жодної такої групи — `NO_CONFLICT_FREE_GROUP` (`requirements.md` §6.4, §6.5, §6.8; `api.md` §8).
  - Підказка до перевірки на D3.1/D3.2/D5.1/D5.3: за формулюванням П-1 конфлікти між іншими дисциплінами дозволені. Тому для цільової групи достатньо, щоб вона не мала внутрішньої накладки й у кожній іншій врахованій дисципліні знайшлася COMPLETE-група без накладки з нею.
  - Локальні пакети мають `remainingConflicts` (`api.md` §8 `ChangePackage`, `ConflictDTO`).
- Фіксовані лекції дисциплін без вибору групи (чи без груп) і `forcedConflicts` («неминучий за будь-якої групи») — рішення Т1, 2026-12-02 (`domain-model.md` §4, §9; `api.md` §8; `backend/app/domain/analysis/fixed.py`, `forced.py`).
- `isInevitable`/`proofScope` — `domain-model.md` §9, `api.md` §8: `true` / `FULL_PLAN` за `FULL`; за `PARTIAL` — `true` лише з `VERIFIED_SUBSET` для пари повністю перевірених врахованих дисциплін (рішення Т1, 03.12, issue #210), інакше `null`; для `ALTERNATIVE_GROUPS` і пар поза областю — `null`/`null`; для `FIXED_LECTURES` — як для пари обов'язкових занять (`true` за `FULL`; за `PARTIAL` — за тими самими умовами, що й для інших пар). Сам факт F = ∅ не робить пари неминучими.
- Таймаут — ADR-0006, `api.md` §8 «TIMED_OUT»:
  - `POST /analysis` — звичайна функція `def` (пул потоків FastAPI, не event loop); зупинка — лише перевірки `deadline` усередині кожного циклу пошуку, категоризації, П-1 і перевірки перетинів. Між перевірками немає необмежених ділянок (`api.md` §7 «Обчислення»).
  - `NO_COMPATIBLE_SOLUTION` при таймауті не встановлюється. `COMPATIBLE_SELECTION_FOUND` дозволений лише за вже знайденого набору.
  - Рішення зрізу (обов'язковий мінімум): при `TIMED_OUT` `details = null`. Це допускають `api.md` §9.3 і `data-model.md` §5 («TIMED_OUT допускає payload = NULL»). Календар за `TIMED_OUT` Епік 5 будує з `InputDTO` без позначок перетинів. Проміжні `details` — «Якщо лишиться час».

### 6.6. Запуск і актуальність (3.6)

- Транзакції «Початок» і «Завершення» — `api.md` §7 покроково, з `load_active(..., for_update=True)` на `sessions` і `FOR UPDATE` на `analysis_results`. Обчислення виконується між ними, поза транзакцією, без утримання блокування.
- Порядок перевірок (`api.md` §7): сесія й `If-Match` → `ANALYSIS_IN_PROGRESS` → `PLAN_LIST_NOT_CONFIRMED` → `INPUT_NOT_READY` → `INPUT_INCOMPLETE`; повертається перша порушена. Усі вони — до очищення результату; помилка залишає чинний запис незмінним.
- Технічна помилка після «Початку»: запис `FAILED` з `error.code = INTERNAL_ERROR`, сам `POST` — HTTP 500 `INTERNAL_ERROR`; `GET /analysis` далі показує `FAILED` (`api.md` §7).
- Строк сесії (`touch`) продовжується лише в успішній транзакції «Завершення». Запуск, що завершився 409, строк не продовжує (`api.md` §2).
- Скидання при зміні входу — в одному місці, `services/access.py: run_mutation` (через нього проходять усі мутації): якщо рядок існує — `NOT_CALCULATED`, `input_revision` = нова ревізія, очищення обчислених полів, `run_id` і lease, `resultReset = true`; якщо рядка немає — він не створюється (`api.md` §2, §3).
- Сплив lease без термінального стану → атомарний перехід у `FAILED` з `ANALYSIS_INTERRUPTED` під час наступного звернення: `POST /analysis`, `GET /analysis` або `GET /session` (ADR-0010, `api.md` §7). Власний сплив lease до «Завершення» — §14.2.
- Бюджет (15 с) і lease (20 с) — константи сервісу, які тести можуть підмінити. Нових змінних середовища епік не додає.

### 6.7. Орієнтири запису (Бажано)

За `api.md` §8 `RegistrationHint`, `domain-model.md` §10, US-22: лише `COMPLETED` + `classificationComplete` + `COMPATIBLE_SELECTION_FOUND`; для локального розбору й `TIMED_OUT` — `[]`; без `rank`, рівнозначні — без черги; кількість — різні допустимі групи.

### 6.8. Якщо ядро запізнюється (КТ-2)

Обсяг не скорочується. Якщо 28.11 D1/D2 не проходять (3.4 не зелена), Т1 і ГР за `docs/epics/README.md` §4 («Перерозподіл замість вирізання») підключають Т1 до ядра, а 3.7 (US-22) стартує одразу після зеленої 3.4 — це залежність, а не відмова від US-22. Мінімум П-1, якого вимагають тести 3.2 (локальні категорії й `SINGLE` для D3.1/D3.2, `NO_CONFLICT_FREE_GROUP`, `isInevitable` для D3.1/D3.2/D5.1/D5.3), обов'язковий в усіх випадках. Тести при цьому не змінюються. Якщо після перерозподілу щось однаково не вміщується до 02.12, рішення про Post-MVP ухвалює команда із записом у Scope Status.

## 7. Обмеження — «Не робити»

- Не перетворювати контекстне твердження на безумовне. `SINGLE` і пакет завжди мають явні `fromGroupId`/`changes` і повні `conditions`. «Можна змінити окремо» не означає сумісності з будь-якими групами (ADR-0007 §5).
- Не називати пакет мінімальним, єдиним чи неминучим і не шукати «найкращий» пакет: MVP цього не вимагає (`api.md` §8 `ChangePackage`).
- Не вимагати й не реалізовувати повний перебір як умову коректності. Не матеріалізувати всі комбінації чи повну матрицю пар.
- Не вважати клієнтський таймаут, `AbortController`, `asyncio.wait_for`/`asyncio.timeout` чи `Promise.race` зупинкою обчислення: таймаут — лише серверна перевірка `deadline` усередині обходу (ADR-0006).
- Не виводити приклад плану, опорний набір чи «діагностичну комбінацію» в API. Не звужувати каталог до `includedGroupIds`.
- Не оголошувати `UNCHECKED`-групу несумісною й не ставити `ONLY_COMPATIBLE` за `PARTIAL`. Не встановлювати `isInevitable = true` за `PARTIAL`, якщо в дисципліні одного із занять пари є неперевірена група або дисципліну не враховано; інакше лише з `VERIFIED_SUBSET` (issue #210).
- Не розміщувати бізнес-логіку в `api/` і frontend. Не дублювати правила категоризації на клієнті.
- Не редагувати вручну `shared/openapi.json` і `shared/src/api.d.ts` — лише `npm run gen:api`. Не змінювати застосовані міграції `0001`–`0003`.
- Після фіксації тести не змінювати й не пропускати (`skip`/`xfail`). Якщо тест здається хибним, зупинитися й написати Т1.
- Не змінювати `requirements.md`, ADR і контракти мовчки: розбіжність — у §14.
- Не використовувати персональні дані й `local-samples/` у тестах, логах і PR. Не логувати `payload`, секрет сесії, вміст занять.

## 8. Дані й міграції

| Міграція | Зміст |
| --- | --- |
| `0004` | Створює `analysis_results` за `data-model.md` §5: поля, `UNIQUE(session_id)`, `FK … ON DELETE CASCADE`, усі перелічені CHECK-обмеження станів. CHECK на шлях усередині JSONB (зокрема `details.overlapOverviewComplete`) серед обмежень немає (§14.5). `downgrade` видаляє таблицю |

- Перед створенням перевірити `alembic heads` (одна голова; Епіки 2, 4 і 8 можуть додавати свої міграції — номер уточнюється під час злиття).
- `db/models.py` доповнюється `AnalysisResultRow`; оновлюється коментар про відсутність таблиці.
- Старих результатів немає, тому конвертація за `data-model.md` §5.3 не потрібна.
- Перевірки всередині JSONB (структура `StoredAnalysisPayload` версії 2) виконує сервіс (`data-model.md` §10). SQL CHECK на `details.overlapOverviewComplete` не додається (рішення §14.5).
- Міграцію на спільну БД `dev` застосовує лише ГР.
- Нових залежностей backend і frontend епік не вимагає.

## 9. Орієнтовна структура коду

Назви файлів можна уточнити. Шари й напрям залежностей обов'язкові.

| Шар | Файл | Вміст |
| --- | --- | --- |
| schemas | `backend/app/schemas/analysis.py` | DTO §8, тіло запиту, внутрішній `StoredAnalysisPayload` (3.1) |
| db | `backend/app/db/models.py`, `backend/migrations/versions/0004_…py` | `AnalysisResultRow`, міграція (3.1) |
| domain | `backend/app/domain/analysis/__init__.py` | `analyze(snapshot, scope, deadline)` — вхідна точка (3.1) |
| domain | `…/analysis/model.py` | Знімок входу, протокол `deadline` (3.1) |
| domain | `…/analysis/overlap.py` | Предикат накладки (3.2, Т1; ГР використовує в 3.4) |
| domain | `…/analysis/calendar_overlaps.py` | `calendarOverlaps`, `kind` (3.3, Т1) |
| domain | `…/analysis/search.py`, `…/analysis/categories.py` | Пошук, `compatibility`, категорії, опорний набір, `SINGLE`, пакети (3.4, ГР) |
| domain | `…/analysis/local.py`, `…/analysis/inevitability.py` | П-1, `remainingConflicts`, `isInevitable` (3.5, ГР) |
| domain | `…/analysis/hints.py` | `RegistrationHint` (3.7, Бажано) |
| repositories | `backend/app/repositories/analysis.py` | Доступ до `analysis_results` (3.6) |
| services | `backend/app/services/analysis.py`; правки `access.py`, `input.py` (`session_state_dto`), `manual.py`, `files.py` (`result_reset`) | Запуск, lease, скидання (3.6) |
| api | `backend/app/api/analysis.py`, реєстрація в `backend/app/main.py` | `GET /analysis` (3.1), `POST /analysis` (3.6) |

## 10. Порядок реалізації

1. 3.1 (23.11) — спершу окремий коміт Т1 з оновленим `test_head_schema` і тестами міграції `0004`; далі контракт, `GET /analysis` (`data = null`), міграція, сигнатура `domain`, `npm run gen:api`. Рев'ю Т1 на відповідність `api.md` §8 і `data-model.md` §5.
2. 3.2 (24.11) — Т1 пише й фіксує тести §11 (правило фіксації — §11) і передає ГР предикат накладки `overlap.py` (його тести зелені).
3. 3.3 (27.11) — Т1: `calendarOverlaps` (тести `test_analysis_overlaps.py` зелені); PR у `domain/` переглядає ГР.
4. 3.4 (27.11) — категоризація (ГР) на предикаті з 3.2: зелені категорії й `compatibility` для D1, D1-зміна, D2.1, D2.2, D4, D5, D5.2.
5. 3.6 (28.11) — `POST /analysis` і запуск: спершу на підміненій функції `analyze` (тести запуску не залежать від алгоритму), потім на реальній `analyze` після 3.3 і 3.4; Епік 2 злитий 26.11, тож є час на наскрізні тести.
6. 3.5 (29.11) — П-1, `isInevitable`, `TIMED_OUT` (ГР): зелені D3.1, D3.2, D5.1, D5.3, тести таймауту.
7. 30.11 — інтеграція `analyze` (категорії + перетини + П-1), наскрізні тести API (після злиття Епіку 2), приймання 3.8.
8. Хвиля 2 (3.7, 01.12): US-22. Стартує, щойно 3.4 зелена (залежність), і не вирізається.

## 11. План тестування

Тести пише **Т1** до 24.11 (тести міграції `0004` — до 23.11, разом із 3.1), зокрема й тести 3.3: Т1 сама реалізує 3.3 (27.11), тому тести `calendarOverlaps` фіксуються окремим першим комітом до реалізації й не змінюються під неї. Т1 розділяє перевірки категорій/`compatibility` (зеленіють після 3.4, 27.11) і перетинів та інваріантів (після 3.3, 27.11) у різні тест-функції. Фіксація (`docs/epics/README.md` §6): тести кожної частини — окремий перший коміт у її гілці; у `main` вони зливаються разом із реалізацією, що робить їх зеленими, без `skip`/`xfail`. Коміт із тестами рев'юють ГР (сумісність із сигнатурою `domain`) і Р1 (ШІ-рев'ю). Після фіксації тести не змінюються; виняток — рішення Т1, записане в PR. Тести `domain/` не потребують БД, тести API — лише `TEST_DATABASE_URL` (`first-scenario.md` §9). Файли в `backend/tests/`: `test_analysis_overlaps.py` (предикат — 3.2, `calendarOverlaps` — 3.3), `test_analysis_examples.py` і допоміжний `analysis_examples.py` (D1–D5, інваріанти), `test_analysis_timeout.py` (таймаут, детермінізм), `test_api_analysis.py` (3.6, наскрізні), `test_migration_0004.py`.

### 11.1. Як перетворити контрольні приклади на тести

- **Domain** (`backend/tests/test_analysis_examples.py` + допоміжний модуль `backend/tests/analysis_examples.py`):
  - кожен набір описується таблицею з `requirements.md` §6: дисципліна, група, тип, день (пн = 1), час, тижні;
  - ID — детерміновані UUID від читабельних імен (`uuid5`), щоб твердження писалися як «А1», «Б2»;
  - спільна лекція — одне заняття з `groupIds` усіх груп дисципліни;
  - «Не визначено» — `weeks = null`, група `UNCHECKED_MISSING_DATA`;
  - виклик `analyze(...)` із `scope = FULL` (D4 до уточнення — `VERIFIED_SUBSET`) і `deadline`, що не спливає.
- **Контекст і пакети:** опорний набір не задається тестом (D2.1 допускає {Б1, В1, Е2} або {Б2, В2, Е2}). Тест перевіряє, що неопорні групи мають очікуваний тип, а контекст достовірний: незалежна мінімальна перевірка накладок у тестовому модулі (не код продукту) підтверджує, що `conditions` + `toGroupId` (для GLOBAL `SINGLE`) і `conditions` + усі `changes.toGroupId` (для GLOBAL-пакета) утворюють повний вибір без накладок.
- **API** (`backend/tests/test_api_analysis.py`): сесія з `weekCount = 14` (для D5 можна `SUMMER` — в еталонному ІНП 2 дисципліни) → ІНП-фікстура → дисципліни семестру; зайвим дисциплінам ІНП — `PUT /disciplines/{id}/attendance` (NO_SCHEDULED_CLASSES), щоб покриття було FULL; групи й заняття — наявними `POST /disciplines/{id}/groups`, `/lessons`; підтвердження груп і переліку (Епік 2); `POST /analysis`, `GET /analysis`. Наскрізно перевіряються щонайменше D1, D3.1 і часткове покриття. Для часткового: група А2 додана, але не підтверджена — це наближення D4 без невідомих тижнів, бо ручне заняття вимагає тижні.
- **Порівняння результатів:** генеровані `ChangePackage.id`, `calculatedAt` і `AnalysisDTO.id` не порівнюються як значення. Перевіряється посилальна цілісність `packageIds` ↔ `linkedPackages`.

### 11.2. Контрольний приклад → очікувані категорії й стани

Лише те, що записано в `requirements.md` §6. Відповідність позначень полям (словник §6.0, `api.md` §8): «Єдина сумісна група» → категорія дисципліни `ONLY_COMPATIBLE`, група `FEASIBLE`; «Можна змінити окремо» → `INDEPENDENT`; «Пов'язані групи» → `LINKED`; «Немає безконфліктного варіанта» → група `NOT_FEASIBLE`; «Немає груп без накладок» → `NO_CONFLICT_FREE_GROUP`; «Єдина серед перевірених варіантів» → `category = null`, `qualification = ONLY_VERIFIED_OPTION`; «Не перевірено через неповні дані» → `UNCHECKED`; «— локально за П-1» → `classificationMode = LOCAL` (для D3.1, D3.2, D5.1, D5.3 — у всіх дисциплін, зокрема А, Б, X, Y); «Сумісний вибір знайдено» → `COMPATIBLE_SELECTION_FOUND`; «Сумісного рішення немає» / «Повного сумісного вибору немає» → `NO_COMPATIBLE_SOLUTION`. Перетини з `true` мають `proofScope = FULL_PLAN`. Для всіх рядків `executionStatus = COMPLETED`.

| Набір | `outcome` / `coverage` | Дисципліни й групи | Перетини | Інше з §6 |
| --- | --- | --- | --- | --- |
| D1 | `COMPATIBLE_SELECTION_FOUND` / `FULL` | А, Б — «Можна змінити окремо» (А1↔А2, Б1↔Б2 без інших змін); Е — «Єдина сумісна група» (Е1) | Немає (`calendarOverlaps = []`) | Лекція А — одне заняття для А1 і А2, без конфлікту із собою; каталог: 5 практичних груп і 1 лекція |
| D1 після зміни (Б2 → пт 10:20–11:40, новий запуск) | `COMPATIBLE_SELECTION_FOUND` / `FULL` | Б2 — «Немає безконфліктного варіанта»; Б1 — «Єдина сумісна група»; А1, А2, Е1 без змін | Б2 — лекція А (різні дисципліни); не неминуча для набору (`isInevitable ≠ true`) | Заміна А1↔А2 цю накладку не усуває |
| D2.1 | `COMPATIBLE_SELECTION_FOUND` / `FULL` | Б1, Б2, В1, В2 — «Пов'язані групи»; Е1 — «Немає безконфліктного варіанта»; Е2 — «Єдина сумісна група» | Б1–В2, Б2–В1; Е1 конфліктує з понеділковою групою Б або В | Пакет «Б1→Б2, В1→В2» за Е2 (або зворотний — за протилежного опорного контексту); для Е1 неминучість пар не стверджується |
| D2.2 | `COMPATIBLE_SELECTION_FOUND` / `FULL` | Б2, В2, Е2 — «Єдина сумісна група»; Б1, В1, Е1 — «Немає безконфліктного варіанта» (глобально) | Нова пряма накладка Б1 (чт) — Е2 (чт) | Б і В більше не «Пов'язані групи»; єдиний сумісний вибір {Б2, В2, Е2} |
| D3.1 | `NO_COMPATIBLE_SOLUTION` / `FULL` | А, Б — «Немає груп без накладок» (`NO_CONFLICT_FREE_GROUP`); А1, Б1 — «Немає безконфліктного варіанта — локально за П-1» (`NOT_FEASIBLE`); В1, В2 — «Можна змінити окремо — локально за П-1»; Е1 — «Єдина сумісна група — локально за П-1» | А1–Б1: пн 09:00–09:50, тижні 1–14, `CROSS_DISCIPLINE`, `true` | Заміна В1↔В2 не усуває А1–Б1; локальні категорії не подаються як доказ глобальної сумісності |
| D3.2 | `NO_COMPATIBLE_SOLUTION` / `FULL` | Як у D3.1 | Лекція А — лекція Б: пн 09:00–09:50, тижні 1–14, `CROSS_DISCIPLINE`, `true`; А1 і Б1 між собою не перетинаються | Лекції без категорій вибору; каталог: 5 практичних груп і 2 лекції по одному запису |
| D4 до уточнення | `COMPATIBLE_SELECTION_FOUND` / `PARTIAL`, `classificationComplete = true` | А1, Б1 — «Єдина серед перевірених варіантів»; А2 — «Не перевірено через неповні дані» | Для пари А2–Б1 не встановлено ні накладки, ні її відсутності | А2 у каталозі; `ONLY_COMPATIBLE` не використовується жодного разу |
| D4 після (тижні А2 = 8–14) | `COMPATIBLE_SELECTION_FOUND` / `FULL` | А1, А2 — «Можна змінити окремо»; Б1 — «Єдина сумісна група» | А2–Б1 не перетинаються (немає спільних тижнів) | Між кроками: зміна → `NOT_CALCULATED`, `UNDETERMINED`, ревізія +1, без автозапуску |
| D5 | `COMPATIBLE_SELECTION_FOUND` / `FULL` | X1, Y1 — «Єдина сумісна група» | Немає (тижні 1–7 і 8–14) | — |
| D5.1 (Y1: тижні 7–14) | `NO_COMPATIBLE_SOLUTION` / `FULL` | X, Y — «Немає груп без накладок»; X1, Y1 — «Немає безконфліктного варіанта — локально за П-1» | Пн 08:30–09:50, тиждень 7, `true` | — |
| D5.2 (Y1: 1–7, 09:50–11:10) | `COMPATIBLE_SELECTION_FOUND` / `FULL` | X1, Y1 — «Єдина сумісна група» | Немає (суміжні) | — |
| D5.3 (Y1: 1–7, 09:40–11:00) | `NO_COMPATIBLE_SOLUTION` / `FULL` | X, Y — «Немає груп без накладок»; X1, Y1 — «Немає безконфліктного варіанта — локально за П-1» | Пн 09:40–09:50, тижні 1–7, `true` | — |

### 11.3. Інші тести

| Рівень | Що перевіряється | Дані |
| --- | --- | --- |
| Domain: інваріанти | Для кожного результату 11.2 — інваріанти `api.md` §8: стани `COMPLETED`; правила `CalendarOverlapDTO` (різні ID, пара унікальна, спільний день, `start < end`, непорожній перетин тижнів, обидва в каталозі); `SINGLE`/`LINKED`/`null` і їхні поля; `changes` ∩ `conditions` = ∅; GLOBAL-пакет має `remainingConflicts = []`; за `PARTIAL` немає `true` і `FULL_PLAN`; `registrationGuide = []` поза умовами §6.7; каталог містить усі групи | набори 11.2 |
| Domain: накладки | Предикат: суміжні, без спільних тижнів, нульовий перетин; `ALTERNATIVE_GROUPS` (`null`/`null`); `FIXED_LECTURES` (дві лекції дисципліни без груп); `INTERNAL_GROUP` для лекції й практичного однієї групи (`jointGroupIds`, група недопустима); невідомі тижні не дають пари (US-23, Gherkin) | малі набори за сценаріями US-23 |
| Domain: попередження | `warnings` за таблицею `api.md` §8 «ResultWarning» (рішення Т1, 23.11): для кожного коду — набір умов → код і `disciplineIds`. `PARTIAL_DATA` — D4 (невраховані й `UNCHECKED`); `NO_SOLUTION_IN_SCOPE` — `NO_COMPATIBLE_SOLUTION` за `PARTIAL` (похідний від D3.1 набір з доданою неповною дисципліною: набору в `requirements.md` §6 немає, його задає тест); `LOCAL_CLASSIFICATION` — D3.1/D3.2; `TIME_LIMIT` — `TIMED_OUT`; `SINGLE_REPLACEMENTS_NOT_COMPOSABLE` — D1 (А і Б із окремими замінами); `CHECK_INTERNAL_GROUP_CONFLICT` — набір із парою `INTERNAL_GROUP`. Негативні: за повних даних із спільним рішенням `warnings` не містить `PARTIAL_DATA`, `NO_SOLUTION_IN_SCOPE`, `LOCAL_CLASSIFICATION`, `TIME_LIMIT` | набори 11.2 |
| Domain: змішаний випадок | Дисципліна з `SINGLE`- і `LINKED`-альтернативами має `LINKED` (US-21, Gherkin «Змішаний випадок») | набір за сценарієм |
| Domain: таймаут | `deadline`, що спливає одразу або після N перевірок: `TIMED_OUT`, `classificationComplete = false`, немає `NO_COMPATIBLE_SOLUTION`; якщо `details ≠ null`, то немає остаточних категорій, `linkedPackages = []`, `registrationGuide = []`. Штучно важкий набір із бюджетом 0,5 с завершується не пізніше ніж за бюджет + 1 с | згенерований набір |
| Domain: детермінізм | Два запуски на тому самому знімку дають однакові категорії, `compatibility`, контексти й пакети (без генерованих ID). Перестановка порядку списків входу не змінює категорій і `compatibility` (НП-4) | D1, D2.1 |
| API: запуск | `POST` без `If-Match` → 428, застарілий → 412; `PLAN_LIST_NOT_CONFIRMED`, `INPUT_NOT_READY`, `INPUT_INCOMPLETE` (FULL за неповних даних) — кожна окремо й комбінації на порядок `api.md` §7 (повертається перша порушена), результат не змінено. `GET /analysis` до запуску → `data = null`, `analysisState = NOT_STARTED` (з 3.1). Після запуску перезавантаження повертає той самий результат без перерахунку. Підмінений `analyze` кидає виняток → `POST` дає 500 `INTERNAL_ERROR`, `GET` — `FAILED` з `INTERNAL_ERROR` | — |
| API: lease і гонки | Рядок у `RUNNING` із чинним lease → `POST` дає 409 `ANALYSIS_IN_PROGRESS`. Lease у минулому → `GET /analysis` дає `FAILED` + `ANALYSIS_INTERRUPTED` при HTTP 200; `GET /session` — `analysisState = FAILED`; `POST` закриває старий запуск і стартує новий. Мутація під час підміненого `analyze` (окреме з'єднання) → 409 `INPUT_CHANGED_DURING_ANALYSIS`, запис `NOT_CALCULATED`, старий запуск нічого не записав | підміна `analyze` |
| API: актуальність | Успішна мутація після `COMPLETED` → `resultReset = true`, `NOT_CALCULATED`, `AnalysisDTO.inputRevision` = нова ревізія, аналіз не запущено; no-op і 4xx результат не чіпають; сесія B не бачить результату A (404) | — |
| API: приватність | Публічний JSON не містить `referenceSelection`, `currentSelection`, `exampleKind`, `resultingSelection`, секрету сесії | — |
| Міграції (3.1) | Оновлений Т1 `test_head_schema`: `analysis_results` є в голові; `upgrade head` / `downgrade` для `0004`; одна голова; CHECK відхиляють `RUNNING` без `run_id`, `COMPLETED` з `classification_complete = false`, `FAILED` без `error`, `NOT_CALCULATED` з `payload`; каскадне видалення із сесією; тест не перевіряє CHECK на JSONB (його немає, §14.5) | — |

## 12. Результат і критерії готовності

Т1 перевіряє при прийманні кожної частини й епіку:

- [ ] Позиції «Обов'язково» реалізовані; поведінка відповідає §6.
- [ ] Тести §11 зелені й не змінювалися після фіксації (порівняти з комітом фіксації); `skip`/`xfail` немає.
- [ ] `npm run check` зелений локально; CI на PR зелений.
- [ ] `npm run gen:api` не залишає змін у git; `shared/` згенеровано, не відредаговано вручну.
- [ ] `domain/analysis/` не імпортує БД, сервіси й FastAPI (перевірити `grep`); бізнес-логіки в `api/` немає.
- [ ] Міграція `0004` застосовується на чистій БД і відкочується; голова одна.
- [ ] У відповідях немає опорного набору, прикладу плану, тверджень про мінімальність пакета й безумовних контекстів.
- [ ] Ручна перевірка через Swagger (`/docs`) або `curl` на локальному `npm run dev`: сесія, ІНП і підтверджені групи за D1 → `POST /analysis` дає категорії за 11.2 → `GET /analysis` після перезапуску backend повертає той самий результат → нове ручне заняття дає `NOT_CALCULATED` → повторний запуск перезаписує результат.
- [ ] Відкриті питання §14, що стосуються злитої частини, закрито рішенням Т1 або винесено в Scope Status.

## 13. ШІ-рев'ю та приймання

- PR рев'юїть розробниця, яка його не писала: backend-PR ГР і Т1 — Р1; PR тестів Т1 — Р1 і ГР. PR Т1 у `domain/` (предикат 3.2, `calendarOverlaps` 3.3) змістовно переглядає ГР; PR ГР у `domain/` (3.4, 3.5) — Т1 як власниця.
- Інструменти: агент `architect-reviewer` (передати йому шлях `docs/epics/03-analysis.md` як межі епіку) і Copilot.
- Звіт публікується коментарем у PR (`gh pr comment`) протягом доби. Для кожного зауваження зазначено: виправлено, відхилено з поясненням або відкладено. Суттєві зауваження виправляються до злиття.
- Фокус рев'ю: перелік §7; відповідність назв полів `api.md` §8; перевірки `deadline` усередині циклів; транзакції без утримання блокування під час обчислення; відсутність логування даних.
- Показові випадки «нейрослопу» (вигадані поля, безумовні твердження, «мінімальний пакет», клієнтський таймаут як зупинка) додаються в `docs/demo/ai-reflection.md` (`AGENTS.md` §7); журнал `prompts/` не ведеться.
- Після рев'ю Т1 приймає PR за §12 і зливає. PR Т1 у `domain/` не зливається без рев'ю ГР; 3.3 Т1 приймає за §12 лише після нього.

## 14. Відкриті питання

Питання 1–4 і 6 закрито 23.11 (Т1), п. 5 — 22.11; п. 7 закрито 28.11 (Т1); пп. 8–9 (з рев'ю #136) закрито 23.11 (Т1). Питання про `test_head_schema`, заглушку `501`, термінологію «Обчислення», порядок помилок, технічну помилку `POST`, позначки D3/D5, `kind` лекцій D3.2, «наступне звернення» при спливі lease і фіксацію тестів закрито рішеннями 21.11 (див. §6, §11).

1. **Умови `ResultWarning`.** `api.md` §8 визначає умову лише для `OVERLAP_OVERVIEW_NOT_FINISHED`; для решти кодів умови й `disciplineIds` не описано. **Пропозиція:** `PARTIAL_DATA` — `coverage = PARTIAL` (`disciplineIds` — неврахованих і з `UNCHECKED`-групами); `NO_SOLUTION_IN_SCOPE` — `NO_COMPATIBLE_SOLUTION` за `PARTIAL` (п. 3); `LOCAL_CLASSIFICATION` — є дисципліни з `LOCAL`; `TIME_LIMIT` — `TIMED_OUT`; `SINGLE_REPLACEMENTS_NOT_COMPOSABLE` — `SINGLE`-альтернативи мають щонайменше дві дисципліни (`AGENTS.md` §6); `CHECK_INTERNAL_GROUP_CONFLICT` — є пара `INTERNAL_GROUP` (дисципліни цих груп). **Закрито 23.11 (Т1):** пропозицію прийнято; таблицю умов внесено в `api.md` §8 «ResultWarning». Тести попереджень (§11.3) входять у 3.2.
2. **Власний сплив lease до «Завершення».** `api.md` §7 «Завершення», крок 4, вимагає чинний lease, але не визначає відповідь, якщо він сплив (бюджет 15 с < lease 20 с, тож це випадок зависання). **Пропозиція:** якщо рядок ще `RUNNING` з тим самим `run_id` — записати `FAILED` з `ANALYSIS_INTERRUPTED` і повернути 500 `ANALYSIS_INTERRUPTED` (`api.md` §11); якщо вже почато інший запуск — 409 `ANALYSIS_IN_PROGRESS`; результат не записується в жодному разі (ADR-0010). **Закрито 23.11 (Т1):** пропозицію прийнято; внесено в `api.md` §7 «Завершення» і `system.html`. Тест — у `test_api_analysis.py` (§11.3, «API: lease і гонки»).
3. **`NO_COMPATIBLE_SOLUTION` за `PARTIAL`.** US-24.1 дозволяє статус «Сумісного рішення немає» лише за повних даних, а `api.md` §8 цю комбінацію не забороняє й має `NO_SOLUTION_IN_SCOPE`; П-1 описує гілку для часткових даних. **Пропозиція:** комбінація допустима й означає «немає в перевіреній частині»: попередження `NO_SOLUTION_IN_SCOPE`, локальні категорії з позначкою «лише для перевіреної частини», жодного `isInevitable = true`; UI показує «Частковий аналіз» (НП-4), а не безумовне «Сумісного рішення немає». **Закрито 23.11 (Т1):** пропозицію прийнято; внесено в `domain-model.md` §8 і `api.md` §8 «ResultWarning».
4. **Канонічний порядок `lessonIds`.** `api.md` §8 вимагає «канонічно впорядковану» пару без визначення порядку. **Пропозиція:** за зростанням рядкового значення UUID; тести порівнюють пари як невпорядковані множини, а порядок перевіряють лише в інваріанті. **Закрито 23.11 (Т1):** пропозицію прийнято; внесено в `api.md` §8 «CalendarOverlapDTO».
5. **CHECK на JSONB — закрито 22.11 (Т1).** `data-model.md` §5 перелічує «COMPLETED вимагає `details.overlapOverviewComplete = true`» серед обмежень таблиці, але там само сказано, що умови всередині JSONB перевіряє сервіс. **Рішення:** лише сервісна перевірка (`data-model.md` §10) і тест domain/service; SQL CHECK по шляху JSONB не додається, тест міграції його не перевіряє. Уточнення внесено в `data-model.md` §5. Міграція `0004` створює лише CHECK зі списку в `data-model.md` §5, без умов за шляхом усередині JSONB.
6. **`isInevitable` для пар, не описаних у §6** (D1 після зміни, D2.1, D2.2). `domain-model.md` §9 допускає `false` за доведеної усувності. **Пропозиція:** `false` не обов'язкове; тести перевіряють лише «не `true`», а якщо встановлено `false`, інваріантний тест перевіряє наявність перевіреної комбінації без цієї пари. **Закрито 23.11 (Т1):** пропозицію прийнято; внесено в `domain-model.md` §9 і `api.md` §8 «CalendarOverlapDTO». **Уточнено 02.12 (Т1, рев'ю PR #200):** за F = ∅ перевірена комбінація без пари може мати інші накладки (US-23, сценарій «Конкретної пари можна уникнути попри відсутність спільного рішення»); реалізація встановлює `false` за F = ∅ лише за достатньої умови П-1 (інша COMPLETE-група дисципліни пари, що не містить заняття й локально допустима), інакше `null`. Інваріантний тест за F = ∅ додатково вимагає такої групи.
7. **`RegistrationHint` для `ONLY_VERIFIED_OPTION`** (Бажано). `api.md` §8 забороняє лише «безумовну» позначку `FIRST_BY_LIMITED_CHOICE`. **Пропозиція:** допустима з `proofScope = VERIFIED_SUBSET` і позначкою «лише для перевіреної частини» (`AGENTS.md` §6 «Орієнтири запису»). Обов'язкових тестів не стосується. **Закрито 28.11 (Т1; рішення координаторки від 28.11 підтверджено Т1):** пропозицію прийнято; внесено в `api.md` §8 «RegistrationHint» і `domain-model.md` §10. Позначка «Першочергово за обмеженістю вибору» лишається в `message` підказки `FIRST_BY_LIMITED_CHOICE`.
8. **`NO_SCHEDULED_CLASSES` в `AnalysisScope.includedDisciplineIds`.** `domain-model.md` §4 і `02-input-confirmation.md` вважають таку дисципліну врахованою (вона є в `includedDisciplineIds` при `POST /input/confirm`), а `AnalysisScope` у 3.4 її не містить: вибору групи вона не потребує, тож не входить ні в `includedDisciplineIds`, ні в `unaccountedDisciplineIds` (у `disciplineAnalysis` — `NO_GROUP_CHOICE`). Контракт `AnalysisScope` цього прямо не регламентує. **Варіанти:** включати її в `includedDisciplineIds` (правка лише в `scope.py`, групи в `includedGroupIds` не потрапляють) або зафіксувати поточну поведінку в `domain-model.md` §4. Тест — у 3.8 (#101). **Закрито 23.11 (Т1):** варіант «включати»: `includedDisciplineIds` = дисципліни з COMPLETE-групою ∪ `NO_SCHEDULED_CLASSES`, як у `POST /input/confirm`; `includedGroupIds` і пошук без змін. Внесено в `domain-model.md` §4, `api.md` §8 «AnalysisDetails»; правка в `scope.py`.
9. **`compatibility` груп дисципліни `NO_SCHEDULED_CLASSES` у завершеному результаті.** Зараз — `UNDETERMINED`, але за `domain-model.md` §6.1 це «перевірку не завершено», що вводить в оману; `UNCHECKED` для цих груп заборонено (§6.4, `domain-model.md` §3.5), а іншого значення в enum немає. Новий enum без рішення не додається. **Варіанти:** не повертати такі групи в `groupCategories`; лишити `UNDETERMINED` з явним уточненням у `domain-model.md` §6.1; додати значення в контракт. **Закрито 23.11 (Т1):** варіант «лишити `UNDETERMINED` з уточненням»: групи залишаються в `groupCategories` (інваріант тестів Т1: у результаті всі групи знімка), `UNCHECKED` заборонено, нового enum немає. Внесено в `domain-model.md` §6.1 і `api.md` §8 «GroupAnalysis»; клієнт спирається на `qualification = NO_GROUP_CHOICE`.
10. **[Відкрите] Обсяг `remainingConflicts` локальних пакетів (рев'ю PR #173).** `api.md` §8 «ChangePackage» вимагає для LOCAL перелічувати всі конкретні конфлікти після пакета, зокрема конфлікти між іншими дисциплінами, тож обсяг росте як O(пакети × заняття²): на синтетичних наборах ~1 МБ JSON для 20 дисциплін і десятки МБ для 30–40 (виміри ШІ-рев'ю PR #173). Для реального ІНП (до ~12 дисциплін) це не критично, але впливає на розмір `analysis_results.payload` (3.6) і відповіді `GET /analysis` (Епік 5). **Варіанти:** лишити як є й записати межу в `risks.md`; обмежити `remainingConflicts` конфліктами, що зачіпають змінені групи пакета; або перелічувати лише ID пар, а вікна брати з `calendarOverlaps`. До рішення поведінка відповідає контракту. **Вирішує:** Т1, до злиття 3.6.
11. **Фіксовані лекції й `forcedConflicts`.** `domain-model.md` §4, §9 не визначали, чи входять заняття дисципліни `NO_SCHEDULED_CLASSES` до кожного вибору, і не мали блоку «неминучий за будь-якої групи». **Закрито 02.12 (Т1):** (1) фіксованими є лише лекції (`type = LECTURE`) дисциплін зі статусом `NO_SCHEDULED_CLASSES` і дисциплін без жодної повної групи й без позначки (груп немає або всі неперевірені); практичні наявних груп такої дисципліни не фіксовані й в аналіз не входять, але лишаються видимими (групи за епіком 2 §6.2 не видаляються), (2) дисципліна без повних груп й без позначки лишається не врахованою (`PARTIAL_DATA`), але її лекція перевіряється на накладки без `isInevitable = true` за PARTIAL, (3) блок `forcedConflicts` (`ForcedConflict`) будується за `NO_COMPATIBLE_SOLUTION` і завершеного огляду перетинів, поле обов'язкове у відповіді, (4) приклад: «Рівняння» (2 групи), «Якісна» (1 група), «Big Data» (лекція й 1 група): кожна група «Рівняння» перетинається з обов'язковим заняттям, тож блок для «Рівняння», а пара «Якісна ↔ лекція Big Data» — `true`. Внесено в `domain-model.md` §4, §9, `api.md` §8, `requirements.md` (НП-1, US-23), digest, traceability, `system.html`. **Закрито (issue #205):** перетин двох лекцій однієї дисципліни без жодної групи мав `kind = ALTERNATIVE_GROUPS` (реальної групи для `INTERNAL_GROUP` немає) і не позначався в календарі; тепер це окреме значення `FIXED_LECTURES` (`api.md` §8, `domain-model.md` §5.4). **Закрито 03.12 (Т1, issue #210):** заборону `isInevitable = true` за PARTIAL звужено: `true` допустимий з `proofScope = VERIFIED_SUBSET`, якщо обидва заняття пари входять до кожного вибору, а обидві їхні дисципліни враховані й не мають неперевірених груп (неперевірена група іншої дисципліни на пару не впливає); лекція не врахованої дисципліни (без повних груп і без позначки) `true` за PARTIAL не отримує (п. 2 лишається чинним); пара, що стала `true`, не входить до `forcedConflicts`; мітка шапки за PARTIAL — «Неминучі в перевіреній частині». Внесено в `domain-model.md` §4, §9, `api.md` §8, `requirements.md` (US-23), `AGENTS.md` §6, ADR-0007, digest, traceability, `system.html`, `inevitability.py`.
