import { describe, expect, it } from "vitest";
import { addDisciplineDirty, groupRenameDirty, lessonDraftDirty, weekCountDirty, type LessonDraft } from "./draftDirty";

// «Брудність» чернеток форм: чи відрізняється введене від початкового. Порівняння зі знімком при відкритті, а не з
// актуальними даними: після оновлення даних форма не стає «брудною» сама.

const initial: LessonDraft = {
  type: "PRACTICE",
  groupIds: ["g1"],
  day: 1,
  startTime: "08:30",
  endTime: "09:50",
  weeksText: "1-14",
  room: "",
  teacher: "",
  groupName: "",
};

describe("lessonDraftDirty", () => {
  it("нічого не змінено — чиста", () => {
    expect(lessonDraftDirty(initial, { ...initial })).toBe(false);
  });

  it.each([
    ["тип", { type: "LECTURE" }],
    ["день", { day: 3 }],
    ["початок", { startTime: "10:00" }],
    ["завершення", { endTime: "11:20" }],
    ["тижні", { weeksText: "1-7" }],
    ["аудиторія", { room: "1-313" }],
    ["викладач", { teacher: "Іваненко" }],
    ["назва нової групи", { groupName: "Група 2" }],
  ])("змінено поле «%s» — брудна", (_name, change) => {
    expect(lessonDraftDirty(initial, { ...initial, ...change })).toBe(true);
  });

  it("зміна набору груп — брудна, порядок вибору не важливий", () => {
    expect(lessonDraftDirty(initial, { ...initial, groupIds: ["g1", "g2"] })).toBe(true);
    expect(lessonDraftDirty({ ...initial, groupIds: ["g1", "g2"] }, { ...initial, groupIds: ["g2", "g1"] })).toBe(false);
  });

  it("пробіли на краях не роблять форму брудною", () => {
    expect(lessonDraftDirty(initial, { ...initial, weeksText: " 1-14 ", room: "  ", groupName: "   " })).toBe(false);
  });

  it("невідомий день у редагуванні: збереження null не робить форму брудною", () => {
    const unknown = { ...initial, day: null, startTime: "", endTime: "", weeksText: "" };
    expect(lessonDraftDirty(unknown, { ...unknown })).toBe(false);
  });
});

describe("addDisciplineDirty", () => {
  it("порожня форма — чиста", () => {
    expect(addDisciplineDirty({ name: "", type: null, confirmed: false })).toBe(false);
    expect(addDisciplineDirty({ name: "   ", type: null, confirmed: false })).toBe(false);
  });

  it("введено назву, обрано тип або позначено підтвердження — брудна", () => {
    expect(addDisciplineDirty({ name: "Алгебра", type: null, confirmed: false })).toBe(true);
    expect(addDisciplineDirty({ name: "", type: "MANDATORY", confirmed: false })).toBe(true);
    expect(addDisciplineDirty({ name: "", type: null, confirmed: true })).toBe(true);
  });
});

describe("groupRenameDirty", () => {
  it("та сама назва, зокрема з пробілами на краях, — чиста", () => {
    expect(groupRenameDirty("1", "1")).toBe(false);
    expect(groupRenameDirty("1", " 1 ")).toBe(false);
  });

  it("інша назва — брудна", () => {
    expect(groupRenameDirty("1", "1А")).toBe(true);
  });
});

describe("weekCountDirty", () => {
  it("те саме число — чиста", () => {
    expect(weekCountDirty(14, "14")).toBe(false);
  });

  it("інше число чи порожнє поле — брудна", () => {
    expect(weekCountDirty(14, "15")).toBe(true);
    expect(weekCountDirty(14, "")).toBe(true);
  });
});
