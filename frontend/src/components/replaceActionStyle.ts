/** Спільний вигляд дії «Замінити» для ІНП і розкладів: розмір, підкреслення, видимий фокус; колір — за станом. */
export const REPLACE_FOCUS =
  "focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent";

/** `err` — для рядка FAILED у червоному блоці; `accent` — решта. Неактивний стан забарвлює `aria-disabled:text-muted`. */
export const replaceActionClass = (tone: "accent" | "err", busy: boolean): string =>
  [
    "inline-flex min-h-6 shrink-0 items-center whitespace-nowrap rounded text-xs font-semibold underline underline-offset-2",
    tone === "err" ? "text-err-fg" : "text-accent",
    busy ? "pointer-events-none aria-disabled:text-muted" : "cursor-pointer",
    REPLACE_FOCUS,
  ].join(" ");
