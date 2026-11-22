import { comboboxKeyAction, nextActiveIndex, type ComboboxAction } from "./lessonTime";

/**
 * Клавіатура поля «День» (`Dropdown`): логіка «Початок» (`comboboxKeyAction`) плюс поведінка нативного select.
 * Закритий список відкривають ↓ і ↑ (Enter веде до наступного поля, пробіл відкриває нативним кліком по кнопці).
 * У відкритому списку пробіл, як і Enter, вибирає підсвічений пункт, Home і End переходять до першого й останнього.
 * `null` — клавішу не перехоплюємо.
 */
export function dropdownKeyAction(input: {
  open: boolean;
  key: string;
  active: number;
  length: number;
}): ComboboxAction | null {
  const { open, key, active, length } = input;
  if (!open) return key === "ArrowUp" ? { type: "open" } : comboboxKeyAction(input);
  if (key === " ") return { type: "pick", index: active };
  if (key === "Home") return { type: "move", index: 0 };
  if (key === "End") return { type: "move", index: length - 1 };
  if (key === "ArrowDown" || key === "ArrowUp") return { type: "move", index: nextActiveIndex(active, key, length) };
  return comboboxKeyAction(input);
}
