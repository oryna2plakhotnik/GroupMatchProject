import { describe, expect, it } from "vitest";
import {
  compatible,
  compatibleCatalog,
  inputFor,
  INPUT_REVISION,
  noSolutionCatalog,
  partial,
  partialCatalog,
  timedOut,
} from "../dev/fixtures/analysis";
import { toCalendarSource } from "./analysisView";
import { buildCalendarContext } from "./calendarView";

// Контекст календаря складається з того самого джерела, що й уроки (epics/05 §6.3, overview.md §5.1):
// каталог результату — лише для чинного COMPLETED, інакше актуальний InputDTO. Каталоги різних редакцій не змішуються.

describe("buildCalendarContext: джерело — чинний результат", () => {
  const input = inputFor(compatibleCatalog);
  const source = toCalendarSource(input, compatible, INPUT_REVISION);
  const ctx = buildCalendarContext(input, compatible, source);

  it("назви, групи й нерозміщені записи беруться з каталогу результату", () => {
    expect(source.kind).toBe("ANALYSIS");
    expect(ctx.disciplines).toEqual(compatibleCatalog.disciplines);
    expect(ctx.groups).toEqual(compatibleCatalog.groups);
    expect(ctx.unresolvedRecords).toEqual(compatibleCatalog.unresolvedRecords);
  });

  it("кількість тижнів — із періоду результату", () => {
    expect(ctx.effectiveWeekCount).toBe(compatible.details!.period.effectiveWeekCount);
  });

  it("позначки допустимості — з groupCategories, межі висновку — з режиму й покриття", () => {
    expect(ctx.groupAnalysis).toEqual(compatible.details!.groupCategories);
    expect(ctx.labelCtx).toEqual({
      mode: compatible.details!.disciplineAnalysis[0].classificationMode,
      coverage: compatible.coverage,
    });
  });

  it("за часткового покриття межа «лише для перевіреної частини» потрапляє в контекст", () => {
    const partialInput = inputFor(partialCatalog, "PARTIAL");
    const partialSource = toCalendarSource(partialInput, partial, INPUT_REVISION);
    expect(buildCalendarContext(partialInput, partial, partialSource).labelCtx?.coverage).toBe("PARTIAL");
  });
});

describe("buildCalendarContext: джерело — InputDTO", () => {
  it("TIMED_OUT (details = null): дані з входу, без позначок допустимості", () => {
    const input = inputFor(compatibleCatalog);
    const source = toCalendarSource(input, timedOut, INPUT_REVISION);
    const ctx = buildCalendarContext(input, timedOut, source);
    expect(source.kind).toBe("INPUT");
    expect(ctx.disciplines).toEqual(input.disciplines);
    expect(ctx.groups).toEqual(input.groups);
    expect(ctx.unresolvedRecords).toEqual(input.unresolvedRecords);
    expect(ctx.effectiveWeekCount).toBe(input.period.effectiveWeekCount);
    expect(ctx.groupAnalysis).toBeNull();
    expect(ctx.labelCtx).toBeNull();
  });

  it("результат застарілої редакції не змішується зі входом: каталог і позначки результату не використовуються", () => {
    // Вхід уже інший (інші дисципліни й групи), а збережений результат — для попередньої редакції.
    const input = inputFor(noSolutionCatalog);
    const source = toCalendarSource(input, compatible, INPUT_REVISION + 1);
    const ctx = buildCalendarContext(input, compatible, source);
    expect(source.kind).toBe("INPUT");
    expect(ctx.disciplines).toEqual(noSolutionCatalog.disciplines);
    expect(ctx.groups).toEqual(noSolutionCatalog.groups);
    expect(ctx.disciplines).not.toEqual(compatibleCatalog.disciplines);
    expect(ctx.groupAnalysis).toBeNull();
    expect(ctx.labelCtx).toBeNull();
  });

  it("відсутній результат (analysis = null) — теж вхід без позначок", () => {
    const input = inputFor(compatibleCatalog);
    const source = toCalendarSource(input, null, INPUT_REVISION);
    const ctx = buildCalendarContext(input, null, source);
    expect(ctx.groupAnalysis).toBeNull();
    expect(ctx.labelCtx).toBeNull();
    expect(ctx.groups).toEqual(input.groups);
  });
});
