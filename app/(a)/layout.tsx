import { AppShell } from "@/components/shell/app-shell";

/**
 * Layout de las pantallas del diseño nuevo (tema A, spec §2.9, pieza 4): las
 * migradas de los bloques cerrados, en su ruta de siempre, y en `ui-a/` las que
 * comparten URL con una pantalla de AMT (hoy, `/dashboard`), a las que reescribe
 * el middleware según el rol. No lee cookies ni cabeceras ni nada dinámico: las
 * rutas siguen prerenderizadas (revisión C10); qué versión se sirve lo decide
 * el middleware.
 */
export default function ALayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
