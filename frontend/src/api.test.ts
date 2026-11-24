import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

// Назва файлу студента може містити ПІБ: у multipart-запиті розкладів замість неї йде нейтральне ім'я
// (Епік 4 §6.5, §14 п. 10; рев'ю PR #152, зауваження 2). Регресійний тест: повернення `file.name` має зламати CI.

let sent: { url: string; init: RequestInit }[] = [];

beforeEach(() => {
  sent = [];
  vi.stubGlobal("localStorage", { getItem: () => "session-secret", setItem: () => {}, removeItem: () => {} });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return new Response(JSON.stringify({ data: { items: [], inputChanged: false }, meta: { inputRevision: 2 } }), {
        status: 200,
      });
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

const chosen = (name: string) => new File(["вміст"], name);

describe("uploadSchedules", () => {
  it("надсилає файли під нейтральним ім'ям, з маніфестом SCHEDULE у порядку вибору", async () => {
    const { clientFileIds } = await api.uploadSchedules([chosen("Іваненко ФІ-3.xlsx"), chosen("Петренко.docx")], 1);
    const form = sent[0].init.body as FormData;
    expect(JSON.parse(form.get("manifest") as string)).toEqual(
      clientFileIds.map((clientFileId) => ({ clientFileId, sourceType: "SCHEDULE" })),
    );
    for (const id of clientFileIds) {
      expect((form.get(`file_${id}`) as File).name).toBe("upload");
    }
    expect(new Headers(sent[0].init.headers).get("If-Match")).toBe('"input-1"');
  });
});

describe("replaceFile", () => {
  it("надсилає файл заміни під нейтральним ім'ям", async () => {
    await api.replaceFile("f1", chosen("Іваненко ФІ-3.xlsx"), 2, 5);
    const form = sent[0].init.body as FormData;
    expect((form.get("file") as File).name).toBe("upload");
    expect(form.get("expectedGeneration")).toBe("2");
  });
});
