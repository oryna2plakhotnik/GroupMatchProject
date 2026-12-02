import { describe, expect, it } from "vitest";
import type { FileDTO, ProvenanceDTO } from "../api";
import { disciplineSources } from "./disciplineSource";

// Рядок «Джерело: …» у шапці дисципліни: об'єднання файлів-джерел її груп і занять. Назви — лише `FileDTO.filename`
// («Розклад N.xlsx»); назва файлу студента сюди не потрапляє (INV-08).

const files = [
  { id: "f1", filename: "Розклад 1.xlsx" },
  { id: "f2", filename: "Розклад 2.docx" },
] as unknown as FileDTO[];

const imported = (...fileIds: string[]): { provenance: ProvenanceDTO } => ({
  provenance: {
    sources: fileIds.map((fileId, i) => ({ fileId, generation: 1, sourceRecordId: `r${i}`, location: `рядок ${i + 1}` })),
    addedManually: false,
    manuallyEditedFields: [],
  },
});
const manual = (): { provenance: ProvenanceDTO } => ({
  provenance: { sources: [], addedManually: true, manuallyEditedFields: [] },
});

describe("disciplineSources", () => {
  it("об'єднує файли груп і занять без повторів у порядку появи", () => {
    expect(disciplineSources([imported("f1"), imported("f2"), imported("f1")], files)).toEqual([
      "Розклад 1.xlsx",
      "Розклад 2.docx",
    ]);
  });

  it("запис кількох джерел дає кілька назв", () => {
    expect(disciplineSources([imported("f2", "f1")], files)).toEqual(["Розклад 2.docx", "Розклад 1.xlsx"]);
  });

  it("ручні записи без джерел не дають жодного підпису", () => {
    expect(disciplineSources([manual(), manual()], files)).toEqual([]);
  });

  it("імпортований і ручний записи: показується лише файл імпортованого", () => {
    expect(disciplineSources([manual(), imported("f1")], files)).toEqual(["Розклад 1.xlsx"]);
  });

  it("невідомий файл пропускається, назву не вигадуємо", () => {
    expect(disciplineSources([imported("ghost", "f1")], files)).toEqual(["Розклад 1.xlsx"]);
  });

  it("порожній перелік записів дає порожній результат", () => {
    expect(disciplineSources([], files)).toEqual([]);
  });
});
