// Ручний вибір відповідника серед курсів розкладів (US-06, US-08). Чинний API (`PUT /disciplines/{id}/mapping`)
// приймає будь-які курси чинних розкладів, не зайняті іншою дисципліною. Тут лише відбір і підписи для показу:
// остаточно перевіряє сервер (409 MAPPING_CONFLICT). Зміна вже підтвердженого відповідника поза PR1.

export interface CourseLike {
  id: string;
  name: string;
  location: string;
}

export interface MappingLike {
  disciplineId: string;
  courseRecordIds: string[];
}

export interface CourseOption extends CourseLike {
  /** Назва дисципліни, з якою курс уже зіставлено; `null` — курс вільний. */
  takenBy: string | null;
}

/** Лише для дисциплін без підтвердженого відповідника і коли є з чого вибирати. */
export function canPickManually(status: string, courseCount: number): boolean {
  return courseCount > 0 && (status === "NOT_FOUND_IN_SCHEDULE" || status === "NEEDS_MATCHING_CONFIRMATION");
}

export function courseOptions(
  courses: readonly CourseLike[],
  mappings: readonly MappingLike[],
  disciplineId: string,
  disciplineNames: Record<string, string>,
): CourseOption[] {
  const owner = new Map<string, string>();
  for (const mapping of mappings) {
    if (mapping.disciplineId === disciplineId) continue;
    for (const courseId of mapping.courseRecordIds) owner.set(courseId, mapping.disciplineId);
  }
  return courses.map((course) => {
    const ownerId = owner.get(course.id);
    return {
      ...course,
      takenBy: ownerId === undefined ? null : (disciplineNames[ownerId] ?? "іншою дисципліною"),
    };
  });
}

/** Потрібен хоча б один курс, усі відомі й вільні. */
export function canConfirmSelection(selectedIds: readonly string[], options: readonly CourseOption[]): boolean {
  if (selectedIds.length === 0) return false;
  return selectedIds.every((id) => {
    const option = options.find((o) => o.id === id);
    return option !== undefined && option.takenBy === null;
  });
}

/** Чернетка вибору існує, лише поки список відкрито: прихований вибір не повинен викликати діалог про зміни. */
export function manualMappingDirty(open: boolean, selectedIds: readonly string[]): boolean {
  return open && selectedIds.length > 0;
}
