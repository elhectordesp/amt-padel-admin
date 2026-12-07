"use client";

/**
 * Marco de las páginas de reservas del club: la cabecera del panel arriba y
 * a todo el ancho, como en el resto de páginas, y debajo el enlace de volver
 * y el contenido. Antes el enlace iba encima de la cabecera, dentro del
 * relleno: en el móvil lo tapaba el botón del menú (fijo arriba a la
 * izquierda, del que la cabecera ya se aparta), y la cabecera se encogía si
 * compartía fila con otros botones.
 *
 * El enlace lleva a la portada de Ajustes de reservas (/mi-club/reservas: sus
 * tarjetas de Horarios, Pistas, Precios...). Las subpáginas de ajustes dicen
 * «Volver a Ajustes de reservas»; las que se abren desde el menú (Calendario,
 * Reservas, Reservas fijas) no vuelven de ninguna parte, así que con
 * `settingsLink` lo ofrecen como lo que es: un acceso a los ajustes.
 */

import Link from "next/link";
import { ArrowLeft, Settings } from "lucide-react";
import { Header } from "@/components/admin/header";
import { useClubAccess } from "@/lib/use-club-access";
import { cn } from "@/lib/utils";

interface Props {
  title: string;
  /** A dónde vuelve el enlace de arriba (por defecto, la portada de Ajustes de reservas). */
  back?: { href: string; label: string };
  /** Página que se abre desde el menú: el enlace es el acceso a Ajustes de reservas, no un «Volver». */
  settingsLink?: boolean;
  /** Clases del contenido (p. ej. un ancho máximo). */
  className?: string;
  children: React.ReactNode;
}

const SETTINGS_HOME = "/mi-club/reservas";

export function ReservasPage({ title, back, settingsLink, className, children }: Props) {
  const { can } = useClubAccess();
  const link = back ?? {
    href: SETTINGS_HOME,
    label: settingsLink ? "Ajustes de reservas" : "Volver a Ajustes de reservas",
  };
  const toSettings = settingsLink && !back;
  const Icon = toSettings ? Settings : ArrowLeft;
  // Los ajustes son del área «settings»: a quien no la lee (el entrenador) no se le ofrecen
  const showLink = !toSettings || can("settings");
  return (
    <>
      <Header title={title} />
      <div className={cn("p-4 sm:p-6", className)}>
        {/* En su propia línea: si el contenido empieza con algo en línea
            (Día/Semana del calendario), no se le pega al lado */}
        {showLink && (
          <div>
            <Link
              href={link.href}
              className="mb-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <Icon className="h-3 w-3" /> {link.label}
            </Link>
          </div>
        )}
        {children}
      </div>
    </>
  );
}
