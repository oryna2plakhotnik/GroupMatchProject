import { forwardRef } from "react";
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import Icon from "./Icon";

interface FieldProps {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}

/** Підпис + елемент форми + підказка або помилка (помилка з іконкою й текстом). */
export function Field({ label, htmlFor, hint, error, children }: FieldProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-small font-medium leading-[18px]">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="flex items-start gap-1.5 text-small leading-[18px] text-err-fg">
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
  "h-10 w-full rounded-ctl border bg-white px-3 text-body placeholder:text-[#6B7597] " +
  "focus:border-accent focus:outline focus:outline-2 focus:outline-halo disabled:bg-page disabled:text-[#8A94B3]";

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

export function Select({ invalid, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return <select className={controlClass(invalid)} aria-invalid={invalid || undefined} {...rest} />;
}

/** Радіо або чекбокс із підписом. */
export function Option({
  children,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { children: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-[14px] leading-5">
      <input className="h-[18px] w-[18px] accent-accent" {...rest} />
      {children}
    </label>
  );
}
