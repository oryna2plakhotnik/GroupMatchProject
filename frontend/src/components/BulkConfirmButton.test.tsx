import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { GroupDTO } from "../api";
import BulkConfirmButton, { BulkConfirmFeedback, useBulkConfirm } from "./BulkConfirmButton";

// Рендер у рядок (node, без jsdom). Цикл запитів перевіряє bulkConfirm.test.ts; кліки й підсумок після виконання — вручну.

const wrap = (node: React.ReactNode) =>
  renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);
const group = (id: string, status: string) => ({ id, name: id, status }) as unknown as GroupDTO;
function Probe({ groups }: { groups: GroupDTO[] }) {
  const bulk = useBulkConfirm({ groups, revision: 2, onChanged: () => {} });
  return (
    <>
      <BulkConfirmButton bulk={bulk} disciplineName="Алгебра" />
      <BulkConfirmFeedback bulk={bulk} />
    </>
  );
}
const render = (groups: GroupDTO[]) => wrap(<Probe groups={groups} />);

describe("BulkConfirmButton", () => {
  it("показує кнопку «Підтвердити розклад» без числа; пояснення про неповні групи — у підказці кнопки", () => {
    const html = render([group("a", "UNCHECKED_MISSING_DATA"), group("b", "UNCHECKED_MISSING_DATA")]);
    expect(html).toContain("Підтвердити розклад");
    expect(html).toContain('title="Групи з неповними або некоректними даними лишаться непідтвердженими."');
    expect(html).not.toContain("Підтверджено груп");
    expect(html).not.toMatch(/Підтвердити розклад[^<]*\d/);
    expect(html).toContain('aria-label="Підтвердити розклад: Алгебра"');
  });

  it("нічого не показує, коли всі групи вже підтверджені або груп немає", () => {
    expect(render([group("a", "COMPLETE")])).toBe("");
    expect(render([])).toBe("");
  });
});
