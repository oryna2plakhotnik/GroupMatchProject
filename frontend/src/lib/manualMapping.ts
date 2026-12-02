// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.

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
  takenBy: string | null;
}

export function canPickManually(_status: string, _courseCount: number): boolean {
  return false;
}

export function courseOptions(
  _courses: readonly CourseLike[],
  _mappings: readonly MappingLike[],
  _disciplineId: string,
  _disciplineNames: Record<string, string>,
): CourseOption[] {
  return [];
}

export function canConfirmSelection(_selectedIds: readonly string[], _options: readonly CourseOption[]): boolean {
  return false;
}
