import { AppShell } from "@/components/shell/app-shell";

/**
 * Layout de las pantallas del diseño nuevo (tema A, spec §2.9, pieza 4): las
 * migradas de los bloques cerrados, en su ruta de siempre, y en `ui-a/` la
 * versión A del bloque en ventana, a la que reescribe el middleware. No lee
 * cookies ni cabeceras ni nada dinámico: las rutas siguen prerenderizadas
 * (revisión C10); qué versión se sirve lo decide el middleware.
 */
export default function ALayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
