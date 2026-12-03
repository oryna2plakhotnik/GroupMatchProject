import { describe, expect, it } from "vitest";
import { scheduleRowLabels } from "./scheduleFiles";
import { splitFileName } from "./fileName";

// Обрізання довгої назви: розширення завжди видно, повна назва лишається в тексті.

describe("splitFileName", () => {
  it("відокремлює останнє розширення", () => {
    expect(splitFileName("inp_sample_autumn_2025_2026_naukma_fi.pdf")).toEqual({
      base: "inp_sample_autumn_2025_2026_naukma_fi",
      ext: ".pdf",
    });
  });

  it("зберігає крапки всередині назви", () => {
    expect(splitFileName("розклад.v2.final.xlsx")).toEqual({ base: "розклад.v2.final", ext: ".xlsx" });
  });

  it("без розширення, з прихованою назвою чи кінцевою крапкою — усе в base", () => {
    expect(splitFileName("Розклад 3")).toEqual({ base: "Розклад 3", ext: "" });
    expect(splitFileName(".gitkeep")).toEqual({ base: ".gitkeep", ext: "" });
    expect(splitFileName("name.")).toEqual({ base: "name.", ext: "" });
  });

  it("занадто довге «розширення» не вважається розширенням", () => {
    expect(splitFileName("a.verylongsuffixhere")).toEqual({ base: "a.verylongsuffixhere", ext: "" });
  });
});

describe("scheduleRowLabels", () => {
  it("назва відома: основний підпис — вибрана назва, підпис слота «Розклад N» окремо", () => {
    expect(scheduleRowLabels("Розклад 2.xlsx", "fen_autumn_2025.xlsx")).toEqual({
      name: "fen_autumn_2025.xlsx",
      slot: "Розклад 2",
    });
  });

  it("назва невідома (після перезавантаження): лише ім'я з сервера, без окремого слота", () => {
    expect(scheduleRowLabels("Розклад 2.docx", undefined)).toEqual({ name: "Розклад 2.docx", slot: null });
  });
});
