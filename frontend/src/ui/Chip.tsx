import type { ReactNode } from "react";
import Icon, { type IconName } from "./Icon";

export type Tone = "ok" | "warn" | "err" | "info" | "man" | "neu";

const TONES: Record<Tone, string> = {
  ok: "border-ok-bd bg-ok-bg text-ok-fg",
  warn: "border-warn-bd bg-warn-bg text-warn-fg",
  err: "border-err-bd bg-err-bg text-err-fg",
  info: "border-info-bd bg-info-bg text-info-fg",
  man: "border-man-bd bg-man-bg text-man-fg",
  neu: "border-neu-bd bg-neu-bg text-neu-fg",
};

interface ChipProps {
  tone: Tone;
  icon?: IconName;
  children: ReactNode;
}

/** Мітка стану: колір + іконка + текст (стан ніколи не передається лише кольором). */
export default function Chip({ tone, icon, children }: ChipProps) {
  return (
    <span
      className={`inline-flex min-h-6 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}
    >
      {icon && <Icon name={icon} size={14} />}
      {children}
    </span>
  );
}
