import Stepper from "../../ui/Stepper";
import RefreshErrorBanner from "./RefreshErrorBanner";

interface Props {
  /** Помилка фонового оновлення; `undefined`/`null`, якщо збою немає. */
  refreshError: unknown;
  onRetry: () => void;
}

/**
 * Верх сторінки /check: оголошення про збій над індикатором етапів (рішення команди: оголошення сторінки стоять
 * над кроками), далі сам індикатор. Банер закріплений при прокрутці.
 */
export default function CheckHeader({ refreshError, onRetry }: Props) {
  return (
    <>
      {refreshError ? (
        <div className="sticky top-2 z-20">
          <RefreshErrorBanner error={refreshError} onRetry={onRetry} />
        </div>
      ) : null}
      <Stepper current={2} />
    </>
  );
}
