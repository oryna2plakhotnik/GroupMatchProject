import type { ReactNode } from "react";

interface Props {
  /** Згорнутий перелік для вузьких екранів (сам ховається на `lg+`). */
  mobileList: ReactNode;
  detail: ReactNode;
  desktopList: ReactNode;
}

/**
 * Розкладка екрана перевірки (макет V2): деталі вибраної дисципліни зліва, перелік справа, як на екрані календаря.
 * Порядок у DOM збігається з візуальним (згорнутий перелік → деталі → перелік), тож Tab іде від деталей до переліку.
 * Права колонка без закріплення й внутрішньої прокрутки: видно весь перелік, прокручується сама сторінка.
 * Колонки задано явно, а не `order`, щоб візуальний і клавіатурний порядок не розходилися.
 */
export default function CheckLayout({ mobileList, detail, desktopList }: Props) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      {mobileList}
      <div className="min-w-0 space-y-3 lg:col-start-1 lg:row-start-1">{detail}</div>
      <div className="hidden lg:col-start-2 lg:row-start-1 lg:block">
        {desktopList}
      </div>
    </div>
  );
}
