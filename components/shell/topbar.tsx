"use client";

import { useState, useSyncExternalStore } from "react";
import { LogOut, Menu as MenuIcon, Search, Undo2, UserRound } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Kbd } from "@/components/ui/kbd";
import { Menu, type MenuItem } from "@/components/ui/menu";
import { LogoutModal } from "@/components/admin/logout-modal";
import { useSearch } from "@/components/admin/search-context";
import { NoticesBell } from "@/components/shell/notices-bell";
import { useActiveClubName } from "@/components/shell/club-switcher";
import { updatePanelDesign } from "@/lib/account";
import { ROLE_LABEL } from "@/lib/club-permissions";
import { toast } from "@/lib/toast";
import { clearUiCopy } from "@/lib/ui-copy";
import { uiAWindowOpenFor } from "@/lib/ui-routes";
import { roleLabel, useMe } from "@/lib/use-me";
import { isClub, useRole } from "@/lib/use-role";

const noSubscription = () => () => {};

function isMac(): boolean {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return (nav.userAgentData?.platform ?? nav.platform ?? "").includes("Mac");
}

/**
 * El atajo de la búsqueda tal como se escribe en este aparato: «⌘ K» en un Mac,
 * «Ctrl K» en el resto. El servidor no sabe el aparato: pinta «Ctrl K» y el
 * navegador lo corrige al hidratar, sin error de hidratación.
 */
function useSearchShortcut(): string {
  return useSyncExternalStore(noSubscription, () => (isMac() ? "⌘ K" : "Ctrl K"), () => "Ctrl K");
}

/** Quién es y con qué rol, para el menú de usuario: los roles del club activo o el de AMT. */
function useAccountLabels() {
  const { role, clubId } = useRole();
  const { data: me } = useMe();
  const activeId = me?.activeClubId ?? clubId;
  const clubRoles = isClub(role) ? me?.clubs?.find((c) => c.clubId === activeId)?.roles : undefined;
  return {
    name: me?.name ?? "",
    role: clubRoles?.length ? clubRoles.map((r) => ROLE_LABEL[r]).join(" · ") : roleLabel(me?.role),
  };
}

/**
 * Menú de usuario (spec §3.3): «Mi perfil», «Volver al diseño anterior» (solo
 * con un bloque en ventana y la cuenta con el diseño nuevo encendido, §2.9) y
 * «Cerrar sesión», que pregunta antes con la ventana de siempre.
 */
function UserMenu() {
  const { role } = useRole();
  const { data: me } = useMe();
  const { name, role: roleText } = useAccountLabels();
  const [showLogout, setShowLogout] = useState(false);

  const offerCurrentDesign = me?.panelDesign === "NEW" && uiAWindowOpenFor(role);

  // Se recarga la página entera para no mezclar versiones en la caché del router
  const backToCurrentDesign = async () => {
    try {
      await updatePanelDesign("CURRENT");
      clearUiCopy();
      window.location.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo volver al diseño anterior");
    }
  };

  const items: MenuItem[] = [
    { label: "Mi perfil", icon: UserRound, href: "/perfil" },
    ...(offerCurrentDesign ? [{ label: "Volver al diseño anterior", icon: Undo2, onSelect: backToCurrentDesign }] : []),
    { label: "Cerrar sesión", icon: LogOut, onSelect: () => setShowLogout(true) },
  ];

  return (
    <>
      <Menu
        items={items}
        trigger={
          // Con el dedo, 44 × 44 (el avatar de 32 más 6 por lado). Sin la cuenta aún
          // (/auth/me no ha llegado), no hay nombre que leer: lleva uno de reserva
          <button
            type="button"
            data-slot="user-menu"
            aria-label={name ? undefined : "Menú de usuario"}
            className="flex min-w-0 items-center gap-2 rounded-lg p-1 text-left pointer-coarse:p-1.5 pointer-fine:hover:bg-muted"
          >
            <Avatar name={name} className="bg-primary-soft text-primary-strong" />
            {/* El nombre y el rol se leen siempre; se ven desde 1280 px */}
            <span className="sr-only min-w-0 xl:not-sr-only xl:block xl:max-w-48">
              <span className="block truncate text-sm font-semibold text-foreground">{name}</span>
              {roleText && <span className="block truncate text-xs text-muted-foreground">{roleText}</span>}
            </span>
          </button>
        }
      />
      <LogoutModal open={showLogout} onClose={() => setShowLogout(false)} />
    </>
  );
}

/**
 * Lo que dice el buscador de la barra: el equipo de un club busca clientes y
 * torneos; AMT (rol `admin`), torneos y jugadores (no tiene clientes: es la
 * misma búsqueda que abre `ShellSearchModal`). Mientras no se sabe el rol
 * (servidor y primer pintado), el del club, que es lo que se ha pintado siempre.
 */
const SEARCH_PLACEHOLDER = { club: "Buscar cliente o torneo", admin: "Buscar torneo o jugador" } as const;

/**
 * Barra superior del tema A (spec §3.3): 60 px (56 en el móvil), fija arriba.
 * Por debajo de 640 px, la marca corta y el club (el menú está en la barra
 * inferior); de 640 a 1023, «Menú» y el club; desde 1024 el menú es lateral.
 * El buscador es un botón con aspecto de campo que abre la ventana de búsqueda;
 * en el móvil, solo la lupa.
 */
export function Topbar({ menuOpen, onOpenMenu }: { menuOpen: boolean; onOpenMenu: () => void }) {
  const { toggle } = useSearch();
  const { role, clubId } = useRole();
  const { data: me } = useMe();
  const clubName = useActiveClubName();
  const shortcut = useSearchShortcut();
  const activeClubId = me?.activeClubId ?? clubId;

  return (
    <header
      data-slot="topbar"
      className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-surface px-4 sm:h-15 sm:gap-3 sm:px-5 xl:px-7"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:hidden">
        <span className="font-(family-name:--font-playfair) text-lg font-semibold tracking-[0.2em] text-foreground">
          AMT
        </span>
        {clubName && <span className="min-w-0 truncate text-sm font-semibold">{clubName}</span>}
      </div>
      <div className="hidden min-w-0 items-center gap-2 sm:flex lg:hidden">
        <IconButton
          label="Menú"
          icon={MenuIcon}
          onClick={onOpenMenu}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          className="-ml-2"
        />
        {clubName && <span className="max-w-48 truncate text-sm font-semibold">{clubName}</span>}
      </div>

      <button
        type="button"
        onClick={toggle}
        aria-label={`Buscar (${shortcut})`}
        data-slot="search-trigger"
        className="hidden h-(--control-h) max-w-[480px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-control bg-surface px-3 text-sm text-subtle-foreground pointer-fine:hover:border-muted-foreground sm:flex lg:min-w-[280px]"
      >
        <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-left">{SEARCH_PLACEHOLDER[role === "admin" ? "admin" : "club"]}</span>
        <Kbd className="pointer-coarse:hidden">{shortcut}</Kbd>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <IconButton label="Buscar" icon={Search} onClick={toggle} className="sm:hidden" />
        {isClub(role) && activeClubId && <NoticesBell clubId={activeClubId} />}
        <UserMenu />
      </div>
    </header>
  );
}
