"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Ellipsis } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, IconButton, buttonVariants } from "@/components/ui/button";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { StatusChip } from "@/components/ui/status-chip";
import { TabNav } from "@/components/shell/tab-nav";
import { useShellNav } from "@/components/shell/use-shell-nav";
import type { NavLink } from "@/lib/nav-config";
import type { StatusTone } from "@/lib/status";

/** Lo que va detrás del título de la página en la pestaña del navegador. */
export const APP_TITLE = "AMT Pádel";

/** Una acción de la cabecera: navega (`href`) o hace algo (`onSelect`). */
export type PageAction = Omit<MenuItem, "danger">;

const MAX_STATUS = 3;
const MAX_SECONDARY = 2;
const MAX_TRAIL = 3;

function ActionButton({
  action,
  variant,
  className,
}: {
  action: PageAction;
  variant: "primary" | "secondary";
  className?: string;
}) {
  const { label, icon: Icon, href, onSelect, disabled } = action;
  if (href && !disabled) {
    return (
      <Link href={href} data-slot="button" className={cn(buttonVariants({ variant, size: "md" }), className)}>
        {Icon && <Icon data-icon="inline-start" aria-hidden />}
        {label}
      </Link>
    );
  }
  return (
    <Button variant={variant} size="md" iconStart={Icon} onClick={onSelect} disabled={disabled} className={className}>
      {label}
    </Button>
  );
}

function MoreActions({ items, className }: { items: readonly MenuItem[]; className: string }) {
  return (
    <Menu
      items={items}
      trigger={<IconButton label="Más acciones" icon={Ellipsis} variant="secondary" className={className} />}
    />
  );
}

/**
 * Migas: en el PC, el rastro completo (como mucho 3 tramos; los del medio, «…»);
 * con el dedo o por debajo de 1024 px, solo «‹ anterior», con 44 px para pulsar.
 * Las páginas de primer nivel no llevan.
 */
function Breadcrumbs({ crumbs, title }: { crumbs: readonly NavLink[]; title: string }) {
  const parent = crumbs[crumbs.length - 1];
  const segments: (NavLink | { label: string; href?: undefined })[] = [...crumbs, { label: title }];
  const trail =
    segments.length > MAX_TRAIL ? [segments[0], { label: "…" }, segments[segments.length - 1]] : segments;

  return (
    <>
      <nav aria-label="Migas" data-slot="breadcrumbs" className="mb-2 hidden text-sm lg:pointer-fine:block">
        <ol className="flex flex-wrap items-center gap-1 text-muted-foreground">
          {trail.map((segment, i) => {
            const last = i === trail.length - 1;
            return (
              <li key={`${segment.label}-${i}`} className="flex items-center gap-1">
                {segment.href ? (
                  <Link href={segment.href} className="underline underline-offset-2 hover:text-foreground">
                    {segment.label}
                  </Link>
                ) : (
                  <span aria-current={last ? "page" : undefined} className={cn(last && "text-foreground")}>
                    {segment.label}
                  </span>
                )}
                {!last && <ChevronRight aria-hidden className="size-4" />}
              </li>
            );
          })}
        </ol>
      </nav>
      <Link
        href={parent.href}
        data-slot="back-link"
        className="mb-2 -ml-1 inline-flex min-h-11 items-center gap-1 px-1 text-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline lg:pointer-fine:hidden"
      >
        <ChevronLeft aria-hidden className="size-5" />
        <span className="sr-only">Volver a</span> {parent.label}
      </Link>
    </>
  );
}

/**
 * Cabecera de página (spec §3.5): migas, título con sus chips y subtítulo,
 * acciones y pestañas de sección. Como mucho una acción principal y dos
 * secundarias; el resto, en «⋯ Más acciones». Por debajo de 1024 px las
 * secundarias pasan a «⋯» y por debajo de 640, la principal ocupa todo el ancho
 * bajo el título. Todo con CSS: el servidor y el navegador pintan lo mismo.
 *
 * Pone el título de la pestaña del navegador («Hoy · AMT Pádel») con un efecto,
 * para no chocar con el `metadata` de la raíz, y lo devuelve al salir.
 */
export function PageHeader({
  title,
  subtitle,
  breadcrumbs,
  status,
  primaryAction,
  actions = [],
  menu = [],
  sections,
}: {
  title: string;
  subtitle?: React.ReactNode;
  /** Los tramos anteriores a esta página («Torneos»); sin ellos, primer nivel. */
  breadcrumbs?: readonly NavLink[];
  status?: readonly { tone: StatusTone; label: string }[];
  primaryAction?: PageAction;
  /** Hasta dos secundarias. */
  actions?: readonly PageAction[];
  /** «⋯ Más acciones». */
  menu?: readonly MenuItem[];
  /** «auto»: las de la entrada del menú (`nav-config`). Mi club (T4) no lleva. */
  sections?: "auto" | readonly NavLink[];
}) {
  const { active } = useShellNav();

  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · ${APP_TITLE}`;
    return () => {
      document.title = previous;
    };
  }, [title]);

  const secondary = actions.slice(0, MAX_SECONDARY);
  const overflow = [...actions.slice(MAX_SECONDARY), ...menu];
  // Por debajo de 1024 px, en «⋯» van también las secundarias
  const narrowMenu = [...secondary, ...overflow];
  const hasActions = !!primaryAction || narrowMenu.length > 0;

  const tabs = sections === "auto" ? active?.sections : sections;
  const tabsLabel = sections === "auto" && active ? `Secciones de ${active.label}` : `Secciones de ${title}`;

  return (
    <header data-slot="page-header" className="mb-5 space-y-3">
      {breadcrumbs && breadcrumbs.length > 0 && <Breadcrumbs crumbs={breadcrumbs} title={title} />}
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-bold tracking-[-0.015em] text-foreground">{title}</h1>
            {status?.slice(0, MAX_STATUS).map((s) => (
              <StatusChip key={s.label} tone={s.tone}>
                {s.label}
              </StatusChip>
            ))}
          </div>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {hasActions && (
          // En el móvil la caja desaparece (contents): «⋯» se queda junto al
          // título y la principal baja a su propia línea, a todo el ancho
          <div data-slot="page-actions" className="flex shrink-0 flex-wrap items-center gap-2 max-sm:contents">
            {secondary.map((action) => (
              <ActionButton key={action.label} action={action} variant="secondary" className="max-lg:hidden" />
            ))}
            {overflow.length > 0 && <MoreActions items={overflow} className="max-lg:hidden" />}
            {narrowMenu.length > 0 && <MoreActions items={narrowMenu} className="lg:hidden" />}
            {primaryAction && (
              <ActionButton action={primaryAction} variant="primary" className="max-sm:order-last max-sm:w-full" />
            )}
          </div>
        )}
      </div>
      {tabs && tabs.length > 1 && <TabNav label={tabsLabel} items={tabs} />}
    </header>
  );
}
