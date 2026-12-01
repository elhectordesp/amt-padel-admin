"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";

interface Props {
  tabs:     { key: string; label: string }[];
  /** La clave de la pestaña elegida. */
  active:   string;
  onSelect: (key: string) => void;
}

/**
 * Las pestañas de la ficha de la rueda. En una pantalla estrecha no caben
 * todas: la fila se desplaza y, mientras quede alguna fuera por la derecha, un
 * degradado con una flecha lo dice (el difuminado de 20 px de antes no se
 * notaba y las dos últimas pestañas pasaban por inexistentes).
 */
export function RuedaTabs({ tabs, active, onSelect }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [moreOnTheRight, setMoreOnTheRight] = useState(false);

  const update = useCallback(() => {
    const el = scroller.current;
    if (el) setMoreOnTheRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }, []);

  // Al cambiar el ancho de la pantalla o el de las etiquetas («Inscritos (6 jugadores)»)
  const labels = tabs.map((t) => t.label).join("|");
  useEffect(() => {
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [update, labels]);

  return (
    <div className="relative">
      <div ref={scroller} onScroll={update} className="overflow-x-auto no-scrollbar border-b border-border">
        <div role="tablist" className="flex items-center gap-0 w-max min-w-full">
          {tabs.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={active === t.key}
              onClick={() => onSelect(t.key)}
              className={`whitespace-nowrap px-5 py-3 text-sm font-medium border-b-2 transition-colors -mb-px ${
                active === t.key
                  ? "border-[#D4AF37] text-[#D4AF37]"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {moreOnTheRight && (
        <div
          aria-hidden
          data-testid="rueda-tabs-more"
          className="pointer-events-none absolute top-0 bottom-px right-0 flex w-14 items-center justify-end bg-gradient-to-l from-background via-background/80 to-transparent pr-1 text-muted-foreground"
        >
          <ChevronRight size={16} />
        </div>
      )}
    </div>
  );
}
