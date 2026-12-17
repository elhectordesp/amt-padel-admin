"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AuthFrame, AuthHeading } from "@/components/shell/auth-frame";
import { toast } from "@/lib/toast";
import { activateClub, logout } from "@/lib/auth";
import { removeTokens } from "@/lib/api";
import { LOGIN_REASON_NO_ACCESS } from "@/lib/session";
import { adminService } from "@/lib/services/admin";
import type { ClubMembership } from "@/lib/club-permissions";
import { ROLE_LABEL } from "@/lib/club-permissions";

/**
 * Con qué club trabaja quien es del equipo de varios (o ha perdido el club con
 * el que trabajaba). Con uno solo entra directamente; con ninguno, no tiene
 * acceso al panel.
 */
export function ChooseClub() {
  const router = useRouter();
  const qc = useQueryClient();
  const [clubs, setClubs] = useState<ClubMembership[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [entering, setEntering] = useState<string | null>(null);
  const started = useRef(false);

  const enter = useCallback(async (clubId: string) => {
    setEntering(clubId);
    setError(null);
    try {
      await activateClub(clubId);
      // Nada de la sesión anterior en la caché
      qc.clear();
      router.replace("/");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "No se pudo entrar en el club";
      setEntering(null);
      setError(msg);
      toast.error(msg);
    }
  }, [qc, router]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    adminService.me().then(
      (me) => {
        const list = me.clubs ?? [];
        if (list.length === 0) {
          removeTokens();
          router.replace(`/login?motivo=${LOGIN_REASON_NO_ACCESS}`);
        } else if (list.length === 1) {
          void enter(list[0].clubId);
        } else {
          setClubs(list);
        }
      },
      () => setError("No se pudo cargar tu lista de clubes. Vuelve a iniciar sesión."),
    );
  }, [enter, router]);

  return (
    <AuthFrame width="wide">
      <div className="space-y-6">
        <AuthHeading title="¿Con qué club trabajas?">Podrás cambiar de club cuando quieras desde el menú.</AuthHeading>

        {error && <Banner tone="danger">{error}</Banner>}

        {clubs === null && !error ? (
          <Skeleton variant="table" rows={2} />
        ) : (
          <ul className="space-y-3">
            {(clubs ?? []).map((c) => (
              <li key={c.clubId}>
                <button
                  type="button"
                  onClick={() => enter(c.clubId)}
                  disabled={entering !== null}
                  aria-busy={entering === c.clubId || undefined}
                  className="flex min-h-16 w-full items-center gap-4 rounded-lg border border-control bg-surface px-4 py-3 text-left transition-colors pointer-fine:hover:bg-surface-muted disabled:cursor-not-allowed disabled:border-disabled-border disabled:bg-disabled disabled:text-disabled-foreground"
                >
                  <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <Building2 className="size-5 text-muted-foreground" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-base font-semibold text-foreground">{c.clubName}</span>
                    <span className="block text-sm text-muted-foreground">
                      {entering === c.clubId ? "Entrando…" : c.roles.map((r) => ROLE_LABEL[r]).join(" · ")}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <Button type="button" variant="ghost" onClick={() => logout(() => qc.clear())} className="w-full">
          Cerrar sesión
        </Button>
      </div>
    </AuthFrame>
  );
}
