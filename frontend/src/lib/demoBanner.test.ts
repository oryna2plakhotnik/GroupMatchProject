import { describe, expect, it } from "vitest";
import { demoBannerVisible, fileSnapshot } from "./demoData";

// Повторне рев'ю PR #184 (A): банер «це демо-дані» ховається після будь-якої зміни файлів на тій самій сторінці.
const f = (id: string, generation = 1) => ({ id, generation });

describe("fileSnapshot", () => {
  it("не залежить від порядку файлів", () => {
    expect(fileSnapshot([f("a"), f("b")])).toBe(fileSnapshot([f("b"), f("a")]));
  });
  it("змінюється після заміни файла (нове покоління), додавання й видалення", () => {
    const base = fileSnapshot([f("a"), f("b")]);
    expect(fileSnapshot([f("a"), f("b", 2)])).not.toBe(base);
    expect(fileSnapshot([f("a"), f("b"), f("c")])).not.toBe(base);
    expect(fileSnapshot([f("a")])).not.toBe(base);
  });
});

describe("demoBannerVisible", () => {
  const files = [f("inp"), f("sch")];
  it("не показується, якщо сторінку відкрито не після демо", () => {
    expect(demoBannerVisible(false, null, files)).toBe(false);
    expect(demoBannerVisible(false, fileSnapshot(files), files)).toBe(false);
  });
  it("показується після демо, поки знімок ще не зроблено, і поки файли ті самі", () => {
    expect(demoBannerVisible(true, null, files)).toBe(true);
    expect(demoBannerVisible(true, fileSnapshot(files), files)).toBe(true);
  });
  it("ховається після заміни, додавання чи видалення файла", () => {
    const snap = fileSnapshot(files);
    expect(demoBannerVisible(true, snap, [f("inp"), f("sch", 2)])).toBe(false);
    expect(demoBannerVisible(true, snap, [...files, f("sch2")])).toBe(false);
    expect(demoBannerVisible(true, snap, [f("inp")])).toBe(false);
  });
});
