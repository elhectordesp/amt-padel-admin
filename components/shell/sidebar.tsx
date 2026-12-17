"use client";

import { useId, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import { Dialog } from "@base-ui/react/dialog";
import { Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ClubSwitcher } from "@/components/shell/club-switcher";
import { useShellNav } from "@/components/shell/use-shell-nav";
import type { NavEntry, NavGroup } from "@/lib/nav-config";

/*
 * El menú del tema A (spec §3.2 y §3.6): desde 1280 px, lateral de 240 px que se
 * puede contraer al carril; de 1024 a 1279, carril de 80 px con etiquetas, con
 * «Menú» arriba para abrir el cajón; por debajo, el cajón de 280 px (lo abre
 * «Menú» de la barra superior o de la barra inferior del móvil).
 */

// ── «Contraer menú»: lo recuerda el navegador ─────────────────────────────────

const COLLAPSED_KEY = "amt.menu-contraido";
const collapsedListeners = new Set<() => void>();
// null: aún sin leer. Si el navegador no deja guardar (ventana privada, datos
// bloqueados), la elección vale solo para esta visita: se queda aquí
let collapsedMemory: boolean | null = null;

function readCollapsed(): boolean {
  if (collapsedMemory === null) {
    try {
      collapsedMemory = window.localStorage.getItem(COLLAPSED_KEY) === "1";
    } catch {
      collapsedMemory = false;
    }
  }
  return collapsedMemory;
}

function setCollapsed(value: boolean) {
  collapsedMemory = value;
  try {
    if (value) window.localStorage.setItem(COLLAPSED_KEY, "1");
    else window.localStorage.removeItem(COLLAPSED_KEY);
  } catch {
    // Sin almacenamiento: vale para esta visita (collapsedMemory)
  }
  for (const listener of collapsedListeners) listener();
}

function subscribeCollapsed(listener: () => void) {
  collapsedListeners.add(listener);
  return () => {
    collapsedListeners.delete(listener);
  };
}

/** Si el menú está contraído al carril (solo cuenta desde 1280 px). En el servidor, no. */
function useMenuCollapsed(): boolean {
  return useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
}

// ── Piezas comunes ────────────────────────────────────────────────────────────

/** «AMT» en Playfair y tinta, con la raya dorada de 24×2 px (decorativa). */
function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex flex-col items-start gap-1.5">
      <span className="font-(family-name:--font-playfair) text-[22px] leading-7 font-semibold tracking-[0.2em] text-foreground">
        AMT
      </span>
      {!compact && <span aria-hidden className="h-0.5 w-6 bg-(--nav-active-mark)" />}
    </span>
  );
}

type ItemMode = "expanded" | "rail" | "auto";

/*
 * `auto`: carril de 1024 a 1279 y desplegado desde 1280. La entrada activa lleva
 * fondo, 600, `aria-current` y una raya dorada de 3 px a la izquierda (decorativa).
 */
const ITEM_BASE =
  "relative flex items-center rounded-lg font-medium text-nav-foreground transition-colors duration-(--motion-fast) pointer-fine:hover:bg-muted";
const ITEM_MODE: Record<ItemMode, string> = {
  expanded: "h-(--nav-item-h) gap-3 px-3 text-sm",
  rail: "h-16 flex-col justify-center gap-1 px-1 text-center text-xs",
  auto: "h-16 flex-col justify-center gap-1 px-1 text-center text-xs xl:h-(--nav-item-h) xl:flex-row xl:justify-start xl:gap-3 xl:px-3 xl:text-left xl:text-sm",
};
const ICON_MODE: Record<ItemMode, string> = {
  expanded: "size-[18px]",
  rail: "size-5",
  auto: "size-5 xl:size-[18px]",
};
const ACTIVE =
  "bg-nav-active font-semibold text-nav-active-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-(--nav-active-mark) before:content-['']";

function NavItem({
  entry,
  active,
  mode,
  onNavigate,
}: {
  entry: NavEntry;
  active: boolean;
  mode: ItemMode;
  onNavigate?: () => void;
}) {
  const Icon = entry.icon;
  return (
    <li>
      <Link
        href={entry.href}
        aria-current={active ? "page" : undefined}
        onClick={onNavigate}
        className={cn(ITEM_BASE, ITEM_MODE[mode], active && ACTIVE)}
      >
        <Icon aria-hidden className={cn("shrink-0", ICON_MODE[mode])} />
        <span className="min-w-0 truncate">{entry.label}</span>
      </Link>
    </li>
  );
}

/** Rótulo del grupo (12/600) o, en el carril, una línea de 1 px. */
function GroupLabel({ id, label, mode }: { id: string; label: string; mode: ItemMode }) {
  const text = "mt-4 mb-1 px-3 text-xs font-semibold text-nav-muted";
  const line = "mx-3 my-3 h-px bg-nav-border";
  if (mode === "expanded") return <p id={id} className={text}>{label}</p>;
  if (mode === "rail") {
    return (
      <>
        <p id={id} className="sr-only">{label}</p>
        <div aria-hidden className={line} />
      </>
    );
  }
  return (
    <>
      <p id={id} className={cn(text, "sr-only xl:not-sr-only xl:block")}>{label}</p>
      <div aria-hidden className={cn(line, "xl:hidden")} />
    </>
  );
}

function NavGroups({
  groups,
  active,
  mode,
  onNavigate,
}: {
  groups: readonly NavGroup[];
  active: NavEntry | null;
  mode: ItemMode;
  onNavigate?: () => void;
}) {
  const baseId = useId();
  return (
    <nav aria-label="Menú principal" className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
      {groups.map((group, i) => {
        const labelId = `${baseId}-${i}`;
        return (
          <div key={group.label}>
            <GroupLabel id={labelId} label={group.label} mode={mode} />
            <ul aria-labelledby={labelId} className="space-y-0.5">
              {group.entries.map((entry) => (
                <NavItem
                  key={entry.href}
                  entry={entry}
                  active={entry === active}
                  mode={mode}
                  onNavigate={onNavigate}
                />
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

// ── Menú lateral (desde 1024 px) ──────────────────────────────────────────────

/**
 * Lateral de 240 px desde 1280 (contraíble al carril) y carril de 80 de 1024 a
 * 1279. En el carril, «Menú» abre el cajón con todo. Por debajo de 1024 no existe:
 * así no hay dos navegaciones «Menú principal» a la vez.
 */
export function Sidebar({ menuOpen, onOpenMenu }: { menuOpen: boolean; onOpenMenu: () => void }) {
  const { groups, active } = useShellNav();
  const collapsed = useMenuCollapsed();
  const mode: ItemMode = collapsed ? "rail" : "auto";
  // «Menú» del carril: siempre en el carril; desplegado, no hace falta
  const railOnly = collapsed ? "" : "xl:hidden";

  return (
    <aside
      data-slot="sidebar"
      data-collapsed={collapsed || undefined}
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-nav-border bg-nav lg:flex",
        collapsed ? "w-20" : "w-20 xl:w-60",
      )}
    >
      <div className={cn("flex flex-col gap-3 px-2 pt-4 pb-2", !collapsed && "xl:px-5 xl:pt-5")}>
        <div className={cn("flex justify-center", !collapsed && "xl:justify-start")}>
          <Logo compact={collapsed} />
        </div>
        {!collapsed && (
          <div className="hidden xl:block">
            <ClubSwitcher />
          </div>
        )}
        <button
          type="button"
          onClick={onOpenMenu}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          className={cn(ITEM_BASE, ITEM_MODE.rail, "w-full", railOnly)}
        >
          <MenuIcon aria-hidden className={ICON_MODE.rail} />
          <span>Menú</span>
        </button>
      </div>

      <NavGroups groups={groups} active={active} mode={mode} />

      <div className="hidden border-t border-nav-border p-2 xl:block">
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className={cn(ITEM_BASE, collapsed ? ITEM_MODE.rail : ITEM_MODE.expanded, "w-full")}
        >
          {collapsed ? (
            <PanelLeftOpen aria-hidden className={ICON_MODE.rail} />
          ) : (
            <PanelLeftClose aria-hidden className={ICON_MODE.expanded} />
          )}
          <span>{collapsed ? "Desplegar menú" : "Contraer menú"}</span>
        </button>
      </div>
    </aside>
  );
}

// ── Cajón ─────────────────────────────────────────────────────────────────────

/**
 * El cajón de 280 px con todos los grupos (`@base-ui/react/dialog`, lateral):
 * atrapa el foco, se cierra con Escape, pulsando fuera o al navegar, y devuelve
 * el foco al «Menú» que lo abrió.
 */
export function NavDrawer({
  open,
  onOpenChange,
  container,
  opener,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** El contenedor del tema A: el cajón hereda sus tokens. */
  container: React.RefObject<HTMLElement | null>;
  /** El botón que lo abrió: ahí vuelve el foco. */
  opener: React.RefObject<HTMLElement | null>;
}) {
  const { groups, active } = useShellNav();
  const closeRef = useRef<HTMLButtonElement>(null);

  return (
    <Dialog.Root open={open} onOpenChange={(next) => onOpenChange(next)}>
      <Dialog.Portal container={container}>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-backdrop transition-opacity duration-(--motion-slow) data-starting-style:opacity-0 data-ending-style:opacity-0" />
        <Dialog.Popup
          aria-modal="true"
          data-slot="nav-drawer"
          initialFocus={closeRef}
          finalFocus={() => (opener.current?.isConnected ? opener.current : true)}
          className={cn(
            "fixed inset-y-0 left-0 z-40 flex h-dvh w-[280px] max-w-[85vw] flex-col bg-nav text-foreground shadow-e3 outline-none",
            "pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]",
            "transition-[translate] duration-(--motion-slow) ease-(--ease-standard) data-starting-style:-translate-x-full data-ending-style:-translate-x-full data-ending-style:duration-180 data-ending-style:ease-(--ease-exit)",
          )}
        >
          <Dialog.Title className="sr-only">Menú</Dialog.Title>
          <div className="flex items-start justify-between gap-2 px-5 pt-4 pb-2">
            <Logo />
            {/* Sin tooltip (como el «Cerrar» de las ventanas): con el foco al abrir, Escape cerraría el tooltip y no el cajón */}
            <Button
              ref={closeRef}
              variant="ghost"
              size="icon-md"
              aria-label="Cerrar menú"
              onClick={() => onOpenChange(false)}
              className="-mr-2"
            >
              <X aria-hidden />
            </Button>
          </div>
          <div className="px-5 pb-2">
            <ClubSwitcher />
          </div>
          <NavGroups groups={groups} active={active} mode="expanded" onNavigate={() => onOpenChange(false)} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
