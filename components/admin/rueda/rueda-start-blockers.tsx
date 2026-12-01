"use client";

import { AlertTriangle } from "lucide-react";
import { ruedaPairNamer } from "@/lib/utils/rueda-rounds";
import type { RuedaView } from "@/types";

interface Props {
  view: RuedaView;
  /** Lleva a las inscripciones afectadas (la pestaña de inscritos, con ellas marcadas). */
  onShowRegistrations?: (registrationIds: string[]) => void;
}

/**
 * Lo que impide empezar la rueda, con el mensaje del back de cada bloqueo y,
 * si es de inscripciones (sueltos, pendientes), quiénes son y un enlace a
 * ellas. Si nada lo impide, no pinta nada.
 */
export function RuedaStartBlockers({ view, onShowRegistrations }: Props) {
  const { blockers } = view.start;
  if (blockers.length === 0) return null;
  const nameOf = ruedaPairNamer(view);
  return (
    <ul className="flex flex-col gap-2" aria-label="Lo que impide empezar">
      {blockers.map((b) => {
        const ids = b.registrationIds ?? [];
        return (
          <li key={b.code} className="flex items-start gap-2 rounded-md border border-yellow-500/30 bg-yellow-500/5 px-3 py-2.5">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-yellow-400" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm text-foreground">{b.message}</p>
              {ids.length > 0 && <p className="text-xs text-muted-foreground">{ids.map(nameOf).join(", ")}</p>}
              {ids.length > 0 && onShowRegistrations && (
                <button
                  type="button"
                  onClick={() => onShowRegistrations(ids)}
                  className="text-xs font-semibold text-[#D4AF37] hover:underline"
                >
                  Ver en Inscritos
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
