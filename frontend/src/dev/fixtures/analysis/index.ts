// МОК для розробки — не результат аналізу. Єдина точка імпорту фікстур; використовується лише dev-маршрутом і тестами.
export { INPUT_REVISION, inputFor } from "./builders";
export { catalog as compatibleCatalog, compatible } from "./compatible";
export { catalog as noSolutionCatalog, noSolution } from "./noSolution";
export { catalog as partialCatalog, partial } from "./partial";
export { catalog as nonOverlappingWeeksCatalog, nonOverlappingWeeks } from "./nonOverlappingWeeks";
export { failedInternal, failedInterrupted, notCalculated, running, timedOut, timedOutSetFound, timedOutSetFoundPartial } from "./states";
export { partialNoSolution } from "./partialNoSolution";
export { catalog as escapingCatalog, escaping, EVIL } from "./escaping";
export { catalog as forcedConflictsCatalog, forcedConflicts, forcedConflictsPartial, partialCatalog as forcedConflictsPartialCatalog } from "./forcedConflicts";
