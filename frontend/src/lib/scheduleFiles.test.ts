import { describe, expect, it } from "vitest";
import {
  FILE_NAME_NOT_STORED_NOTE,
  MAX_FILES_PER_REQUEST,
  matchUploadItems,
  namesByFileId,
  scheduleTitle,
  tooManyFilesMessage,
  uploadPositionLabel,
} from "./scheduleFiles";

// Підписи розкладів на /add (Епік 4 §6.5, §14 п. 10, рішення Т1 від 24.11): назва вибраного файлу живе лише в стані
// сторінки, сервер її не зберігає («Розклад N.xlsx»). Дві нумерації не змішуються: «Файл N» — порядок у запиті,
// «Розклад N» — номер слота з FileDTO.filename.

describe("uploadPositionLabel", () => {
  it("нумерує файли поточного запиту з одиниці", () => {
    expect(uploadPositionLabel(0)).toBe("Файл 1 із вашого завантаження");
    expect(uploadPositionLabel(2)).toBe("Файл 3 із вашого завантаження");
  });
});

describe("scheduleTitle", () => {
  it("без відомої назви — підпис сервера як є", () => {
    expect(scheduleTitle("Розклад 2.xlsx")).toBe("Розклад 2.xlsx");
    expect(scheduleTitle("Розклад 5.docx", null)).toBe("Розклад 5.docx");
    expect(scheduleTitle("Розклад 3")).toBe("Розклад 3");
  });

  it("з назвою зі стану сторінки — «Розклад N (назва)» без розширення серверного підпису", () => {
    expect(scheduleTitle("Розклад 2.xlsx", "ФІ-3 весна.xlsx")).toBe("Розклад 2 (ФІ-3 весна.xlsx)");
    expect(scheduleTitle("Розклад 5.docx", "розклад.docx")).toBe("Розклад 5 (розклад.docx)");
    expect(scheduleTitle("Розклад 3", "дивний файл.bin")).toBe("Розклад 3 (дивний файл.bin)");
  });
});

describe("tooManyFilesMessage", () => {
  it("не заважає в межах ліміту запиту", () => {
    expect(MAX_FILES_PER_REQUEST).toBe(10);
    expect(tooManyFilesMessage(0)).toBeNull();
    expect(tooManyFilesMessage(10)).toBeNull();
  });

  it("пояснює ліміт, якщо вибрано понад 10 файлів", () => {
    const message = tooManyFilesMessage(11);
    expect(message).toContain("10");
    expect(message).toContain("11");
  });
});

describe("matchUploadItems", () => {
  const created = (clientFileId: string, id: string) => ({
    clientFileId,
    outcome: "CREATED" as const,
    file: { id },
  });
  const present = (clientFileId: string, existingFileId: string) => ({
    clientFileId,
    outcome: "ALREADY_PRESENT" as const,
    existingFileId,
  });

  it("повертає результати в порядку маніфесту, хоч би в якому порядку їх віддав сервер", () => {
    const items = [present("c3", "f1"), created("c1", "f7"), created("c2", "f8")];
    const matched = matchUploadItems(["c1", "c2", "c3"], items);
    expect(matched.map((m) => m.position)).toEqual([0, 1, 2]);
    expect(matched.map((m) => m.item.clientFileId)).toEqual(["c1", "c2", "c3"]);
  });

  it("пропускає файли, для яких сервер не повернув результату", () => {
    const matched = matchUploadItems(["c1", "c2"], [created("c2", "f8")]);
    expect(matched).toEqual([{ position: 1, item: created("c2", "f8") }]);
  });
});

describe("namesByFileId", () => {
  it("запам'ятовує назву лише для створених файлів", () => {
    const items = [
      { clientFileId: "c1", outcome: "CREATED" as const, file: { id: "f7" } },
      { clientFileId: "c2", outcome: "ALREADY_PRESENT" as const, existingFileId: "f1" },
    ];
    expect(namesByFileId(["c1", "c2"], ["a.xlsx", "b.xlsx"], items)).toEqual({ f7: "a.xlsx" });
  });
});

describe("FILE_NAME_NOT_STORED_NOTE", () => {
  it("дослівно повторює пояснення з рішення Т1", () => {
    expect(FILE_NAME_NOT_STORED_NOTE).toBe(
      "Назву вашого файлу сервер не зберігає. Після перезавантаження чи на іншому пристрої видно лише номер. " +
        "Для заміни виберіть виправлений файл.",
    );
  });
});
