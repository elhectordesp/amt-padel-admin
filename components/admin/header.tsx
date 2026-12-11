"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { Bell, Calendar, Search, LogOut, ChevronDown, UserRound, Sparkles } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "@/lib/toast";
import { adminService } from "@/lib/services/admin";
import { updatePanelDesign } from "@/lib/account";
import { setUiCopy } from "@/lib/ui-copy";
import { uiAWindowOpenFor } from "@/lib/ui-routes";
import { useSearch } from "@/components/admin/search-context";
import { LogoutModal } from "@/components/admin/logout-modal";
import { ClubNoticesBell } from "@/components/admin/club-notices-bell";
import { roleLabel, useMe } from "@/lib/use-me";
import { useRole, isClub } from "@/lib/use-role";
import { useClubAccess } from "@/lib/use-club-access";

interface HeaderProps { title: string }

export function Header({ title }: HeaderProps) {
  const { toggle }         = useSearch();
  const [showLogout, setShowLogout] = useState(false);
  const [menuOpen,   setMenuOpen]   = useState(false);
  const [bellOpen,   setBellOpen]   = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen && !bellOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
      if (bellOpen && bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [menuOpen, bellOpen]);

  useEffect(() => {
    if (!menuOpen && !bellOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setMenuOpen(false); setBellOpen(false); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [menuOpen, bellOpen]);

  const { data: me } = useMe();
  const { role, clubId } = useRole();
  const activeClubId = me?.activeClubId ?? clubId;
  const isClubRole = isClub(role);
  const access = useClubAccess();

  // Las cifras son de torneos: quien no los lee (el entrenador) recibiría un 403 en cada pantalla
  const { data: stats } = useQuery({
    queryKey:       ["admin-stats"],
    queryFn:        adminService.stats,
    refetchInterval: 60_000,
    staleTime:       30_000,
    enabled:         !isClubRole || access.can("tournaments"),
  });

  const initials = me?.name
    ? me.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()
    : "A";

  // Prueba del diseño nuevo: solo mientras haya un bloque en ventana para su
  // rol y la cuenta participe con el diseño nuevo apagado
  const offerNewDesign = me?.panelDesign === "CURRENT" && uiAWindowOpenFor(role);

  // Se recarga la página entera para no mezclar versiones en la caché del router
  const tryNewDesign = async () => {
    setMenuOpen(false);
    try {
      await updatePanelDesign("NEW");
      setUiCopy("NEW");
      window.location.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo encender el diseño nuevo");
    }
  };

  return (
    <>
      <header className="flex items-center justify-between pl-16 pr-4 sm:pr-6 min-[1025px]:pl-6 py-4 border-b border-border bg-background sticky top-0 z-[35]">
        <h1 className="font-heading text-xl text-foreground">{title}</h1>

        <div className="flex items-center gap-2">
          {/* Search trigger — full on desktop, icon-only on mobile */}
          <button
            onClick={toggle}
            aria-label="Buscar"
            className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-md bg-secondary border border-border text-xs text-muted-foreground hover:text-foreground hover:border-[rgba(212,175,55,0.3)] transition-colors"
          >
            <Search size={12} />
            <span>Buscar...</span>
            <kbd className="ml-1 px-1 py-0.5 rounded border border-border text-xs">Ctrl K</kbd>
          </button>
          <button
            onClick={toggle}
            aria-label="Buscar"
            className="sm:hidden p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          >
            <Search size={18} />
          </button>

          {/* Equipo de un club: sus avisos (lo que hacen los jugadores). AMT: lo de hoy */}
          {isClubRole && activeClubId ? (
            <ClubNoticesBell clubId={activeClubId} />
          ) : (
          <div ref={bellRef} className="relative">
            <button
              type="button"
              onClick={() => setBellOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={bellOpen}
              aria-label="Notificaciones"
              className="relative p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            >
              <Bell size={18} />
              {(stats?.scheduledMatches ?? 0) > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D4AF37]" />
              )}
            </button>

            {bellOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-1 w-64 rounded-md bg-card border border-border shadow-lg overflow-hidden z-20"
              >
                <div className="px-3 py-2.5 border-b border-border">
                  <p className="text-xs font-semibold text-foreground">Hoy</p>
                </div>
                {(stats?.scheduledMatches ?? 0) > 0 ? (
                  <Link
                    href="/torneos"
                    role="menuitem"
                    onClick={() => setBellOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2.5 text-xs text-foreground hover:bg-[rgba(212,175,55,0.08)] transition-colors"
                  >
                    <Calendar size={14} className="text-[#D4AF37] shrink-0" />
                    <span className="flex-1">
                      <span className="font-semibold text-[#D4AF37]">{stats?.scheduledMatches}</span> partido{stats?.scheduledMatches !== 1 ? "s" : ""} programado{stats?.scheduledMatches !== 1 ? "s" : ""}
                    </span>
                  </Link>
                ) : (
                  <div className="px-3 py-3 text-xs text-muted-foreground italic">
                    Sin partidos programados hoy
                  </div>
                )}
                <Link
                  href="/dashboard"
                  role="menuitem"
                  onClick={() => setBellOpen(false)}
                  className="flex items-center justify-center px-3 py-2 text-[11px] text-muted-foreground hover:text-foreground border-t border-border hover:bg-secondary/50 transition-colors"
                >
                  Ir al dashboard
                </Link>
              </div>
            )}
          </div>
          )}

          {/* Admin profile dropdown */}
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-md hover:bg-secondary transition-colors"
            >
              <div className="w-7 h-7 rounded-full bg-[rgba(212,175,55,0.2)] border border-[rgba(212,175,55,0.3)] flex items-center justify-center">
                <span className="text-[10px] font-bold text-[#D4AF37]">{initials}</span>
              </div>
              <div className="text-left hidden sm:block">
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-semibold text-foreground leading-none truncate max-w-[120px]">
                    {me?.name ?? "Admin AMT"}
                  </p>
                  {isClubRole && (
                    <span className="text-[9px] font-bold tracking-wider text-[#D4AF37] bg-[rgba(212,175,55,0.12)] border border-[rgba(212,175,55,0.3)] rounded px-1 py-0.5 leading-none">
                      CLUB
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5 truncate max-w-[120px]">{me?.email ?? roleLabel(me?.role)}</p>
              </div>
              <ChevronDown size={12} className={`text-muted-foreground transition-transform ${menuOpen ? "rotate-180" : ""}`} />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-1 w-56 rounded-md bg-card border border-border shadow-lg overflow-hidden z-20"
              >
                <div className="px-3 py-2.5 border-b border-border">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-semibold text-foreground truncate">{me?.name ?? "Admin AMT"}</p>
                    {isClubRole && (
                      <span className="text-[9px] font-bold tracking-wider text-[#D4AF37] bg-[rgba(212,175,55,0.12)] border border-[rgba(212,175,55,0.3)] rounded px-1 py-0.5 leading-none">
                        CLUB
                      </span>
                    )}
                  </div>
                  {me?.email && <p className="text-[10px] text-muted-foreground truncate">{me.email}</p>}
                  {/* El rol real (el token dice «admin» tanto a Admin como a Super Admin) */}
                  {me?.role && <p className="text-[10px] font-semibold text-[#D4AF37] mt-0.5">{roleLabel(me.role)}</p>}
                </div>
                <Link
                  href="/perfil"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                >
                  <UserRound size={13} />
                  <span>Mi perfil y contraseña</span>
                </Link>
                {offerNewDesign && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={tryNewDesign}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                  >
                    <Sparkles size={13} />
                    <span>Probar el diseño nuevo</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setMenuOpen(false); setShowLogout(true); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                >
                  <LogOut size={13} />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <LogoutModal open={showLogout} onClose={() => setShowLogout(false)} />
    </>
  );
}
