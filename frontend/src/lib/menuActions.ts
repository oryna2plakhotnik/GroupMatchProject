import type { GroupDTO } from "../api";
import { CONFIRM_LABELS, EDIT_TOGGLE_OPEN } from "./labels";
import { groupLabel } from "./groupLabel";

/**
 * Дія контекстного меню. Меню лише збирає дії, що вже є в застосунку; нових можливостей воно не додає.
 * `ariaLabel` називає об'єкт дії (група, заняття, дисципліна) і містить видимий `label` (WCAG 2.5.3).
 */
export interface MenuAction {
  id: string;
  label: string;
  ariaLabel?: string;
  destructive?: boolean;
  /** Дія зараз недоступна: пункт лишається в меню з поясненням, як дійти до неї, а не зникає. */
  disabledReason?: string;
}

export function groupActions(groupName: string, disciplineName: string): MenuAction[] {
  return [
    { id: "rename", label: "Перейменувати групу", ariaLabel: `Перейменувати групу ${groupName}: ${disciplineName}` },
    {
      id: "delete",
      label: "Видалити групу",
      ariaLabel: `Видалити групу ${groupName}: ${disciplineName}`,
      destructive: true,
    },
  ];
}

/** `lessonLabel` — короткий опис заняття («практичне, Вт 10:00»), як і в доступних назвах кнопок. */
export function lessonActions(lessonLabel: string): MenuAction[] {
  return [
    { id: "edit", label: "Змінити заняття", ariaLabel: `Змінити заняття: ${lessonLabel}` },
    { id: "delete", label: "Видалити заняття", ariaLabel: `Видалити заняття: ${lessonLabel}`, destructive: true },
  ];
}

export function disciplineActions(options: {
  disciplineName: string;
  hasSessionSemester: boolean;
  status: string;
  canDeclareNoClasses: boolean;
  /** Порожня дисципліна з панеллю стану: «Немає планових занять» є в самій панелі. */
  emptyPanel: boolean;
}): MenuAction[] {
  const actions: MenuAction[] = [];
  if (options.hasSessionSemester) actions.push({ id: "edit-type-semester", label: EDIT_TOGGLE_OPEN });
  // Для NO_SCHEDULED_CLASSES доступна видима дія «Повернути регулярні заняття», а не цей пункт меню.
  if (options.status !== "NO_SCHEDULED_CLASSES" && !options.emptyPanel) {
    actions.push({
      id: "no-classes",
      label: CONFIRM_LABELS.noClasses,
      ariaLabel: `${CONFIRM_LABELS.noClasses}: ${options.disciplineName}`,
      ...(options.canDeclareNoClasses ? {} : { disabledReason: CONFIRM_LABELS.noClassesHidden }),
    });
  }
  return actions;
}

/** Індивідуальне підтвердження або скасування складу занять групи (US-06): дія з рядка групи тепер у її меню. */
export function groupConfirmAction(group: GroupDTO, disciplineName: string): MenuAction {
  const confirmed = group.status === "COMPLETE";
  const label = confirmed ? CONFIRM_LABELS.groupCancel : CONFIRM_LABELS.groupConfirm;
  return {
    id: confirmed ? "unconfirm" : "confirm",
    label,
    ariaLabel: `${label}: група ${groupLabel(group)}, ${disciplineName}`,
  };
}
