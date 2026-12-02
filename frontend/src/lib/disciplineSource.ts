import type { FileDTO, ProvenanceDTO } from "../api";
import { lessonSources } from "./mapping";

/**
 * Файли-джерела дисципліни для шапки: об'єднання джерел її груп і занять без повторів, у порядку появи.
 * Підписи — `FileDTO.filename` («Розклад N.xlsx»); ручні записи без джерел підпису не дають.
 */
export function disciplineSources(items: readonly { provenance: ProvenanceDTO }[], files: FileDTO[]): string[] {
  return lessonSources(
    { sources: items.flatMap((item) => item.provenance.sources), addedManually: false, manuallyEditedFields: [] },
    files,
  );
}
