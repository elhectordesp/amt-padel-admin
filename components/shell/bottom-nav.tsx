"use client";

import Link from "next/link";
import { Menu as MenuIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { bottomNavEntries } from "@/lib/nav-config";
import { useShellNav } from "@/components/shell/use-shell-nav";

const ITEM =
  "relative flex h-full min-w-11 flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium text-nav-muted transition-colors duration-(--motion-fast)";
/** Activa: tinta, 600 y una raya de 3 px arriba, para no depender solo del color. */
const ACTIVE =
  "font-semibold text-foreground before:absolute before:inset-x-3 before:top-0 before:h-[3px] before:rounded-b-full before:bg-primary before:content-['']";

/**
 * La barra inferior del móvil (<640 px, spec §3.2): las cuatro primeras entradas
 * visibles del menú del rol y «Menú», que abre el cajón con todo. 56 px más la
 * zona segura; fija abajo, por debajo de las ventanas y del cajón.
 */
export function BottomNav({ menuOpen, onOpenMenu }: { menuOpen: boolean; onOpenMenu: () => void }) {
  const { groups, active } = useShellNav();
  const entries = bottomNavEntries(groups);

  return (
    <nav
      aria-label="Menú principal"
      data-slot="bottom-nav"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] sm:hidden"
    >
      <ul className="grid h-14 auto-cols-fr grid-flow-col">
        {entries.map((entry) => {
          const Icon = entry.icon;
          const current = entry === active;
          return (
            <li key={entry.href}>
              <Link href={entry.href} aria-current={current ? "page" : undefined} className={cn(ITEM, current && ACTIVE)}>
                <Icon aria-hidden className="size-[22px] shrink-0" />
                <span className="max-w-full truncate">{entry.label}</span>
              </Link>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={onOpenMenu}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            className={cn(ITEM, "w-full")}
          >
            <MenuIcon aria-hidden className="size-[22px] shrink-0" />
            <span>Menú</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}
