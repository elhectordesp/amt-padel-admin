import { AppShell } from "@/components/shell/app-shell";

/**
 * Layout de las pantallas del panel (tema A, spec §2.9, pieza 4). No lee cookies ni
 * cabeceras ni nada dinámico: las rutas siguen prerenderizadas (revisión C10).
 */
export default function ALayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
