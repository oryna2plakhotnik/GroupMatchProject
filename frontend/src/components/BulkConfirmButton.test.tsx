import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { GroupDTO } from "../api";
import { groupConfirmAction } from "../lib/menuActions";
import BulkConfirmButton from "./BulkConfirmButton";

// Рендер у рядок (node, без jsdom). Цикл запитів перевіряє bulkConfirm.test.ts; кліки й підсумок після виконання — вручну.

const wrap = (node: React.ReactNode) =>
  renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);
const group = (id: string, status: string) => ({ id, name: id, status }) as unknown as GroupDTO;
const render = (groups: GroupDTO[]) =>
  wrap(<BulkConfirmButton disciplineName="Алгебра" groups={groups} revision={2} onChanged={() => {}} />);

describe("BulkConfirmButton", () => {
  it("показує кнопку «Підтвердити розклад» без числа й пояснення про неповні групи", () => {
    const html = render([group("a", "UNCHECKED_MISSING_DATA"), group("b", "UNCHECKED_MISSING_DATA")]);
    expect(html).toContain("Підтвердити розклад");
    expect(html).toContain("лишаться непідтвердженими");
    expect(html).not.toMatch(/Підтвердити розклад[^<]*\d/);
    expect(html).toContain('aria-label="Підтвердити розклад: Алгебра"');
  });

  it("нічого не показує, коли всі групи вже підтверджені або груп немає", () => {
    expect(render([group("a", "COMPLETE")])).toBe("");
    expect(render([])).toBe("");
  });
});

describe("groupConfirmAction (меню групи)", () => {
  it("непідтверджена група: «Підтвердити склад занять», підтверджена: «Скасувати підтвердження»", () => {
    expect(groupConfirmAction(group("a", "UNCHECKED_MISSING_DATA"), "Алгебра")).toMatchObject({
      id: "confirm",
      label: "Підтвердити склад занять",
      ariaLabel: "Підтвердити склад занять: група a, Алгебра",
    });
    expect(groupConfirmAction(group("a", "COMPLETE"), "Алгебра")).toMatchObject({
      id: "unconfirm",
      label: "Скасувати підтвердження",
    });
  });
});
