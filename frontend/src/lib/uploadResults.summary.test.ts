import { describe, expect, it } from "vitest";
import type { FileDTO, FileUploadItem } from "../api";
import { uploadSummary } from "./uploadResults";

// WCAG 4.1.3: успішне завантаження оголошується допоміжним технологіям, хоча картки файлів не є живою областю,
// а компактний блок показує лише повтори й невідомі результати.

const file = (id: string, status: FileDTO["status"]): FileDTO => ({
  id,
  filename: `${id}.xlsx`,
  sourceType: "SCHEDULE",
  format: "XLSX",
  generation: 1,
  status,
  periodConfirmed: status !== "FAILED",
  warnings: [],
  error: null,
});
const created = (id: string, status: FileDTO["status"]): FileUploadItem => ({
  clientFileId: id,
  outcome: "CREATED",
  file: file(id, status),
});
const present = (id: string): FileUploadItem => ({
  clientFileId: id,
  outcome: "ALREADY_PRESENT",
  existingFileId: "f0",
  warning: { code: "DUPLICATE_FILE", message: "Цей файл уже додано." },
});

describe("uploadSummary", () => {
  it("один опрацьований файл: «Додано 1 файл»", () => {
    expect(uploadSummary([created("a", "PROCESSED")])).toBe("Додано 1 файл.");
  });

  it("форми множини: 2–4 файли, 5 файлів", () => {
    expect(uploadSummary([created("a", "PROCESSED"), created("b", "PROCESSED")])).toBe("Додано 2 файли.");
    const five = ["a", "b", "c", "d", "e"].map((id) => created(id, "PROCESSED"));
    expect(uploadSummary(five)).toBe("Додано 5 файлів.");
  });

  it("не опрацьовані файли названо окремо", () => {
    expect(uploadSummary([created("a", "PROCESSED"), created("b", "FAILED")])).toBe("Додано 2 файли, не опрацьовано 1.");
    expect(uploadSummary([created("a", "FAILED")])).toBe("Додано 1 файл, не опрацьовано 1.");
  });

  it("повтори не рахуються як додані; без створених файлів підсумку немає", () => {
    expect(uploadSummary([present("a")])).toBeNull();
    expect(uploadSummary([created("a", "PROCESSED"), present("b")])).toBe("Додано 1 файл.");
    expect(uploadSummary([])).toBeNull();
  });
});
