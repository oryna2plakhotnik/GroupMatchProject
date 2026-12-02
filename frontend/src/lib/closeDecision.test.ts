import { describe, expect, it } from "vitest";
import { closeDecision, createdGroupsNotice } from "./closeDecision";

// Що робити, коли студент намагається закрити форму (Esc, ×, «Скасувати», клік по фону). Дані не втрачаються мовчки:
// чиста форма закривається одразу; брудна — лише після підтвердження; під час збереження закрити не можна.
// Група, створена поетапним додаванням, уже збережена на сервері, тож студента про це попереджають.

const clean = { dirty: false, createdGroups: 0, busy: false };

describe("closeDecision", () => {
  it("чиста форма закривається одразу", () => {
    expect(closeDecision(clean)).toEqual({ kind: "close" });
  });

  it("брудна форма — підтвердження втрати введених даних", () => {
    const decision = closeDecision({ ...clean, dirty: true });
    expect(decision).toMatchObject({ kind: "confirm", title: "Скасувати незбережені зміни?" });
    expect(decision.kind === "confirm" && decision.createdGroupNotice).toBeNull();
  });

  it("під час збереження закрити не можна, навіть чисту форму", () => {
    expect(closeDecision({ ...clean, busy: true })).toEqual({ kind: "blocked" });
    expect(closeDecision({ ...clean, dirty: true, busy: true })).toEqual({ kind: "blocked" });
  });

  it("брудна форма зі створеною групою: підтвердження й пояснення, що група вже збережена", () => {
    const decision = closeDecision({ dirty: true, createdGroups: 1, busy: false });
    expect(decision.kind).toBe("confirm");
    expect(decision.kind === "confirm" && decision.createdGroupNotice).toBe(createdGroupsNotice(1));
  });

  it("чиста форма, але група створена: попередження все одно показується (група лишиться без занять)", () => {
    const decision = closeDecision({ dirty: false, createdGroups: 1, busy: false });
    expect(decision).toMatchObject({ kind: "confirm", title: "Закрити без додавання заняття?" });
    expect(decision.kind === "confirm" && decision.createdGroupNotice).toBe(createdGroupsNotice(1));
  });
});

describe("createdGroupsNotice", () => {
  it("одна група: не обіцяє відкату, каже, що група залишиться без занять і як це виправити", () => {
    const text = createdGroupsNotice(1);
    expect(text).toContain("уже збережено на сервері");
    expect(text).toContain("без занять");
    expect(text).toContain("видалити");
  });

  it("кілька груп: називає кількість", () => {
    expect(createdGroupsNotice(3)).toContain("3");
  });
});
