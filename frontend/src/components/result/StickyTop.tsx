import { useEffect, useRef, useState, type ReactNode } from "react";
import { STICKY_OFFSET, stickyTop } from "../../lib/stickyTop";

interface Props {
  children: ReactNode;
  /** Відступ від верху екрана; більший за базовий, коли над блоком закріплена інша шапка. */
  topOffset?: number;
}

/**
 * Закріплює вміст на широкому екрані (`lg:`): він лишається на місці, поки праворуч прокручуються дисципліни. `top`
 * підлаштовується під висоту, тож вищий за екран блок не обрізається знизу (див. `stickyTop`). Лише подання.
 */
export default function StickyTop({ children, topOffset = STICKY_OFFSET }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(topOffset);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setTop(stickyTop(window.innerHeight, el.offsetHeight, topOffset));
    update();
    window.addEventListener("resize", update);
    if (typeof ResizeObserver === "undefined") return () => window.removeEventListener("resize", update);
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, [topOffset]);
  return (
    <div ref={ref} style={{ top }} className="min-w-0 lg:sticky">
      {children}
    </div>
  );
}
