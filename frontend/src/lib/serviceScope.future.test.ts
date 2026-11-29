import { describe, expect, it } from "vitest";
import { AVAILABILITY, SERVICE_DOES } from "./serviceScope";

// Повторне рев'ю PR #184 (B): те, що ще не працює в main, у «Що робить сервіс» не описується теперішнім часом.
describe("serviceScope: непрацююче не подається як робоче", () => {
  it("календар, поки AVAILABILITY.calendar = false, описано майбутнім часом", () => {
    const calendarReady = AVAILABILITY.find((a) => a.key === "calendar")?.ready;
    const line = SERVICE_DOES.find((l) => l.includes("Усі заняття")) ?? "";
    expect(line).not.toBe("");
    if (!calendarReady) {
      expect(line).toMatch(/^Покаже /);
      expect(line).not.toMatch(/^Показує /);
    }
  });
});
