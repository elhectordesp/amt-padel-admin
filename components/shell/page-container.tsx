import { cn } from "@/lib/utils";

/**
 * Anchura del contenido de cada plantilla (spec §3.4): `full`, fluida hasta
 * 1600 px y centrada a partir de ahí (Tablero, Lista, Informe y la ficha ancha);
 * `narrow`, 720 (ficha estrecha y asistente); `settings`, 220 + 32 + 720
 * (Ajustes, con su navegación de sección a la izquierda).
 */
const WIDTH = {
  full: "max-w-[1600px]",
  narrow: "max-w-[720px]",
  settings: "max-w-[972px]",
} as const;

/**
 * El contenedor de una página A. Los márgenes de página son los de §2.4: 16 px
 * en el móvil, 20 de 640 a 1279 y, desde 1280, 24 arriba, 28 a los lados y 32
 * abajo; la anchura es la del contenido, sin contarlos. Sustituye a los
 * `max-w-3xl/4xl/5xl` de cada página.
 */
export function PageContainer({
  width = "full",
  className,
  children,
}: {
  width?: keyof typeof WIDTH;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div data-slot="page-container" data-width={width} className="w-full p-4 sm:p-5 xl:px-7 xl:pt-6 xl:pb-8">
      <div className={cn("mx-auto w-full", WIDTH[width], className)}>{children}</div>
    </div>
  );
}
