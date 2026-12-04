import type { ReactNode } from "react";

interface Props {
  title: string;
  /** Бейдж стану (статус ІНП, кількість розкладів); може бути відсутній. */
  badge?: ReactNode;
  description: ReactNode;
  descriptionId?: string;
}

/**
 * Заголовок картки завантаження. Єдина структура для ІНП і розкладів: висота рядка заголовка `min-h-6` не залежить від
 * наявності бейджа (його висота — теж 24 px), тож опис і перший елемент під ним лежать на одному рівні в усіх станах.
 */
export default function UploadCardHeader({ title, badge, description, descriptionId }: Props) {
  return (
    <div className="space-y-2">
      <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
        <h2 className="text-h3">{title}</h2>
        {badge}
      </div>
      <p id={descriptionId} className="text-small text-muted">
        {description}
      </p>
    </div>
  );
}
