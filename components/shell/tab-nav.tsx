"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { activeLink, type NavLink } from "@/lib/nav-config";
import { useAppPathname } from "@/lib/use-app-pathname";

/**
 * Pestañas de sección (spec §4.6): enlaces a rutas que ya existen, no pestañas
 * de contenido, así que van en una `<nav>` y la activa lleva
 * `aria-current="page"`. Si no caben, se desplazan dentro de su caja, sin mover
 * la página.
 */
export function TabNav({ label, items }: { label: string; items: readonly NavLink[] }) {
  const pathname = useAppPathname();
  const active = activeLink(items, pathname);

  return (
    <nav aria-label={label} data-slot="tab-nav" className="-mx-1 overflow-x-auto">
      <ul className="flex min-w-max gap-1 border-b border-border px-1">
        {items.map((item) => {
          const current = item === active;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "relative -mb-px flex h-(--tab-h) items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors duration-(--motion-fast)",
                  current
                    ? "border-primary font-semibold text-foreground"
                    : "border-transparent text-muted-foreground pointer-fine:hover:text-foreground",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
