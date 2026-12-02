// Скелет (етап S): без поведінки. Реалізація — у наступному коміті.
import type { DisciplineDTO, ScheduleCourseDTO } from "../api";
import type { MappingLike } from "../lib/manualMapping";

interface Props {
  discipline: DisciplineDTO;
  courses: ScheduleCourseDTO[];
  mappings: MappingLike[];
  disciplineNames: Record<string, string>;
  revision: number;
  onChanged: () => void | Promise<unknown>;
  /** Лише для тестів: показати відкритим. */
  defaultOpen?: boolean;
}

export default function ManualMappingPicker(_props: Props) {
  return null;
}
