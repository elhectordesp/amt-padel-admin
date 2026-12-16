"use client";

import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ruedaPairNamer } from "@/lib/utils/rueda-rounds";
import type { RuedaView } from "@/types";

interface Props {
  view: RuedaView;
  /** Lleva a las inscripciones afectadas (la pestaña de inscritos, con solo ellas). */
  onShowRegistrations?: (registrationIds: string[]) => void;
}

/**
 * Lo que impide empezar la rueda, en A (R3 E5), con el mensaje del back de
 * cada bloqueo y, si es de inscripciones (sueltos, pendientes), quiénes son y
 * un enlace a ellas. Si nada lo impide, no pinta nada.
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
          <li key={b.code}>
            <Banner
              tone="warning"
              action={
                ids.length > 0 && onShowRegistrations ? (
                  <Button variant="secondary" size="sm" onClick={() => onShowRegistrations(ids)}>
                    Ver en Inscritos
                  </Button>
                ) : undefined
              }
            >
              <p>{b.message}</p>
              {ids.length > 0 && <p className="mt-0.5 text-muted-foreground">{ids.map(nameOf).join(", ")}</p>}
            </Banner>
          </li>
        );
      })}
    </ul>
  );
}
