// Скелет (етап S): сигнатури без поведінки. Реалізація — у наступному коміті.
import type { FileDTO, ProvenanceDTO } from "../api";

export function disciplineSources(_items: readonly { provenance: ProvenanceDTO }[], _files: FileDTO[]): string[] {
  return [];
}
