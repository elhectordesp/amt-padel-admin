"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Las secciones de Configuración, en el orden en que se ven. `?tab=` es el
 * selector (las que enlazan las demás pantallas y los favoritos de siempre).
 */
export const CONFIG_SECTIONS = [
  { id: "general", label: "General" },
  { id: "temporada", label: "Temporada" },
  { id: "circuito", label: "Circuito" },
  { id: "comunicaciones", label: "Comunicaciones" },
  { id: "notificaciones", label: "Notificaciones" },
  { id: "spa", label: "SPA" },
  { id: "faqs", label: "Preguntas frecuentes" },
  { id: "administradores", label: "Administradores" },
] as const;

export type ConfigSectionId = (typeof CONFIG_SECTIONS)[number]["id"];

const HOME = "/configuracion";

/** La sección que pide `?tab=`; una que no existe cae en la primera. */
export function configSectionOf(asked: string | null | undefined): ConfigSectionId {
  return CONFIG_SECTIONS.find((s) => s.id === asked)?.id ?? CONFIG_SECTIONS[0].id;
}

/**
 * Navegación de sección de Configuración (T4, spec §3.4): a la izquierda, en una
 * columna de 220 px, desde 1024 px; por debajo, una fila que se desplaza dentro de
 * su caja, sin mover la página. Son enlaces, no pestañas: la activa lleva
 * `aria-current="page"`, y con cambios sin guardar el aviso de salir los intercepta.
 */
export function ConfigNav({ active }: { active: ConfigSectionId }) {
  return (
    <nav
      aria-label="Secciones de Configuración"
      data-slot="config-nav"
      className="-mx-1 mb-4 overflow-x-auto lg:sticky lg:top-6 lg:mx-0 lg:mb-0 lg:self-start lg:overflow-visible"
    >
      <ul className="flex min-w-max gap-1 border-b border-border px-1 lg:min-w-0 lg:flex-col lg:border-b-0 lg:px-0">
        {CONFIG_SECTIONS.map((section) => {
          const current = section.id === active;
          return (
            <li key={section.id}>
              <Link
                href={`${HOME}?tab=${section.id}`}
                replace
                aria-current={current ? "page" : undefined}
                className={cn(
                  "relative -mb-px flex h-(--tab-h) items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors duration-(--motion-fast)",
                  "lg:mb-0 lg:h-(--control-h) lg:rounded-lg lg:border-b-0",
                  current
                    ? "border-primary font-semibold text-foreground lg:bg-muted"
                    : "border-transparent text-muted-foreground pointer-fine:hover:text-foreground lg:pointer-fine:hover:bg-surface-muted",
                )}
              >
                {section.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
