import { forwardRef } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import Icon from "./Icon";

interface FieldProps {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string | null;
  /** `id` повідомлення про помилку: для `aria-describedby` елемента форми. */
  errorId?: string;
  children: ReactNode;
}

/** Підпис + елемент форми + підказка або помилка (помилка з іконкою й текстом). */
export function Field({ label, htmlFor, hint, error, errorId, children }: FieldProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-small font-medium leading-[18px]">
        {label}
      </label>
      {children}
      {error ? (
        <p id={errorId} role="alert" className="flex items-start gap-1.5 text-small leading-[18px] text-err-fg">
          <Icon name="x-circle" size={14} className="mt-0.5" />
          {error}
        </p>
      ) : (
        hint && <p className="text-small leading-[18px] text-muted">{hint}</p>
      )}
    </div>
  );
}

const CONTROL =
  "h-10 w-full rounded-ctl border bg-soft px-3 text-body placeholder:text-outline " +
  "focus:border-accent focus:outline focus:outline-2 focus:outline-halo disabled:bg-page disabled:text-[#6F7389]";

export const controlClass = (invalid?: boolean) => `${CONTROL} ${invalid ? "border-err-line" : "border-line-strong"}`;

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ invalid, className = "", ...rest }, ref) {
    return (
      <input
        ref={ref}
        className={`${controlClass(invalid)} ${className}`.trim()}
        aria-invalid={invalid || undefined}
        {...rest}
      />
    );
  },
);

/** Радіо або чекбокс із підписом. */
export function Option({
  children,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { children: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-[14px] leading-5">
      <input className="gm-choice" {...rest} />
      {children}
    </label>
  );
}
