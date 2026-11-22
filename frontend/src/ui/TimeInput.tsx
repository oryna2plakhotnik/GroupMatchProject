import { forwardRef } from "react";
import type { InputHTMLAttributes } from "react";
import { TIME_PATTERN, formatTimeInput } from "../lib/lessonTime";
import { Input } from "./Field";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> & {
  value: string;
  /** Нове значення вже після маски «ГГ:ХХ». */
  onValueChange: (value: string) => void;
};

/**
 * Текстове поле 24-годинного часу «ГГ:ХХ» (специфікація: docs/epics/08-data-corrections.md §6.7).
 * Замість нативного `type="time"`, який показує AM/PM за регіоном ОС. Некоректний час блокує нативна валідація форми.
 */
const TimeInput = forwardRef<HTMLInputElement, Props>(function TimeInput({ value, onValueChange, ...rest }, ref) {
  return (
    <Input
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      placeholder="ГГ:ХХ"
      pattern={TIME_PATTERN}
      title="Час у форматі ГГ:ХХ, наприклад 08:30"
      value={value}
      onChange={(e) => onValueChange(formatTimeInput(e.target.value))}
      {...rest}
    />
  );
});

export default TimeInput;
