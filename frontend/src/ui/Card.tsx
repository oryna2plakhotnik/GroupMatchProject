import type { ReactNode } from "react";

interface CardProps {
  as?: "div" | "section" | "article" | "li";
  /** Пунктирна рамка — для заглушок («Ще не реалізовано»). */
  dashed?: boolean;
  compact?: boolean;
  className?: string;
  id?: string;
  children: ReactNode;
}

/** Контейнер секції: темний фон картки й межа 1 px, без тіней. */
export default function Card({ as: Tag = "div", dashed, compact, className = "", id, children }: CardProps) {
  const look = dashed ? "border-dashed bg-transparent" : "bg-card";
  return (
    <Tag id={id} className={`rounded-card border border-line ${look} ${compact ? "p-4" : "p-5"} ${className}`.trim()}>
      {children}
    </Tag>
  );
}
