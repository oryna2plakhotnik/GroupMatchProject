import { describe, expect, it } from "vitest";
import { compatible, compatibleCatalog, inputFor, noSolution, noSolutionCatalog, INPUT_REVISION } from "../dev/fixtures/analysis";
import { toCalendarSource } from "./analysisView";
import { layoutClusters } from "./calendarLayout";
import {
  eventAriaLabel,
  eventSubtitle,
  groupsLabel,
  lessonsCountLabel,
  lessonTone,
  lessonsOfGroup,
  overlapsForLesson,
  type CalendarContext,
} from "./calendarView";

const ctxOf = (catalog: typeof compatibleCatalog): CalendarContext => ({
  disciplines: catalog.disciplines,
  groups: catalog.groups,
  unresolvedRecords: catalog.unresolvedRecords,
  effectiveWeekCount: 14,
  groupAnalysis: null,
  labelCtx: null,
});

describe("layoutClusters", () => {
  it("розбиває день на кластери одночасних подій", () => {
    const e = (id: string, startTime: string, endTime: string) => ({ id, startTime, endTime });
    const clusters = layoutClusters([e("a", "10:00", "11:20"), e("b", "10:30", "11:50"), e("c", "13:00", "14:20")]);
    expect(clusters.map((c) => c.map((p) => p.event.id))).toEqual([["a", "b"], ["c"]]);
  });
});

describe("lessonsCountLabel", () => {
  it("відмінює «заняття»: 1 заняття, 2–4 заняття, 5+ і 11–14 занять", () => {
    expect(lessonsCountLabel(1)).toBe("1 заняття");
    expect(lessonsCountLabel(2)).toBe("2 заняття");
    expect(lessonsCountLabel(4)).toBe("4 заняття");
    expect(lessonsCountLabel(5)).toBe("5 занять");
    expect(lessonsCountLabel(11)).toBe("11 занять");
    expect(lessonsCountLabel(13)).toBe("13 занять");
    expect(lessonsCountLabel(21)).toBe("21 заняття");
    expect(lessonsCountLabel(0)).toBe("0 занять");
  });
});

describe("calendarView", () => {
  const input = inputFor(compatibleCatalog);
  const source = toCalendarSource(input, compatible, INPUT_REVISION);
  const ctx = ctxOf(compatibleCatalog);

  it("спільна лекція — один рядок з усіма групами", () => {
    const lecture = compatibleCatalog.lessons.find((l) => l.id === "l-Г-лекція");
    expect(lecture && groupsLabel(ctx, lecture)).toBe("спільна лекція: групи Г1, Г2");
  });

  it("підпис події: лекція (спільна чи одногрупна) — просто «лекція», практичне — «Гр. …»", () => {
    const shared = compatibleCatalog.lessons.find((l) => l.id === "l-Г-лекція")!;
    expect(eventSubtitle(ctx, shared)).toBe("лекція");
    expect(eventSubtitle(ctx, { ...shared, groupIds: [shared.groupIds[0]] })).toBe("лекція");
    const practice = compatibleCatalog.lessons.find((l) => l.id === "l-А1")!;
    expect(eventSubtitle(ctx, practice)).toBe(groupsLabel(ctx, practice));
    expect(eventSubtitle(ctx, practice)).toMatch(/^Гр\. /);
  });

  it("aria-label містить дисципліну, групу й час", () => {
    const l = compatibleCatalog.lessons.find((x) => x.id === "l-А1");
    expect(l && eventAriaLabel(source, ctx, l)).toContain("Дисципліна А");
    expect(l && eventAriaLabel(source, ctx, l)).toContain("Пн 08:30–09:50");
  });

  it("джерело INPUT не дає позначок перетину", () => {
    const inputSource = toCalendarSource(input, null, INPUT_REVISION);
    expect(inputSource.overlaps).toBeNull();
    for (const l of compatibleCatalog.lessons) {
      expect(overlapsForLesson(inputSource, l.id)).toEqual([]);
      expect(lessonTone(inputSource, ctx, l)).not.toBe("warn");
    }
  });

  it("тон warn лише для перетинів з calendarOverlaps, не для ALTERNATIVE_GROUPS", () => {
    const g1 = compatibleCatalog.lessons.find((l) => l.id === "l-Г1");
    const alt = source.overlaps?.find((o) => o.kind === "ALTERNATIVE_GROUPS" && g1 && o.lessonIds.includes(g1.id));
    expect(alt).toBeDefined();
    expect(g1 && lessonTone(source, ctx, g1)).not.toBe("warn");
    const cross = source.overlaps?.find((o) => o.kind === "CROSS_DISCIPLINE");
    const crossLesson = cross && source.lessons.find((l) => l.id === cross.lessonIds[0]);
    expect(crossLesson && lessonTone(source, ctx, crossLesson)).toBe("warn");
  });

  it("lessonsOfGroup повертає всі заняття групи, спільну лекцію один раз", () => {
    const own = lessonsOfGroup(compatibleCatalog.lessons, "g-Г1");
    expect(own.map((l) => l.id).sort()).toEqual(["l-Г-лекція", "l-Г1"]);
  });

  it("без вхідних змін: у фікстурі без рішення джерело ANALYSIS містить перетини", () => {
    const s = toCalendarSource(inputFor(noSolutionCatalog), noSolution, INPUT_REVISION);
    expect(s.kind).toBe("ANALYSIS");
    expect(s.overlaps?.length).toBeGreaterThan(0);
  });
});
