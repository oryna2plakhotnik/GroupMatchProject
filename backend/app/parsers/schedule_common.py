"""Спільне ядро розбору розкладів XLSX і DOCX (data-model.md §6.3, §6.3.1; епік 4, частина 4.1).

Формати відрізняються лише читанням клітинок: парсер формату знаходить рядок заголовків, поширює об'єднання й
передає рядки таблиці як `RawRow`. Далі правила шаблону — день, час, тижні, група, «курс, викладач», семестр,
дублі й суперечливі лекції — однакові для обох форматів.

Нерозпізнане не вгадується: невідоме значення стає `null` із `Warning`, а не припущенням. Вміст документа не
логується й не потрапляє в повідомлення про помилки: `message` описує лише причину.
"""

import io
import re
import uuid
import zipfile
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from typing import Any

SCHEMA_VERSION = 1
MAX_WEEK = 30

DAY_PREFIXES = (("пон", 1), ("вів", 2), ("сер", 3), ("чет", 4), ("пят", 5), ("суб", 6), ("нед", 7))
_APOSTROPHES = "'’ʼ`"
_APOSTROPHE_GAP_RE = re.compile(rf"\s*[{_APOSTROPHES}]\s*")  # апостроф із пробілами навколо: «П `ятниця»
# Тире, які Word і веб підставляють замість дефіса: U+2010 і U+2011 (нерозривний дефіс), цифрове U+2012, en/em U+2013,
# U+2014, горизонтальна лінія U+2015, мінус U+2212, мале U+FE63 і повноширинне U+FF0D. Нерозпізнане тире — втрата даних.
_DASHES = "-\u2010\u2011\u2012\u2013\u2014\u2015\u2212\ufe63\uff0d"

# Колонки шаблону: ключ → початок нормалізованого заголовка (data-model.md §6.3.1).
_HEADER_PREFIXES = (
    ("day", ("ден",)),
    ("time", ("час",)),
    ("course", ("дисц", "назвадисц")),
    ("group", ("груп",)),
    ("weeks", ("тиж",)),
    ("room", ("ауд",)),
)
_REQUIRED_COLUMNS = frozenset({"time", "course", "group"})
_MIN_RECOGNISED_COLUMNS = 4

_TIME_RE = re.compile(rf"^(\d{{1,2}})[:.](\d{{2}})\s*[{re.escape(_DASHES)}]\s*(\d{{1,2}})[:.](\d{{2}})$")
_WEEKS_RANGE_RE = re.compile(rf"^(\d+)\s*[{re.escape(_DASHES)}]\s*(\d+)$")
_YEAR_RE = re.compile(r"(?<!\d)(\d{4})(?!\d)")

# Викладач — фрагмент наприкінці клітинки: (науковий ступінь чи посада) прізвище з ініціалами або заглушка фікстур.
# Ступінь чи посада — слово з короткого переліку або скорочення з кількох частин (`к.ф.-м.н.`): будь-яке слово з
# крапкою в назві курсу ступенем не вважається. Подвійне прізвище пишеться через дефіс.
_UP = "А-ЯІЇЄҐ"
_LOW = "а-яіїєґ"
_TITLE_TOKEN_RE = re.compile(r"(?i:(?:доц|проф|ас|асист|ст|викл|докт|канд|акад)\.|(?:[а-яіїєґ]{1,4}\.-?){2,})\s*")
_TEACHER_NAME_RE = re.compile(
    rf"[{_UP}][{_LOW}’ʼ']+(?:-[{_UP}]?[{_LOW}’ʼ']+)*\s+[{_UP}]\.\s?(?:[{_UP}]\.)?|\[ВИКЛАДАЧ\s+\d+\]"
)
_SEPARATOR_RE = re.compile(r"\s*[,.]\s*")
MAX_COURSE_CELL_CHARS = 500  # довша клітинка не розбивається: уся вона — назва курсу

# Кількісні межі (overview.md §8): перевищення не обрізається мовчки.
MAX_LESSON_RECORDS = 20_000
MAX_GROUP_RECORDS = 5_000
MAX_NUMBER_DIGITS = 3  # номер тижня 1..30: довше число точно не тиждень, а int() від тисяч цифр кидає ValueError

# Маркер типу заняття в назві групи: `(с)` / `(пр)` (кириличні й схожі латинські c/p) і `гр.` після числа.
_TYPE_MARKER_RE = re.compile(r"\(\s*(?:[сc]|п[рp])\s*\)\s*$", re.IGNORECASE)
_GROUP_WORD_RE = re.compile(r"(?<=\d)\s*гр\.?$", re.IGNORECASE)

WARNING_MISSING_FIELD = "MISSING_FIELD"
WARNING_PERIOD_UNCONFIRMED = "PERIOD_UNCONFIRMED"
UNRESOLVED_MEMBERSHIP = "UNRESOLVED_MEMBERSHIP"
UNSUPPORTED_LESSON_MODEL = "UNSUPPORTED_LESSON_MODEL"

_FIELD_LABELS = {"day": "день", "time": "час", "weeks": "тижні"}


class ScheduleParseError(Exception):
    """Файл не вдалося розібрати як розклад.

    `code` — код ErrorObject (api.md §11): FILE_PARSE_FAILED, UNSUPPORTED_FILE_FORMAT, IMPORT_LIMIT_EXCEEDED.
    `reason` уточнює причину без вмісту документа.
    """

    def __init__(self, code: str, reason: str | None = None):
        super().__init__(code)
        self.code = code
        self.reason = reason


@dataclass(frozen=True)
class RawRow:
    """Рядок таблиці після поширення об'єднань. Значення — текст клітинки як є (рядки клітинки розділено `\\n`)."""

    location: str
    day: str | None
    time: str | None
    course: str | None
    group: str | None
    weeks: str | None
    room: str | None


def detect_schedule_format(content: bytes) -> str:
    """Формат за вмістом, а не за розширенням: ZIP із `xl/workbook.xml` — XLSX, із `word/document.xml` — DOCX.

    Усе інше, зокрема непрочитний ZIP, — OTHER: тип за вмістом визначити не можна (data-model.md §6.3.1).
    """
    if not content.startswith(b"PK"):
        return "OTHER"
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            names = set(archive.namelist())
    except (zipfile.BadZipFile, OSError, EOFError, RuntimeError, NotImplementedError, ValueError):
        return "OTHER"  # ValueError охоплює UnicodeDecodeError для імені запису не в UTF-8
    if "xl/workbook.xml" in names:
        return "XLSX"
    if "word/document.xml" in names:
        return "DOCX"
    return "OTHER"


def cell_text(value: Any) -> str | None:
    """Значення клітинки як текст: числа без `.0`, порожнє й пробіли → None."""
    if value is None:
        return None
    if isinstance(value, bool):
        text = str(value)
    elif isinstance(value, float) and value.is_integer():
        text = str(int(value))
    else:
        text = str(value)
    return text if text.strip() else None


def squash(text: str) -> str:
    return " ".join(text.split())


def _normalise_header(text: str) -> str:
    return "".join(ch for ch in text.lower() if not ch.isspace() and ch not in f".-,{_APOSTROPHES}")


def recognise_header(cells: Sequence[str | None]) -> dict[str, int] | None:
    """Рядок заголовків шукається за текстом: колонка розпізнається за початком слова (§6.3.1).

    Заголовок — якщо розпізнано три обов'язкові колонки (час, дисципліна/викладач, група) і щонайменше чотири з шести.
    Порожня перша клітинка заголовка — колонка «День».
    """
    found: dict[str, int] = {}
    for index, cell in enumerate(cells):
        norm = _normalise_header(cell or "")
        column: str | None = None
        if not norm:
            column = "day" if index == 0 else None
        else:
            for key, prefixes in _HEADER_PREFIXES:
                if norm.startswith(prefixes):
                    column = key
                    break
        if column and column not in found:
            found[column] = index
    if _REQUIRED_COLUMNS <= found.keys() and len(found) >= _MIN_RECOGNISED_COLUMNS:
        return found
    return None


def detect_period(lines: Iterable[str]) -> dict[str, int | str | None]:
    """Семестр і навчальний рік із першого рядка шапки з «розклад занять» (§6.3.1). Рік — лише довідковий."""
    for line in lines:
        text = squash(line).lower()
        if "розклад занять" not in text:
            continue
        semester: str | None = None
        if "додатков" in text:
            semester = "SUMMER"
        elif "осінн" in text:
            semester = "AUTUMN"
        elif "весн" in text:
            semester = "SPRING"
        year = _YEAR_RE.search(text)
        return {"academicYearStart": int(year.group(1)) if year else None, "semester": semester}
    return {"academicYearStart": None, "semester": None}


def parse_day(text: str | None) -> int | None:
    if text is None:
        return None
    norm = _APOSTROPHE_GAP_RE.sub("", text.lower()).strip()
    if norm.startswith("c"):  # латинська «c» на початку слова — двійник кириличної «с» (Середа, Субота)
        norm = "с" + norm[1:]
    for prefix, day in DAY_PREFIXES:
        if norm.startswith(prefix):
            return day
    return None


def parse_time(text: str | None) -> tuple[str, str] | None:
    """`Г:ХХ-Г:ХХ` або `Г.ХХ-Г.ХХ`; початок має бути раніше кінця, інакше час невідомий."""
    if text is None:
        return None
    match = _TIME_RE.match(squash(text))
    if not match:
        return None
    h1, m1, h2, m2 = (int(part) for part in match.groups())
    if h1 > 23 or h2 > 23 or m1 > 59 or m2 > 59:
        return None
    if (h1, m1) >= (h2, m2):
        return None
    return f"{h1:02d}:{m1:02d}", f"{h2:02d}:{m2:02d}"


def parse_weeks(text: str | None) -> list[int] | None:
    """Діапазони `a-b` і числа через кому в межах 1..30; рядки клітинки об'єднуються комою. Нерозпізнане → None."""
    if text is None:
        return None
    lines = [line for line in text.splitlines() if line.strip()]
    if not lines:
        return None
    parts: list[str] = []
    for index, line in enumerate(lines):
        pieces = [piece.strip() for piece in line.split(",")]
        # Кома наприкінці рядка перед розривом — продовження списку в наступному рядку; інша порожня частина — помилка.
        if index < len(lines) - 1 and len(pieces) > 1 and not pieces[-1]:
            pieces.pop()
        parts.extend(pieces)
    weeks: set[int] = set()
    for part in parts:
        range_match = _WEEKS_RANGE_RE.match(part)
        if range_match:
            if max(len(range_match.group(1)), len(range_match.group(2))) > MAX_NUMBER_DIGITS:
                return None
            first, last = int(range_match.group(1)), int(range_match.group(2))
            if not 1 <= first <= last <= MAX_WEEK:
                return None
            weeks.update(range(first, last + 1))
        elif part.isascii() and part.isdigit():
            if len(part) > MAX_NUMBER_DIGITS:
                return None
            value = int(part)
            if not 1 <= value <= MAX_WEEK:
                return None
            weeks.add(value)
        else:
            return None
    return sorted(weeks)


def split_course_teacher(text: str) -> tuple[str, str | None]:
    """«Курс, викладач» → (назва, викладач). Якщо викладача не розпізнано, уся клітинка — назва курсу."""
    flat = squash(text)
    if len(flat) > MAX_COURSE_CELL_CHARS:
        return flat, None
    for separator in _SEPARATOR_RE.finditer(flat):
        course = flat[: separator.start()]
        teacher = _teacher_at(flat, separator.end())
        if course and teacher:
            return course, teacher
    return flat, None


def _teacher_at(text: str, start: int) -> str | None:
    """Викладач, якщо текст від `start` до кінця — (ступінь чи посада) і прізвище з ініціалами або заглушка."""
    position = start
    while title := _TITLE_TOKEN_RE.match(text, position):
        position = title.end()
    name = _TEACHER_NAME_RE.fullmatch(text, position)
    return name.group(0) if name else None


def _group_name(label: str) -> str:
    cleaned = _TYPE_MARKER_RE.sub("", label).strip()
    cleaned = _GROUP_WORD_RE.sub("", cleaned).strip()
    return cleaned or label


def parse_groups(text: str | None) -> tuple[str, list[str]]:
    """Клітинка «Група» → (вид, назви груп). Вид: LECTURE, PRACTICE, LAB, MIXED або EMPTY (§6.3.1)."""
    fragments = [squash(part) for line in (text or "").splitlines() for part in line.split(",") if part.strip()]
    if not fragments:
        return "EMPTY", []
    kinds: set[str] = set()
    names: list[str] = []
    for fragment in fragments:
        lowered = fragment.lower()
        if lowered.startswith("лекці"):
            kinds.add("LECTURE")
        elif "лаб" in lowered:
            kinds.add("LAB")
        else:
            kinds.add("PRACTICE")
            name = _group_name(fragment)
            if name not in names:
                names.append(name)
    if "LAB" in kinds:
        return "LAB", []
    if kinds == {"LECTURE"}:
        return "LECTURE", []
    if kinds == {"PRACTICE"}:
        return "PRACTICE", names
    return "MIXED", []


def _new_id() -> str:
    return str(uuid.uuid4())


def _weeks_intersect(first: list[int] | None, second: list[int] | None) -> bool:
    """Чи можуть два рядки лекції в одному слоті не чергуватися: тижні невідомі або мають спільний тиждень."""
    if first is None or second is None:
        return True
    return bool(set(first) & set(second))


def build_schedule(
    rows: Iterable[RawRow],
    period_lines: Iterable[str],
    *,
    has_day: bool = True,
    has_weeks: bool = True,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Рядки таблиці → (SchedulePayload, попередження). Кидає FILE_PARSE_FAILED, якщо немає жодного запису заняття."""
    courses: dict[str, dict[str, Any]] = {}
    groups: dict[tuple[str, str], dict[str, Any]] = {}
    lessons: dict[tuple[Any, ...], dict[str, Any]] = {}
    unresolved: list[dict[str, Any]] = []

    def course_record(name: str, location: str) -> str:
        if name not in courses:
            courses[name] = {"id": _new_id(), "name": name, "sourceLocation": location}
        return str(courses[name]["id"])

    def group_record(course_id: str, name: str, location: str) -> str:
        key = (course_id, name)
        if key not in groups:
            if len(groups) >= MAX_GROUP_RECORDS:
                raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="TOO_MANY_GROUPS")
            groups[key] = {"id": _new_id(), "courseId": course_id, "name": name, "sourceLocation": location}
        return str(groups[key]["id"])

    def add_unresolved(course_id: str | None, code: str, location: str, message: str) -> None:
        unresolved.append(
            {
                "id": _new_id(),
                "courseId": course_id,
                "groupRecordIds": [],
                "code": code,
                "sourceLocation": location,
                "message": message,
            }
        )

    for row in rows:
        course_cell = cell_text(row.course)
        if not any((course_cell, cell_text(row.group), cell_text(row.weeks), cell_text(row.room))):
            continue  # порожній слот (лише день і час) або порожній рядок: це не запис заняття
        if course_cell is None:
            add_unresolved(
                None, UNRESOLVED_MEMBERSHIP, row.location, "Не вказано назву дисципліни: рядок не включено до занять."
            )
            continue

        course_name, teacher = split_course_teacher(course_cell)
        course_id = course_record(course_name, row.location)
        kind, group_names = parse_groups(row.group)
        if kind == "LAB":
            add_unresolved(
                course_id,
                UNSUPPORTED_LESSON_MODEL,
                row.location,
                "Лабораторні заняття не підтримуються: рядок не включено до занять.",
            )
            continue
        if kind in {"EMPTY", "MIXED"}:
            reason = "Не вказано групу" if kind == "EMPTY" else "Тип заняття або групи визначити неможливо"
            add_unresolved(course_id, UNRESOLVED_MEMBERSHIP, row.location, f"{reason}: рядок не включено до занять.")
            continue

        group_ids = [group_record(course_id, name, row.location) for name in group_names]
        day = parse_day(row.day) if has_day else None
        parsed_time = parse_time(row.time)
        weeks = parse_weeks(row.weeks) if has_weeks else None
        room = cell_text(row.room)
        room = squash(room) if room else None
        start, end = parsed_time if parsed_time else (None, None)
        lesson_type = "LECTURE" if kind == "LECTURE" else "PRACTICE"
        missing = [label for label, value in (("day", day), ("time", start), ("weeks", weeks)) if value is None]
        key = (
            course_id,
            lesson_type,
            tuple(sorted(group_ids)),
            day,
            start,
            end,
            tuple(weeks) if weeks else weeks,
            room,
            # Невідоме значення не доводить, що рядки однакові: такі рядки не зливаються (§6.3.1).
            row.location if missing else None,
        )
        if key in lessons:
            continue  # однаковий рядок нічого не додає (§6.3.1)
        if len(lessons) >= MAX_LESSON_RECORDS:
            raise ScheduleParseError("IMPORT_LIMIT_EXCEEDED", reason="TOO_MANY_LESSONS")
        lessons[key] = {
            "id": _new_id(),
            "courseId": course_id,
            "type": lesson_type,
            "groupRecordIds": group_ids,
            "day": day,
            "startTime": start,
            "endTime": end,
            "weeks": weeks,
            "room": room,
            "teacher": teacher,
            "sourceLocation": row.location,
            "_missing": missing,
        }

    _drop_contradictory_lectures(lessons, add_unresolved)

    if not lessons and not unresolved:
        raise ScheduleParseError("FILE_PARSE_FAILED", reason="NO_LESSON_ROWS")

    period = detect_period(period_lines)
    warnings: list[dict[str, Any]] = []
    if period["semester"] is None:
        warnings.append(
            {
                "code": WARNING_PERIOD_UNCONFIRMED,
                "message": "Семестр у шапці розкладу не визначено. Підтвердіть семестр.",
                "recordIds": [],
                "location": None,
            }
        )
    lesson_records = []
    for lesson in lessons.values():
        missing = lesson.pop("_missing")
        if missing:
            labels = ", ".join(_FIELD_LABELS[name] for name in missing)
            warnings.append(
                {
                    "code": WARNING_MISSING_FIELD,
                    "message": f"Не визначено: {labels}. Уточніть на кроці перевірки.",
                    "recordIds": [lesson["id"]],
                    "location": lesson["sourceLocation"],
                }
            )
        lesson_records.append(lesson)
    for record in unresolved:
        warnings.append(
            {
                "code": record["code"],
                "message": record["message"],
                "recordIds": [record["id"]],
                "location": record["sourceLocation"],
            }
        )

    payload = {
        "schemaVersion": SCHEMA_VERSION,
        "periodEvidence": period,
        "courses": list(courses.values()),
        "groups": list(groups.values()),
        "lessons": lesson_records,
        "unresolvedRecords": unresolved,
    }
    return payload, warnings


def _drop_contradictory_lectures(
    lessons: dict[tuple[Any, ...], dict[str, Any]], add_unresolved: Callable[[str | None, str, str, str], None]
) -> None:
    """Два різні рядки лекції одного слота без чергування тижнів не стають заняттями: обидва — прогалина (§6.3.1)."""
    slots: dict[tuple[Any, ...], list[tuple[Any, ...]]] = {}
    for key, lesson in lessons.items():
        if lesson["type"] == "LECTURE" and None not in (lesson["day"], lesson["startTime"], lesson["endTime"]):
            slots.setdefault((lesson["courseId"], lesson["day"], lesson["startTime"], lesson["endTime"]), []).append(
                key
            )
    for keys in slots.values():
        if len(keys) < 2:
            continue
        conflicting = [
            key
            for key in keys
            if any(other != key and _weeks_intersect(lessons[key]["weeks"], lessons[other]["weeks"]) for other in keys)
        ]
        for key in conflicting:
            lesson = lessons.pop(key)
            add_unresolved(
                lesson["courseId"],
                UNRESOLVED_MEMBERSHIP,
                lesson["sourceLocation"],
                "Суперечливі рядки в одному слоті без чергування тижнів: рядок не включено до занять.",
            )
