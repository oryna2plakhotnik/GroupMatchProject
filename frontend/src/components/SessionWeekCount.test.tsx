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

  it("не дублює повідомлення про розбіжність: його показує лише CheckPage (api.md §2 вимагає одне)", () => {
    const html = render(<SessionWeekCount period={period({ weekCount: 5, effectiveWeekCount: 12 })} revision={1} onChanged={() => {}} />);
    expect(html).not.toContain("сягають");
    expect(html).not.toContain("12-го");
  });

  it("підказка про межі 1–30 пов'язана з полем через aria-describedby", () => {
    const html = render(<SessionWeekCount period={period()} revision={1} onChanged={() => {}} />);
    const described = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(described).toBeTruthy();
    expect(html).toContain(`id="${described}"`);
    expect(html).toContain("від 1 до 30");
  });

  it("під час будь-якої мутації кнопка збереження aria-disabled, а не disabled", () => {
    const client = new QueryClient();
    void client.getMutationCache().build(client, { mutationFn: () => new Promise<void>(() => {}) }).execute(undefined);
    const html = render(<SessionWeekCount period={period()} revision={1} onChanged={() => {}} />, client);
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toContain('disabled=""');
  });
});
