import type { ReactNode } from "react";
import Icon, { type IconName } from "./Icon";

export type AlertTone = "info" | "ok" | "warn" | "err";

const TONES: Record<AlertTone, { box: string; icon: IconName }> = {
  info: { box: "border-info-bd bg-info-bg text-info-fg", icon: "info" },
  ok: { box: "border-ok-bd bg-ok-bg text-ok-fg", icon: "check-circle" },
  warn: { box: "border-warn-bd bg-warn-bg text-warn-fg", icon: "alert" },
  err: { box: "border-err-bd bg-err-bg text-err-fg", icon: "x-circle" },
};

interface AlertProps {
  tone: AlertTone;
  title?: string;
  /** Власна іконка замість типової для тону (наприклад, замок для правил приватності). */
  icon?: IconName;
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
}

/** Повідомлення: іконка + текст; помилки анонсуються екранним зчитувачем (role="alert"). */
export default function Alert({ tone, title, icon, action, className = "", children }: AlertProps) {
  const t = TONES[tone];
  return (
    <div
      role={tone === "err" ? "alert" : undefined}
      className={`flex items-start gap-3 rounded-ctl border px-4 py-3 text-[14px] leading-5 ${t.box} ${className}`.trim()}
    >
      <Icon name={icon ?? t.icon} size={20} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
      {action}
    </div>
  );
}
