import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ReplacementImpactDTO } from "../api";
import ReplaceConfirmDialog from "./ReplaceConfirmDialog";

const impact = (over: Partial<ReplacementImpactDTO> = {}): ReplacementImpactDTO => ({
  fileId: "f1",
  generation: 2,
  affectedEditCount: 3,
  affectedManualEntityIds: ["a", "b"],
  affectedMappingDisciplineIds: [],
  affectedDuplicateDecisionCount: 1,
  ...over,
});

const render = (props: Partial<Parameters<typeof ReplaceConfirmDialog>[0]> = {}) =>
  renderToStaticMarkup(
    <ReplaceConfirmDialog impact={impact()} sourceType="SCHEDULE" busy={false} onConfirm={() => {}} onCancel={() => {}} {...props} />,
  );

describe("ReplaceConfirmDialog (US-05.2)", () => {
  it("попереджає, що правки до записів цього файлу буде втрачено, і перелічує втрати з кількостями", () => {
    const html = render();
    expect(html).toContain("буде втрачено");
    expect(html).toContain("3");
    expect(html).toContain("2");
    expect(html).not.toContain("зіставлен"); // нульова категорія не показується
  });

  it("має явні кнопки «Замінити й втратити правки» і «Скасувати»", () => {
    const html = render();
    expect(html).toContain("Замінити й втратити правки");
    expect(html).toContain("Скасувати");
  });

  it("під час busy кнопка підтвердження aria-disabled, а не disabled", () => {
    const html = render({ busy: true });
    expect(html).toContain('aria-disabled="true"');
  });

  it("для ІНП додатково попереджає про скидання підтвердження переліку", () => {
    expect(render({ sourceType: "INP" })).toContain("переліку");
    expect(render({ sourceType: "SCHEDULE" })).not.toContain("переліку");
  });

  it("без наслідків (impact = null) тексту втрат немає", () => {
    expect(render({ impact: null })).not.toContain("буде втрачено");
  });

  it("не стверджує безумовно, що правки до інших файлів збережуться (рішення щодо дублів можуть зачіпати обидва файли)", () => {
    const html = render();
    expect(html).not.toContain("Правки до інших файлів збережуться");
    expect(html).toContain("незалежні від цього файлу");
  });

  it("згадує підтвердження груп зачеплених дисциплін", () => {
    expect(render()).toContain("груп");
  });
});
