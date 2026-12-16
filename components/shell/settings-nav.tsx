"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Menu } from "@/components/ui/menu";
import { PageContainer } from "@/components/shell/page-container";
import { PageHeader, type PageAction } from "@/components/shell/page-header";
import { useShellNav } from "@/components/shell/use-shell-nav";
import { activeLink, type NavLink } from "@/lib/nav-config";
import { useAppPathname } from "@/lib/use-app-pathname";
import type { MenuItem } from "@/components/ui/menu";
import type { StatusTone } from "@/lib/status";

const ITEM =
  "flex h-(--control-h) items-center rounded-lg px-3 text-sm font-medium text-nav-foreground transition-colors duration-(--motion-fast) pointer-fine:hover:bg-muted";
/** La sección abierta: fondo, 600 y `aria-current`: peso más fondo, no solo color. */
const ACTIVE = "bg-nav-active font-semibold text-nav-active-foreground";

/**
 * La navegación de sección de los ajustes (plantilla T4, spec §3.4 y §4.6, revisión
 * C11): enlaces a rutas que ya existen, **sin pestañas**. Desde 1024 px, una
 * columna de 220 px a la izquierda; por debajo no caben diez en una fila, así que
 * es un solo botón con la sección abierta que despliega la lista (un menú de
 * enlaces: flechas, Inicio y Fin, Escape y el foco vuelve al botón).
 *
 * Los enlaces ya vienen filtrados por lo que el rol puede leer (`navForRole`).
 * La sección activa es la del `href` más largo que cubre la ruta, como en `TabNav`.
 */
export function SettingsNav({ title, links }: { title: string; links: readonly NavLink[] }) {
  const pathname = useAppPathname();
  const active = activeLink(links, pathname);
  const label = `Secciones de ${title}`;

  return (
    <div data-slot="settings-nav">
      <nav aria-label={label} className="max-lg:hidden">
        <ul className="space-y-0.5">
          {links.map((link) => {
            const current = link === active;
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={current ? "page" : undefined}
                  className={cn(ITEM, current && ACTIVE)}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="mb-5 lg:hidden">
        <Menu
          align="start"
          items={links.map((link) => ({ label: link.label, href: link.href }))}
          trigger={
            <Button variant="secondary" size="md" iconEnd={ChevronDown} className="w-full justify-between sm:w-auto">
              <span className="sr-only">{label}: </span>
              {active?.label ?? title}
            </Button>
          }
        />
      </div>
    </div>
  );
}

/**
 * La página de ajustes (plantilla T4, spec §3.4): cabecera sin pestañas y, debajo,
 * la navegación de sección a la izquierda (220 px) y el contenido (720). Las
 * secciones son las `sideNav` de la entrada activa del menú (Mi club); una
 * pantalla sin ellas (Mi perfil, o el Historial de AMT) va en una sola columna.
 * `wide` suelta el contenido a todo el ancho, para las que llevan una tabla
 * (Historial).
 */
export function SettingsPage({
  title,
  subtitle,
  status,
  primaryAction,
  actions,
  menu,
  wide = false,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  status?: readonly { tone: StatusTone; label: string }[];
  primaryAction?: PageAction;
  actions?: readonly PageAction[];
  menu?: readonly MenuItem[];
  wide?: boolean;
  children: React.ReactNode;
}) {
  const { active } = useShellNav();
  const links = active?.sideNav;
  const withNav = !!active && !!links && links.length > 1;

  return (
    <PageContainer width={wide ? "full" : withNav ? "settings" : "narrow"}>
      <PageHeader
        title={title}
        subtitle={subtitle}
        status={status}
        primaryAction={primaryAction}
        actions={actions}
        menu={menu}
      />
      {withNav ? (
        <div className="lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start lg:gap-8">
          <SettingsNav title={active.label} links={links} />
          <div className="min-w-0">{children}</div>
        </div>
      ) : (
        children
      )}
    </PageContainer>
  );
}
