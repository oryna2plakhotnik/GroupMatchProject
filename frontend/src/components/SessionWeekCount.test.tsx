import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PeriodDTO } from "../api";
import SessionWeekCount from "./SessionWeekCount";

// Поле «Кількість тижнів» у картці «Сесія» (2.5): значення з сервера, межі 1–30, блокування під час мутацій.
const period = (over: Partial<PeriodDTO> = {}): PeriodDTO =>
  ({ semester: "AUTUMN", weekCount: 14, effectiveWeekCount: 14, ...over }) as PeriodDTO;

const render = (ui: ReactElement, client = new QueryClient()) =>
  renderToStaticMarkup(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);

describe("SessionWeekCount", () => {
  it("показує поточну кількість тижнів і межі 1–30", () => {
    const html = render(<SessionWeekCount period={period()} revision={1} onChanged={() => {}} />);
    expect(html).toContain("Кількість тижнів");
    expect(html).toContain('value="14"');
    expect(html).toContain('min="1"');
    expect(html).toContain('max="30"');
  });

  it("пояснює розбіжність, коли заняття виходять за weekCount (не помилка)", () => {
    const html = render(<SessionWeekCount period={period({ weekCount: 5, effectiveWeekCount: 12 })} revision={1} onChanged={() => {}} />);
    expect(html).toContain("12");
    expect(html).toContain("заняття");
  });

  it("під час будь-якої мутації кнопка збереження aria-disabled, а не disabled", () => {
    const client = new QueryClient();
    void client.getMutationCache().build(client, { mutationFn: () => new Promise<void>(() => {}) }).execute(undefined);
    const html = render(<SessionWeekCount period={period()} revision={1} onChanged={() => {}} />, client);
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('disabled=""');
  });
});
