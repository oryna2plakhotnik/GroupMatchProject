import { useState } from "react";
import Button from "../ui/Button";
import AddDisciplineForm from "./AddDisciplineForm";
import GuardedModal from "./GuardedModal";

interface Props {
  revision: number;
  /** Оновлення даних сесії; мутація лишається в очікуванні, доки дані не оновлено. */
  onChanged: () => void | Promise<unknown>;
}

/**
 * «Додати пропущену дисципліну ІНП» у модальному вікні. Лише для дисципліни, яка є в ІНП, але не розпізнана
 * (US-09.2): це не додавання довільної дисципліни. Незбережені дані захищає GuardedModal.
 */
export default function AddDisciplineModal({ revision, onChanged }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button id="add-discipline-open" variant="link" icon="plus" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Додати пропущену дисципліну ІНП
      </Button>
      <GuardedModal
        open={open}
        title="Додати пропущену дисципліну"
        subtitle="Якщо дисципліна з ІНП не була розпізнана автоматично"
        onClose={() => setOpen(false)}
      >
        <AddDisciplineForm revision={revision} onChanged={onChanged} onClose={() => setOpen(false)} />
      </GuardedModal>
    </>
  );
}
