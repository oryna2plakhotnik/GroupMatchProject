import { describe, expect, it } from "vitest";
import { canConfirmSelection, canPickManually, courseOptions, manualMappingDirty } from "./manualMapping";

// Ручний вибір відповідника серед курсів розкладів (US-06, US-08). Підтримує чинний API: PUT /disciplines/{id}/mapping
// приймає будь-які курси чинних розкладів, не зайняті іншою дисципліною. Лише для дисциплін без підтвердженого
// відповідника; зміна вже підтвердженого відповідника поза PR1. Кінцеве слово за сервером (409 MAPPING_CONFLICT).

const courses = [
  { id: "c1", name: "Чисельні методи (ФІ)", location: "рядок 5" },
  { id: "c2", name: "Чисельні методи в економіці", location: "рядок 9" },
  { id: "c3", name: "Алгебра", location: "рядок 12" },
];

describe("canPickManually", () => {
  it("для NOT_FOUND_IN_SCHEDULE і NEEDS_MATCHING_CONFIRMATION, коли є курси", () => {
    expect(canPickManually("NOT_FOUND_IN_SCHEDULE", 3)).toBe(true);
    expect(canPickManually("NEEDS_MATCHING_CONFIRMATION", 3)).toBe(true);
  });

  it("немає розкладів — вибирати нема з чого", () => {
    expect(canPickManually("NOT_FOUND_IN_SCHEDULE", 0)).toBe(false);
  });

  it("підтверджений відповідник і відсутність занять не змінюються в PR1", () => {
    expect(canPickManually("CONFIRMED", 3)).toBe(false);
    expect(canPickManually("NO_SCHEDULED_CLASSES", 3)).toBe(false);
  });
});

describe("courseOptions", () => {
  it("усі курси без зайнятих — вільні", () => {
    const options = courseOptions(courses, [], "d1", {});
    expect(options.map((o) => o.id)).toEqual(["c1", "c2", "c3"]);
    expect(options.every((o) => o.takenBy === null)).toBe(true);
  });

  it("курс, зіставлений з іншою дисципліною, позначено її назвою", () => {
    const options = courseOptions(courses, [{ disciplineId: "d2", courseRecordIds: ["c2"] }], "d1", { d2: "Економіка" });
    expect(options.find((o) => o.id === "c2")?.takenBy).toBe("Економіка");
    expect(options.find((o) => o.id === "c1")?.takenBy).toBeNull();
  });

  it("невідома назва іншої дисципліни не вигадується: нейтральний підпис", () => {
    const options = courseOptions(courses, [{ disciplineId: "d2", courseRecordIds: ["c2"] }], "d1", {});
    expect(options.find((o) => o.id === "c2")?.takenBy).toBe("іншою дисципліною");
  });

  it("курси власного зіставлення цієї дисципліни не вважаються зайнятими", () => {
    const options = courseOptions(courses, [{ disciplineId: "d1", courseRecordIds: ["c1"] }], "d1", { d1: "Чисельні методи" });
    expect(options.find((o) => o.id === "c1")?.takenBy).toBeNull();
  });

  it("зберігає порядок і назви курсів, не змінює вхідний масив", () => {
    const input = [...courses];
    const options = courseOptions(input, [], "d1", {});
    expect(options[1]).toMatchObject({ name: "Чисельні методи в економіці", location: "рядок 9" });
    expect(input).toEqual(courses);
  });
});

describe("canConfirmSelection", () => {
  const options = courseOptions(courses, [{ disciplineId: "d2", courseRecordIds: ["c2"] }], "d1", { d2: "Економіка" });

  it("потрібен хоча б один курс", () => {
    expect(canConfirmSelection([], options)).toBe(false);
  });

  it("вільні курси можна підтвердити (кілька курсів одного відповідника теж)", () => {
    expect(canConfirmSelection(["c1"], options)).toBe(true);
    expect(canConfirmSelection(["c1", "c3"], options)).toBe(true);
  });

  it("зайнятий курс підтвердити не можна", () => {
    expect(canConfirmSelection(["c1", "c2"], options)).toBe(false);
  });

  it("невідомий курс не підтверджується", () => {
    expect(canConfirmSelection(["ghost"], options)).toBe(false);
  });
});

describe("manualMappingDirty", () => {
  it("брудна лише коли список відкрито й щось вибрано", () => {
    expect(manualMappingDirty(true, ["c1"])).toBe(true);
  });

  it("список закрито: вибір не видно, тож діалог про незбережені зміни недоречний", () => {
    expect(manualMappingDirty(false, ["c1"])).toBe(false);
  });

  it("нічого не вибрано — чиста", () => {
    expect(manualMappingDirty(true, [])).toBe(false);
  });
});
