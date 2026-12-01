import { forwardRef } from "react";
import type { ButtonHTMLAttributes } from "react";
import Icon, { type IconName } from "./Icon";

export type ButtonVariant = "primary" | "secondary" | "tonal" | "link" | "onNavy";
export type ButtonSize = "md" | "sm";

interface StyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
}

const BASE =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-ctl border font-semibold " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed aria-disabled:cursor-not-allowed";

const DISABLED =
  "disabled:border-line disabled:bg-soft disabled:text-[#6F7389] aria-disabled:border-line aria-disabled:bg-soft aria-disabled:text-[#6F7389]";

const VARIANTS: Record<ButtonVariant, string> = {
  // Колір межі задає сам варіант (border-transparent у спільній базі перебивав би border-line-strong тощо).
  primary: `border-transparent bg-primary text-on-primary enabled:hover:bg-primary-hover ${DISABLED}`,
  secondary: `border-line-strong bg-transparent text-ink enabled:hover:border-accent enabled:hover:bg-soft ${DISABLED}`,
  // Залита тональна кнопка: головна дія другого плану (наприклад, «Додати ще розклад», підтвердження точного збігу).
  tonal: `border-transparent bg-sel text-ink enabled:hover:bg-sel-hover ${DISABLED}`,
  link: "rounded border-transparent p-0 text-[13px] leading-5 text-accent hover:underline",
  onNavy: "h-9 border-line-strong px-[18px] text-[13px] leading-5 text-ink hover:bg-soft",
};

const SIZES: Record<ButtonSize, string> = {
  md: "h-10 px-[18px] text-[14px] leading-5",
  sm: "h-8 px-3 text-[13px] leading-5",
};

/** Класи кнопки для елементів, що не є <button> (наприклад, <Link>). */
export function buttonClass({ variant = "primary", size = "md", block = false }: StyleOptions = {}): string {
  const sizing = variant === "link" || variant === "onNavy" ? "" : SIZES[size];
  return [BASE, VARIANTS[variant], sizing, block ? "w-full" : ""].filter(Boolean).join(" ");
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, StyleOptions {
  loading?: boolean;
  /**
   * Дію тимчасово заблоковано (триває мутація), але кнопка лишається в фокусі: `aria-disabled` замість
   * нативного `disabled`, який скидає фокус клавіатури. Клік у цьому стані ігнорується. `loading` діє так само.
   */
  busy?: boolean;
  icon?: IconName;
  iconRight?: IconName;
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    block,
    loading,
    busy,
    icon,
    iconRight,
    type = "button",
    disabled,
    className = "",
    children,
    onClick,
    ...rest
  },
  ref,
) {
  const blocked = Boolean(busy || loading);
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-disabled={blocked || undefined}
      onClick={blocked ? (e) => e.preventDefault() : onClick}
      className={`${buttonClass({ variant, size, block })} ${className}`.trim()}
      {...rest}
    >
      {loading ? <Icon name="spinner" /> : icon && <Icon name={icon} />}
      {children}
      {iconRight && !loading && <Icon name={iconRight} />}
    </button>
  );
});

export default Button;
