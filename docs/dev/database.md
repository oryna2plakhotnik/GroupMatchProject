# БД для розробки: спільна `dev`, тести окремо

Правила для команди з кількох розробників на Neon. Рядки підключення — секрет: їх не комітять, не вставляють у чат із ШІ, у загальні канали й на скриншоти.

## 1. Один раз (власник проєкту Neon)

1. Створіть гілку `dev` (Parent: `main`). Її рядок підключення — спільний `DATABASE_URL`.
2. Створіть гілку `test`. У ній на вкладці **Databases** додайте по базі на людину: `test_<ім'я>`. Бази створюються в консолі, а не SQL-запитом.
3. Рядки беріть у діалозі `Connect` **з вимкненим «Connection pooling»**.
4. Передайте команді рядок `dev` і рядки `test_<ім'я>` через захищений канал (менеджер паролів, приватний чат).

Доступ до Neon потрібен лише власнику.

## 2. Рядки підключення

- Префікс `postgresql://` замінюємо на `postgresql+psycopg://`, значення беремо в лапки. Спецсимволи пароля URL-кодуємо.
- Для тестів беремо рядок гілки `test`, де назву бази `neondb` замінено на `test_<ім'я>`.

Кореневий `.env` (у git не потрапляє):

```
DATABASE_URL="postgresql+psycopg://USER:PASS@HOST.neon.tech/neondb?sslmode=require"             # гілка dev, спільний
TEST_DATABASE_URL="postgresql+psycopg://USER:PASS@HOST2.neon.tech/test_<ім'я>?sslmode=require"  # гілка test, ваша база
DB_HEALTH_TIMEOUT_SECONDS=15
```

**Windows:** зберігайте `.env` з кінцями рядків LF (інакше до значень потрапляє зайвий символ), команди `npm run …` виконуйте в Git Bash.

## 3. Правила спільної БД

- Міграції застосовує лише їхній автор (виконавець реалізації епіка): `npm run migrate` зі своєї гілки, після того як вони пройшли на його тестовій БД. Про застосування пише в чат.
- Решта перед `npm run dev` оновлює свою гілку. `npm run dev` сам виконує `alembic upgrade head`; якщо в гілці немає міграції, вже застосованої у спільній БД, буде помилка «Can't locate revision». Це не поломка БД: потрібно `git pull` або merge гілки з міграцією.
- Не виконуйте вручну `DELETE`, `TRUNCATE`, `DROP` у спільній БД без домовленості.
- Дані різних людей співіснують, бо сесії ізольовані за UUID. Для демо створюйте нову сесію.
- Якщо міграція зламала спільну БД, Neon дозволяє відновити гілку на попередній момент часу (вікно історії залежить від плану) або створити `dev` заново.

## 4. Перший запуск

```bash
npm run setup
npm run migrate
npm run dev
curl http://localhost:8000/api/v1/health     # {"status":"ok","database":"ok"}
```

Користуйтеся `npm run …`: кореневий `.env` підтягують скрипти. Для ручного запуску `pytest` чи `alembic` з `backend/` задайте змінні в середовищі.

Перевірка стану БД (Neon `SQL Editor`, гілка `dev`):

```sql
SELECT version_num FROM alembic_version;
SELECT * FROM sessions ORDER BY created_at DESC LIMIT 5;
```

## 5. Тести

- Тести БД виконуються лише на вашій `test_<ім'я>`. Нічого важливого в ній не зберігайте.
- Тести, яким БД не потрібна (парсер, `domain/`), працюють завжди.
- Тести БД відмовляються запускатися, якщо `TEST_DATABASE_URL` порожня, вказує на ту саму базу (хост і назва), що й `DATABASE_URL`, або назва бази не починається з `test_` і не закінчується на `_test` (`docs/epics/first-scenario.md` §9).

## 6. Mac без Neon (необов'язково)

`brew install postgresql@16`; у `.env` лишіть значення за замовчуванням із `.env.example`. `npm run dev` підніме локальну БД на порту 5433. Для тестів:

```bash
npm run db:up
"$(brew --prefix postgresql@16)/bin/psql" -h localhost -p 5433 -U postgres -c "CREATE DATABASE groupmatch_test OWNER groupmatch"
```

і в `.env`: `TEST_DATABASE_URL="postgresql+psycopg://groupmatch:groupmatch@localhost:5433/groupmatch_test"`. На Windows скрипти локальну БД не підтримують.

## 7. Перед демо

За хвилину до показу відкрийте `/api/v1/health`: Neon-гілка «засинає» після простою.
