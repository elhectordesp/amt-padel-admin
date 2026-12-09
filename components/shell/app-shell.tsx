"use client";

import { useEffect, useRef, useState } from "react";
import { UiCopySync } from "@/components/ui-copy-sync";
import { AccessGate } from "@/components/shell/access-gate";
import { BottomNav } from "@/components/shell/bottom-nav";
import { ShellSearchModal } from "@/components/shell/search-modal";
import { NavDrawer, Sidebar } from "@/components/shell/sidebar";
import { SupportBanner } from "@/components/shell/support-banner";
import { Topbar } from "@/components/shell/topbar";
import { useAppPathname } from "@/lib/use-app-pathname";
import { enterUiScopeA } from "@/lib/ui-scope";

/**
 * El armazón del diseño nuevo (tema A, spec §2.9 y §3): lleva `data-ui="a"`, así
 * que todo lo que va dentro (también las ventanas, menús y el cajón, que se
 * montan en él) toma los tokens de A. Mientras está montado, el `<Toaster>` y la
 * barra de navegación de `Providers` también van en A (`enterUiScopeA`).
 *
 * Menú lateral desde 1024 px, cajón de 640 a 1023 y barra inferior en el móvil;
 * barra superior con la búsqueda, los avisos y el menú de usuario; «Saltar al
 * contenido» como primera parada del tabulador. Monta su propia ventana de
 * búsqueda y corrige la copia del ajuste del diseño (`UiCopySync`).
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const pathname = useAppPathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPath, setMenuPath] = useState(pathname);

  // Al navegar, el cajón se cierra (también con «Atrás» del navegador)
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setMenuOpen(false);
  }

  useEffect(() => enterUiScopeA(), []);

  const openMenu = () => {
    const focused = document.activeElement;
    openerRef.current = focused instanceof HTMLElement && focused !== document.body ? focused : null;
    setMenuOpen(true);
  };

  return (
    <div ref={rootRef} data-ui="a" data-slot="app-shell" className="flex min-h-dvh flex-col bg-background text-foreground">
      <UiCopySync />
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-60 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:shadow-e2"
      >
        Saltar al contenido
      </a>
      <SupportBanner />
      <div className="flex flex-1">
        <Sidebar menuOpen={menuOpen} onOpenMenu={openMenu} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar menuOpen={menuOpen} onOpenMenu={openMenu} />
          {/* En el móvil, sitio para la barra inferior: el final de la página no queda debajo */}
          <main id="contenido" tabIndex={-1} className="flex-1 max-sm:pb-[calc(3.5rem+env(safe-area-inset-bottom))]">
            <AccessGate>{children}</AccessGate>
          </main>
        </div>
      </div>
      <BottomNav menuOpen={menuOpen} onOpenMenu={openMenu} />
      <NavDrawer open={menuOpen} onOpenChange={setMenuOpen} container={rootRef} opener={openerRef} />
      <ShellSearchModal />
    </div>
  );
}
