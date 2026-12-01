import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

// 2.5: POST /disciplines — ручне відновлення пропущеного пункту ІНП; підтвердження — лише `true` (api.md §6).
let sent: { url: string; init: RequestInit }[] = [];

beforeEach(() => {
  sent = [];
  vi.stubGlobal("localStorage", { getItem: () => "session-secret", setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response(JSON.stringify({ data: {}, meta: { inputRevision: 4 } }), { status: 201 });
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("addDiscipline", () => {
  it("POST /disciplines з назвою, типом і confirmedPresentInInp: true; ревізія в If-Match", async () => {
    await api.addDiscipline("Теорія ігор", "ELECTIVE_FREE_CHOICE", 3);
    expect(sent[0].url).toBe("/api/v1/disciplines");
    expect(sent[0].init.method).toBe("POST");
    expect(JSON.parse(sent[0].init.body as string)).toEqual({
      name: "Теорія ігор",
      type: "ELECTIVE_FREE_CHOICE",
      confirmedPresentInInp: true,
    });
    expect(new Headers(sent[0].init.headers).get("If-Match")).toBe('"input-3"');
  });

  it("тип може бути null", async () => {
    await api.addDiscipline("Х", null, 1);
    expect(JSON.parse(sent[0].init.body as string).type).toBeNull();
  });
});
