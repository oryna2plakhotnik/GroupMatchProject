import type { ReactNode } from "react";

interface CardProps {
  as?: "div" | "section" | "article" | "li";
  /** Пунктирна рамка — для заглушок («Ще не реалізовано»). */
  dashed?: boolean;
  compact?: boolean;
  className?: string;
  children: ReactNode;
}

/** Контейнер секції: білий фон і межа 1 px, без тіней. */
export default function Card({ as: Tag = "div", dashed, compact, className = "", children }: CardProps) {
  const look = dashed ? "border-dashed bg-transparent" : "bg-white";
  return (
    <Tag className={`rounded-card border border-line ${look} ${compact ? "p-4" : "p-5"} ${className}`.trim()}>
      {children}
    </Tag>
  );
}

/** Смуга секції (малі великі літери на блакитному тлі), як у САЗ, але плоска. */
export function SectionBar({ children }: { children: ReactNode }) {
  return (
    <h2 className="rounded-ctl border border-bar-bd bg-bar px-4 py-[9px] text-xs font-semibold uppercase tracking-[0.08em] text-bar-fg">
      {children}
    </h2>
  );
}
