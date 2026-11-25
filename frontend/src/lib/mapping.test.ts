import { describe, expect, it } from "vitest";
import { ApiError } from "../api";
import type { FileDTO, MappingCandidateDTO, ProvenanceDTO, ScheduleCourseDTO } from "../api";
import { MATCH_KIND_LABELS, UNPLACED_REASON_LABELS } from "./labels";
import {
  candidateCourseNames,
  candidatesFor,
  emptyDisciplineNote,
  lessonSources,
  mappingErrorMessage,
  unplacedReasonLabels,
} from "./mapping";

// Чисті функції подання зіставлення (Епік 4 §6.5, блок /check). Кандидатів і причини визначає лише backend:
// тут перевіряється тільки відбір, порядок показу й підписи.

const candidate = (disciplineId: string, matchKind: "EXACT" | "APPROXIMATE", ids: string[]): MappingCandidateDTO => ({
  disciplineId,
  courseRecordIds: ids,
  matchKind,
});
const course = (id: string, name: string): ScheduleCourseDTO => ({ id, fileId: "f1", name, location: "лист 1" });
const file = (id: string, filename: string) => ({ id, filename }) as unknown as FileDTO;
const provenance = (...fileIds: string[]): ProvenanceDTO => ({
  sources: fileIds.map((fileId, i) => ({ fileId, generation: 1, sourceRecordId: `r${i}`, location: "рядок 5" })),
  addedManually: false,
  manuallyEditedFields: [],
});

describe("candidatesFor", () => {
  it("лишає кандидатів лише цієї дисципліни", () => {
    const all = [candidate("d1", "EXACT", ["c1"]), candidate("d2", "EXACT", ["c2"])];
    expect(candidatesFor("d1", all)).toEqual([candidate("d1", "EXACT", ["c1"])]);
  });

  it("ставить EXACT перед APPROXIMATE незалежно від порядку відповіді", () => {
    const all = [candidate("d1", "APPROXIMATE", ["c2"]), candidate("d1", "EXACT", ["c1"])];
    expect(candidatesFor("d1", all).map((c) => c.matchKind)).toEqual(["EXACT", "APPROXIMATE"]);
  });

  it("не змінює вхідний масив", () => {
    const all = [candidate("d1", "APPROXIMATE", ["c2"]), candidate("d1", "EXACT", ["c1"])];
    candidatesFor("d1", all);
    expect(all.map((c) => c.matchKind)).toEqual(["APPROXIMATE", "EXACT"]);
  });

  it("курс, що підходить двом дисциплінам, пропонується кожній зі своїм кандидатом", () => {
    const all = [candidate("d1", "EXACT", ["c1"]), candidate("d2", "APPROXIMATE", ["c1"])];
    expect(candidatesFor("d1", all)).toHaveLength(1);
    expect(candidatesFor("d2", all)).toHaveLength(1);
  });

  it("порожньо, якщо кандидатів немає", () => {
    expect(candidatesFor("d1", [])).toEqual([]);
  });
});

describe("candidateCourseNames", () => {
  const courses = [course("c1", "Алгебра"), course("c2", "Алгебра (лекції)")];

  it("повертає назви курсів у порядку courseRecordIds", () => {
    expect(candidateCourseNames(candidate("d1", "EXACT", ["c2", "c1"]), courses)).toEqual([
      "Алгебра (лекції)",
      "Алгебра",
    ]);
  });

  it("невідомий курс пропускає без помилки", () => {
    expect(candidateCourseNames(candidate("d1", "EXACT", ["c1", "missing"]), courses)).toEqual(["Алгебра"]);
  });
});

describe("lessonSources", () => {
  const files = [file("f1", "Розклад 1.xlsx"), file("f2", "Розклад 2.xlsx")];

  it("підписує джерела назвами з FileDTO.filename без повторів, у порядку появи", () => {
    expect(lessonSources(provenance("f2", "f1", "f2"), files)).toEqual(["Розклад 2.xlsx", "Розклад 1.xlsx"]);
  });

  it("ручний запис без джерел дає порожній перелік", () => {
    expect(lessonSources(provenance(), files)).toEqual([]);
  });

  it("невідомий файл пропускає: назву студента не вигадує", () => {
    expect(lessonSources(provenance("gone", "f1"), files)).toEqual(["Розклад 1.xlsx"]);
  });
});

describe("emptyDisciplineNote", () => {
  it("NOT_FOUND_IN_SCHEDULE без жодного курсу: розкладів ще не додано", () => {
    expect(emptyDisciplineNote("NOT_FOUND_IN_SCHEDULE", false)).toContain("Розклади ще не додано");
  });

  it("NOT_FOUND_IN_SCHEDULE за наявності курсів: відповідника не знайдено", () => {
    expect(emptyDisciplineNote("NOT_FOUND_IN_SCHEDULE", true)).toContain("не знайдено відповідника");
  });

  it("жодна підказка не називає розклади «наступною версією»", () => {
    for (const status of ["NOT_FOUND_IN_SCHEDULE", "CONFIRMED", "NEEDS_MATCHING_CONFIRMATION"]) {
      for (const hasCourses of [true, false]) {
        expect(emptyDisciplineNote(status, hasCourses)).not.toContain("наступній версії");
      }
    }
  });

  it("CONFIRMED без груп: у зіставленому курсі груп немає", () => {
    expect(emptyDisciplineNote("CONFIRMED", true)).toContain("зіставленому курсі");
  });
});

describe("mappingErrorMessage", () => {
  it("MAPPING_CONFLICT пояснює, що курс уже зіставлено з іншою дисципліною", () => {
    const error = new ApiError("Курс уже зіставлено з іншою дисципліною.", 409, "MAPPING_CONFLICT");
    expect(mappingErrorMessage(error)).toContain("уже зіставлено з іншою дисципліною");
  });

  it("інші помилки не перехоплює (їх показує ErrorNote)", () => {
    expect(mappingErrorMessage(new ApiError("Ревізія застаріла.", 412, "INPUT_REVISION_MISMATCH"))).toBeUndefined();
    expect(mappingErrorMessage(new Error("boom"))).toBeUndefined();
    expect(mappingErrorMessage(null)).toBeUndefined();
  });
});

describe("підписи контракту", () => {
  it("MATCH_KIND_LABELS покриває обидва matchKind; APPROXIMATE просить перевірити, а не рекомендує", () => {
    expect(Object.keys(MATCH_KIND_LABELS).sort()).toEqual(["APPROXIMATE", "EXACT"]);
    expect(MATCH_KIND_LABELS.APPROXIMATE).toContain("перевірте");
    expect(MATCH_KIND_LABELS.APPROXIMATE.toLowerCase()).not.toContain("рекоменд");
  });

  it("UNPLACED_REASON_LABELS покриває всі причини CalendarPlacementDTO.reasons (api.md §3)", () => {
    expect(Object.keys(UNPLACED_REASON_LABELS).sort()).toEqual(
      [
        "AMBIGUOUS_DATA",
        "INVALID_TIME",
        "MAPPING_UNCONFIRMED",
        "MISSING_DAY",
        "MISSING_TIME",
        "MISSING_WEEKS",
        "PERIOD_UNCONFIRMED",
        "UNRESOLVED_DUPLICATE",
        "UNRESOLVED_MEMBERSHIP",
        "UNSUPPORTED_LESSON_MODEL",
      ].sort(),
    );
  });

  it("unplacedReasonLabels повертає підписи, а невідомий код лишає як є", () => {
    expect(unplacedReasonLabels(["MISSING_WEEKS", "FUTURE_CODE"])).toEqual([
      UNPLACED_REASON_LABELS.MISSING_WEEKS,
      "FUTURE_CODE",
    ]);
  });
});
