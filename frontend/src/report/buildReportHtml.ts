import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AnalysisDTO } from "../api";
import { SEMESTER_NAMES } from "../lib/labels";
import ReportDocument from "./ReportDocument";
import { REPORT_CSS } from "./reportStyles";

export interface ReportOptions {
  /** Тиждень календаря (з `/result`); без нього — 1. */
  week?: number;
  generatedAt: Date;
}

const escapeText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Самодостатній HTML звіту з одного `AnalysisDTO` (`api.md` §14). Оболонка — рядок, вміст — `renderToStaticMarkup`
 * (React екранує текст). Викликати лише для результату, що пройшов `exportAvailability`.
 */
export function buildReportHtml(analysis: AnalysisDTO, { week, generatedAt }: ReportOptions): string {
  const details = analysis.details;
  if (!details) throw new Error("Звіт неможливо побудувати без результату аналізу.");
  const semester = SEMESTER_NAMES[details.period.semester] ?? details.period.semester;
  const body = renderToStaticMarkup(createElement(ReportDocument, { analysis, week: week ?? 1, generatedAt }));
  return (
    `<!doctype html><html lang="uk"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">` +
    `<title>${escapeText(`Звіт GroupMatch — ${semester} семестр`)}</title>` +
    `<style>${REPORT_CSS}</style></head><body>${body}</body></html>`
  );
}
