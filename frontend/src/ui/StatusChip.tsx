import type { StatusView } from "../lib/status";
import Chip from "./Chip";

export default function StatusChip({ view }: { view: StatusView }) {
  return (
    <Chip tone={view.tone} icon={view.icon}>
      {view.label}
    </Chip>
  );
}
