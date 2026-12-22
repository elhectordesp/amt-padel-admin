"use client";

import { useState } from "react";
import { ChevronRight, Clock, TriangleAlert } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Card } from "@/components/ui/card";

const FAQS = [
  { q: "¿Cómo cambio el estado de un torneo?",        a: "El estado avanza solo con la preparación del torneo (en su ficha, pestaña Resumen): abrir las inscripciones lo pasa a Abierto; cerrarlas, a Sorteo; y «Publicar y avisar», a Programado. El flujo es Borrador → Abierto → Sorteo → Programado → En curso → Finalizado. Para corregirlo a mano: Editar → Avanzado." },
  { q: "¿Cómo genero el cuadro de eliminación?",      a: "Con el torneo en Sorteo, ve a la pestaña Cuadro de su ficha, elige la categoría y usa «Generar cuadro». Si el torneo tiene activados los cabezas de serie, se reparten según el ranking SPA; si no, el sorteo es aleatorio." },
  { q: "¿Qué ocurre si cancelo una inscripción?",     a: "La plaza queda libre y el jugador en lista de espera más antiguo pasa automáticamente a pendiente. El jugador cancelado recibe una notificación push." },
  { q: "¿Cómo registro el resultado de un partido?",  a: "En la vista de partidos del torneo, haz clic en el partido → introduce los sets → guarda. El resultado se emite en tiempo real a todos los espectadores conectados." },
  { q: "¿Puedo modificar el cuadro después de generarlo?", a: "Sí. En la pestaña Cuadro puedes mover parejas entre grupos, cambiar las parejas de un partido («Cambiar parejas»), crear o borrar partidos a mano y definir los cruces de la eliminatoria. También puedes rehacerlo entero con «Regenerar cuadro», o solo la fase final con «Regenerar eliminatorias». Si el cuadro está publicado, los grupos quedan bloqueados: ocúltalo antes de cambiarlos o fuerza el cambio." },
];

const CONTACTS = [
  { label: "Soporte técnico",      value: "tech@amtpadel.com",    icon: TriangleAlert },
  { label: "Incidencias urgentes", value: "urgente@amtpadel.com", icon: Clock },
] as const;

function Faqs() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section aria-labelledby="soporte-faqs" className="space-y-3">
      <h2 id="soporte-faqs" className="text-base font-semibold">Preguntas frecuentes del panel</h2>
      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {FAQS.map((faq, i) => (
          <div key={faq.q}>
            <button
              type="button"
              aria-expanded={open === i}
              onClick={() => setOpen(open === i ? null : i)}
              className="flex min-h-(--row-h) w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm font-medium pointer-fine:hover:bg-surface-muted"
            >
              {faq.q}
              <ChevronRight aria-hidden className={`size-4 shrink-0 text-muted-foreground transition-transform ${open === i ? "rotate-90" : ""}`} />
            </button>
            {open === i && <p className="px-4 pb-3 text-sm leading-relaxed text-muted-foreground">{faq.a}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}

/** La ayuda del panel para el equipo de AMT: las preguntas frecuentes y a quién escribir. */
export function SoporteAyuda() {
  return (
    <div className="space-y-6">
      <Banner tone="success">Todos los sistemas operativos</Banner>
      <Faqs />
      <section aria-labelledby="soporte-contacto" className="space-y-3">
        <h2 id="soporte-contacto" className="text-base font-semibold">Contacto técnico</h2>
        <Card padding="md">
          <ul className="divide-y divide-border">
            {CONTACTS.map(({ label, value, icon: Icon }) => (
              <li key={label} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <a href={`mailto:${value}`} className="text-sm font-medium underline underline-offset-2">{value}</a>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </section>
    </div>
  );
}
