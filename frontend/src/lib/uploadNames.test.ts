import { describe, expect, it } from "vitest";
import type { FileUploadItem } from "../api";
import { namesByFileId } from "./scheduleFiles";

// Повторне рев'ю PR #152, дрібне 2: назви вибраних файлів прив'язуються до щойно створених FileDTO.id за clientFileId,
// а не за порядком відповіді сервера; повтор і відсутній результат назви не отримують.

const created = (clientFileId: string, id: string): FileUploadItem => ({
  clientFileId,
  outcome: "CREATED",
  file: {
    id,
    filename: "Розклад 1.xlsx",
    sourceType: "SCHEDULE",
    format: "XLSX",
    generation: 1,
    status: "PROCESSED",
    periodConfirmed: true,
    warnings: [],
    error: null,
  },
});

describe("namesByFileId", () => {
  it("прив'язує назви за clientFileId, хоч би в якому порядку відповів сервер", () => {
    const items = [created("c3", "f3"), created("c1", "f1"), created("c2", "f2")];
    expect(namesByFileId(["c1", "c2", "c3"], ["a.xlsx", "b.xlsx", "c.xlsx"], items)).toEqual({
      f1: "a.xlsx",
      f2: "b.xlsx",
      f3: "c.xlsx",
    });
  });

  it("повтор і файл без результату назви не отримують", () => {
    const present: FileUploadItem = {
      clientFileId: "c2",
      outcome: "ALREADY_PRESENT",
      existingFileId: "f9",
      warning: { code: "DUPLICATE_FILE", message: "Цей файл уже додано." },
    };
    expect(namesByFileId(["c1", "c2", "c3"], ["a.xlsx", "b.xlsx", "c.xlsx"], [created("c1", "f1"), present])).toEqual({
      f1: "a.xlsx",
    });
  });
});
