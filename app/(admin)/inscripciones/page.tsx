"use client";

import { useState, useMemo, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Search, Check, Clock, X, Download, ChevronRight, Users, CalendarDays, ArrowLeftRight, UserPlus } from "lucide-react";
import { downloadCsv } from "@/lib/utils/csv";
import Link from "next/link";
import { toast } from "@/lib/toast";
import { Header } from "@/components/admin/header";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { AvailabilityModal } from "@/components/admin/availability-modal";
import { MoveCategoryModal } from "@/components/admin/move-category-modal";
import { EnrollTeamModal } from "@/components/admin/enroll-team-modal";
import ReplacePartnerModal from "@/components/admin/replace-partner-modal";
import PaymentModal from "@/components/admin/payment-modal";
import { PairPayment } from "@/components/admin/pair-payment";
import { PaymentTotals } from "@/components/admin/payment-totals";
import { TournamentSelectOptions } from "@/components/admin/tournament-select-options";
import { adminService, invalidateRegistrations, registrationsQK } from "@/lib/services/admin";
import { useClubAccess } from "@/lib/use-club-access";
import { REGISTRATION_PAYMENT_AREAS } from "@/lib/club-permissions";
import { kindWord, tournamentsBase } from "@/lib/league";
import { CATEGORY_LABEL_SHORT as CATEGORY_LABEL, REGISTRATION_STATUS_CONFIG as STATUS_CFG, registrationStatusLabel } from "@/lib/constants";
import { categoryLabel } from "@/lib/category-gender";
import { compareWaitlist, groupByPair, paymentCsvColumns, pendingInviteLabel, waitlistPositions, type PairRegistration, type PaymentPlayer } from "@/lib/utils/registration-pairs";
import { isUnpaidPair } from "@/lib/utils/registration-amounts";
import { needsForce } from "@/lib/utils/registration-force";
import { leftMatchesNotice, type LeftMatch } from "@/lib/utils/registration-left-matches";
import { matchesSearch } from "@/lib/utils/search";
import { paginate } from "@/lib/utils/pagination";
import { Pagination, usePagination } from "@/components/admin/pagination";
import { isActiveTournamentStatus } from "@/lib/utils/dashboard-tournaments";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import type { AdminRegistration, CategoryLevel, RegistrationStatus, Tournament } from "@/types";

// Tooltip del botón confirmar según el estado actual de la inscripción
function confirmTitle(status: RegistrationStatus): string {
  if (status === "WAITLIST") {
    return "Confirmar directamente (si no hay plaza o hay parejas antes en la cola, pedirá forzar)";
  }
  return "Confirmar";
}

// UNPAID: «Sin cobrar», las no canceladas a las que les falta pagar a alguno de sus jugadores
type StatusFilter = "all" | RegistrationStatus | "UNPAID";

/** La URL de Inscripciones con el torneo elegido (el dashboard enlaza así). */
function inscripcionesHref(tournamentId: string): string {
  return tournamentId ? `/inscripciones?torneo=${encodeURIComponent(tournamentId)}` : "/inscripciones";
}

function InscripcionesSkeleton() {
  return (
    <div className="flex flex-col min-h-full">
      <Header title="Inscripciones" />
      <div className="p-6">
        <div className="h-9 w-[280px] rounded-md bg-secondary animate-pulse" />
      </div>
    </div>
  );
}

export default function InscripcionesPage() {
  return (
    <Suspense fallback={<InscripcionesSkeleton />}>
      <InscripcionesRoute />
    </Suspense>
  );
}

/**
 * El torneo elegido va en la URL (?torneo=): las alertas y la actividad del
 * dashboard abren la página con él, y sobrevive a recargar y volver atrás.
 * Uno que no está en la lista (borrado, mal copiado) cuenta como ninguno y
 * se quita de la URL. El contenido se monta de nuevo al cambiar de torneo
 * (también por la URL): filtros, selección y página empiezan de cero.
 */
function InscripcionesRoute() {
  const param = useSearchParams().get("torneo") ?? "";
  const { data: tournaments, isPending } = useQuery({
    queryKey: ["tournaments", "all"],
    queryFn:  adminService.tournaments.listAll,
  });
  const unknown = !!param && !!tournaments && !tournaments.some((t: Tournament) => t.id === param);

  useEffect(() => {
    if (unknown) window.history.replaceState(null, "", inscripcionesHref(""));
  }, [unknown]);

  // Sin la lista no se sabe si el torneo existe: no se piden sus inscripciones
  if (param && isPending) return <InscripcionesSkeleton />;
  // Sin torneo en la URL y con uno solo activo, se abre ese directamente
  const onlyActive = (tournaments ?? []).filter((t: Tournament) => isActiveTournamentStatus(t.status));
  const fallback = !param && onlyActive.length === 1 ? onlyActive[0].id : "";
  const tournamentId = unknown ? "" : param || fallback;
  return <InscripcionesContent key={tournamentId} tournamentId={tournamentId} />;
}

function InscripcionesContent({ tournamentId }: { tournamentId: string }) {
  const qc = useQueryClient();
  // Sin escribir «tournaments» (altas, estados, categoría, pareja, disponibilidad)
  // ni «cash» o «tournaments» (cobros) no salen los botones que cambian algo; el
  // back manda
  const access  = useClubAccess();
  const canEdit = access.can("tournaments", "write");
  const canCash = REGISTRATION_PAYMENT_AREAS.some((area) => access.can(area, "write"));

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [catFilter,    setCatFilter]    = useState("all");
  const [search,       setSearch]       = useState("");
  const [updatingIds,   setUpdatingIds]  = useState<Set<string>>(new Set());
  const [selected,      setSelected]    = useState<Set<string>>(new Set());
  // Filas con muchos botones: 25 por página de entrada
  const { page, setPage, pageSize, setPageSize } = usePagination(25);
  const [confirmCancel,    setConfirmCancel]    = useState<{ ids: string[]; name: string } | null>(null);
  const [confirmBulk,      setConfirmBulk]      = useState<{ ids: string[]; status: string; count: number } | null>(null);
  // Categoría llena o con cola: el aviso del back y el cambio a repetir con force
  const [forcePrompt,      setForcePrompt]      = useState<{ ids: string[]; status: string; message: string } | null>(null);
  const [availRegId,       setAvailRegId]       = useState<string | null>(null);
  const [availEditMode,    setAvailEditMode]    = useState(false);
  const [movePair,         setMovePair]         = useState<PairRegistration | null>(null);
  const [enrollOpen,       setEnrollOpen]       = useState(false);
  const [replaceReg,       setReplaceReg]       = useState<AdminRegistration | null>(null);
  const [paymentOf,        setPaymentOf]        = useState<{ reg: AdminRegistration; player: PaymentPlayer } | null>(null);

  const { data: tournaments = [] } = useQuery({
    queryKey: ["tournaments", "all"],
    queryFn:  adminService.tournaments.listAll,
  });

  const { data: registrations = [], isLoading } = useQuery({
    queryKey:  registrationsQK.list(tournamentId),
    queryFn:   () => adminService.registrations.list(tournamentId),
    enabled:   !!tournamentId,
    staleTime:       60_000,
    refetchInterval: 30_000,
  });

  const { data: tournamentDetail } = useQuery({
    queryKey:  ["tournament-detail", tournamentId],
    queryFn:   () => adminService.tournaments.adminDetail(tournamentId),
    enabled:   !!tournamentId,
    staleTime: 120_000,
  });

  const bulkStatus = useMutation({
    mutationFn: ({ ids, status, force }: { ids: string[]; status: string; force?: boolean }) =>
      adminService.registrations.bulkStatus(ids, status, force),
    onSuccess: (res: { count?: number; updated?: number; leftMatches?: LeftMatch[] }, vars) => {
      invalidateRegistrations(qc, tournamentId);
      const updated = res?.count ?? res?.updated ?? vars.ids.length;
      toast.success(`${updated} inscripción(es) actualizadas`);
      // Cancelar con el sorteo hecho deja partidos sin jugar
      const left = leftMatchesNotice(res?.leftMatches);
      if (left) toast.warning(left, { duration: 20_000 });
      setSelected(new Set());
      setUpdatingIds(new Set());
    },
    onError: (err: Error, vars) => {
      setUpdatingIds(new Set());
      // Llena o con cola: se pregunta antes de pasarla por encima (como el alta manual)
      if (needsForce(err) && !vars.force) {
        setForcePrompt({ ids: vars.ids, status: vars.status, message: err.message });
        return;
      }
      toast.error(err.message);
    },
  });

  const moveCategory = useMutation({
    mutationFn: ({ registrationId, newCategoryId }: { registrationId: string; newCategoryId: string }) =>
      adminService.registrations.moveCategory(registrationId, newCategoryId),
    onSuccess: () => {
      invalidateRegistrations(qc, tournamentId);
      toast.success("Inscripción movida a la nueva categoría");
      setMovePair(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handlePairStatus = (pair: PairRegistration, status: string) => {
    if (status === "CANCELLED") {
      setConfirmCancel({ ids: pair.ids, name: pair.primary.user.name });
      return;
    }
    setUpdatingIds(new Set(pair.ids));
    bulkStatus.mutate({ ids: pair.ids, status });
  };

  const handleBulkAction = (status: string) => {
    const allIds = pairs
      .filter((p) => selected.has(p.pairKey))
      .flatMap((p) => p.ids);
    if (allIds.length === 0) return;
    setConfirmBulk({ ids: allIds, status, count: selected.size });
  };

  const toggleSelect = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) { next.delete(key); } else { next.add(key); }
      return next;
    });

  const toggleAll = (keys: string[]) =>
    setSelected((prev) =>
      keys.every((k) => prev.has(k)) ? new Set() : new Set(keys),
    );

  // Sin ir al servidor: Next sincroniza useSearchParams con replaceState, e
  // InscripcionesRoute monta el contenido de nuevo con el torneo elegido
  const handleTournamentChange = (id: string) => {
    window.history.replaceState(null, "", inscripcionesHref(id));
  };

  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const pairs = useMemo(() => groupByPair(registrations), [registrations]);

  const availableCategories = useMemo(() => {
    const seen = new Map<string, { id: string; gender: string; level: string }>();
    for (const r of registrations) {
      if (!seen.has(r.categoryId)) seen.set(r.categoryId, { id: r.categoryId, gender: r.category.gender, level: r.category.level });
    }
    return [...seen.values()];
  }, [registrations]);

  const filtered = useMemo(() => {
    const list = pairs
      .filter((p) => statusFilter === "all" || (statusFilter === "UNPAID" ? isUnpaidPair(p) : p.status === statusFilter))
      .filter((p) => catFilter === "all" || p.primary.categoryId === catFilter)
      // Sin mirar tildes: «inigo» encuentra a «Íñigo» (P3-6)
      .filter((p) => matchesSearch(
        search,
        p.primary.user.name,
        p.primary.partner?.name,
        // La categoría por su nombre, como se ve («mixta», «general»), y el
        // nivel también como «4a» (la «ª» no se escribe)
        categoryLabel(p.primary.category, "full"),
        p.primary.category.level,
      ));
    // «En espera»: en el orden de la cola de cada categoría (el de subir)
    return statusFilter === "WAITLIST"
      ? [...list].sort((a, b) =>
          a.primary.categoryId.localeCompare(b.primary.categoryId) ||
          compareWaitlist(a.primary, b.primary))
      : list;
  }, [pairs, statusFilter, catFilter, search]);

  // Puesto en la cola de su categoría de cada pareja en espera
  const queuePosition = useMemo(() => waitlistPositions(pairs), [pairs]);

  const counts = {
    all:       pairs.length,
    confirmed: pairs.filter((p) => p.status === "CONFIRMED").length,
    pending:   pairs.filter((p) => p.status === "PENDING").length,
    waitlist:  pairs.filter((p) => p.status === "WAITLIST").length,
    unpaid:    pairs.filter(isUnpaidPair).length,
  };

  const selectedTournament    = tournaments.find((t: Tournament) => t.id === tournamentId);
  const tournamentHasSchedule = (tournamentDetail?.schedule?.length ?? 0) > 0;

  return (
    <div className="flex flex-col min-h-full">
      {availRegId && (
        <AvailabilityModal
          registrationId={availRegId}
          editMode={availEditMode}
          onClose={() => { setAvailRegId(null); setAvailEditMode(false); }}
          canEdit={canEdit}
        />
      )}

      {enrollOpen && selectedTournament && (
        <EnrollTeamModal
          tournament={selectedTournament}
          onEnrolled={(regId) => { setAvailRegId(regId); setAvailEditMode(true); }}
          onClose={() => setEnrollOpen(false)}
        />
      )}

      {movePair && (
        <MoveCategoryModal
          pair={movePair}
          categories={tournamentDetail?.categories ?? availableCategories}
          saving={moveCategory.isPending}
          onSave={(newCategoryId) =>
            moveCategory.mutate({ registrationId: movePair.primary.id, newCategoryId })
          }
          onClose={() => setMovePair(null)}
        />
      )}

      {replaceReg && (
        <ReplacePartnerModal
          registration={replaceReg}
          tournamentId={tournamentId}
          timeZone={tournamentTimeZone(selectedTournament)}
          onClose={() => setReplaceReg(null)}
        />
      )}

      {paymentOf && (
        <PaymentModal
          registration={paymentOf.reg}
          player={paymentOf.player}
          tournamentId={tournamentId}
          clubId={tournaments.find((t) => t.id === tournamentId)?.club?.id}
          timeZone={tournamentTimeZone(selectedTournament)}
          onClose={() => setPaymentOf(null)}
        />
      )}

      <ConfirmModal
        open={!!confirmCancel}
        title="Cancelar inscripción"
        description={`¿Cancelar la inscripción de ${confirmCancel?.name ?? ""}? Esta acción notificará al siguiente en lista de espera.`}
        confirmLabel="Sí, cancelar"
        danger
        onConfirm={() => {
          if (confirmCancel) {
            setUpdatingIds(new Set(confirmCancel.ids));
            bulkStatus.mutate({ ids: confirmCancel.ids, status: "CANCELLED" });
          }
          setConfirmCancel(null);
        }}
        onClose={() => setConfirmCancel(null)}
      />

      <ConfirmModal
        open={!!confirmBulk}
        title={`Cambiar estado en bloque (${confirmBulk?.count ?? 0} parejas)`}
        description={`¿Confirmas cambiar el estado de ${confirmBulk?.count ?? 0} inscripción(es) a «${registrationStatusLabel(confirmBulk?.status ?? "")}»? Esta acción no se puede deshacer.`}
        confirmLabel="Sí, confirmar"
        danger={confirmBulk?.status === "CANCELLED" || confirmBulk?.status === "REJECTED"}
        onConfirm={() => {
          if (confirmBulk) {
            bulkStatus.mutate({ ids: confirmBulk.ids, status: confirmBulk.status });
          }
          setConfirmBulk(null);
        }}
        onClose={() => setConfirmBulk(null)}
      />

      <ConfirmModal
        open={!!forcePrompt}
        title="¿Forzar el cambio?"
        description={forcePrompt?.message ?? ""}
        confirmLabel="Forzar"
        onConfirm={() => {
          if (forcePrompt) {
            setUpdatingIds(new Set(forcePrompt.ids));
            bulkStatus.mutate({ ids: forcePrompt.ids, status: forcePrompt.status, force: true });
          }
          setForcePrompt(null);
        }}
        onClose={() => setForcePrompt(null)}
      />

      <Header title="Inscripciones" />

      <div className="flex-1 p-6 space-y-5">

        {/* Tournament selector */}
        <div className="flex items-center gap-4 flex-wrap">
          <select
            value={tournamentId}
            onChange={(e) => handleTournamentChange(e.target.value)}
            className="h-9 px-3 rounded-md bg-secondary border border-border text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-[#D4AF37] min-w-[280px]"
          >
            <option value="">Selecciona un torneo o una liga...</option>
            {(tournaments as Tournament[]).length === 0 && (
              <option disabled>— No hay torneos ni ligas disponibles —</option>
            )}
            <TournamentSelectOptions tournaments={tournaments as Tournament[]} />
          </select>

          {selectedTournament && (
            <Link
              href={`${tournamentsBase(selectedTournament.kind)}/${selectedTournament.id}`}
              className="flex items-center gap-1 text-xs text-[#D4AF37] hover:underline"
            >
              Ver {kindWord(selectedTournament.kind)} <ChevronRight size={12} />
            </Link>
          )}

          {selectedTournament && canEdit && (
            <button
              onClick={() => setEnrollOpen(true)}
              className="ml-auto flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#D4AF37] hover:bg-[#c09b2a] text-black text-xs font-semibold transition-colors"
            >
              <UserPlus size={13} />
              Inscribir pareja
            </button>
          )}

        </div>

        {!tournamentId ? (
          <div className="bg-card border border-border rounded-lg p-12 flex flex-col items-center justify-center gap-3">
            <div className="p-3 rounded-full bg-[rgba(212,175,55,0.1)]">
              <Check size={28} className="text-[#D4AF37]" />
            </div>
            <p className="text-sm text-muted-foreground">Selecciona un torneo para gestionar sus inscripciones</p>
          </div>
        ) : (
          <>
            {/* Stats row */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {([
                { key: "all",        label: "Total",       value: counts.all,       cls: "text-foreground"  },
                { key: "CONFIRMED",  label: "Confirmadas", value: counts.confirmed, cls: "text-green-400"   },
                { key: "PENDING",    label: "Pendientes",  value: counts.pending,   cls: "text-yellow-400"  },
                { key: "WAITLIST",   label: "En espera",   value: counts.waitlist,  cls: "text-blue-400"    },
                { key: "UNPAID",     label: "Sin cobrar",  value: counts.unpaid,    cls: "text-orange-400"  },
              ] as { key: StatusFilter; label: string; value: number; cls: string }[]).map((s) => (
                <button
                  key={s.key}
                  onClick={() => { setStatusFilter(s.key); setPage(1); }}
                  className={`bg-card border rounded-lg p-4 text-left transition-all hover:border-[rgba(212,175,55,0.3)] ${
                    statusFilter === s.key ? "border-[rgba(212,175,55,0.4)] bg-[rgba(212,175,55,0.05)]" : "border-border"
                  }`}
                >
                  <p className={`text-2xl font-heading ${s.cls}`}>{s.value}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{s.label}</p>
                </button>
              ))}
            </div>

            <PaymentTotals pairs={pairs} />

            {/* Controls */}
            <div className="flex items-center gap-3 flex-wrap">
              {availableCategories.length > 1 && (
                <select
                  value={catFilter}
                  onChange={(e) => { setCatFilter(e.target.value); setPage(1); }}
                  className="h-9 px-2 rounded-md bg-secondary border border-border text-xs text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                >
                  <option value="all">Todas las categorías</option>
                  {availableCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {categoryLabel(c)}
                    </option>
                  ))}
                </select>
              )}
              {/* En el móvil, en su propia línea: junto al selector y al botón se quedaba en «Bu» */}
              <div className="flex items-center gap-2 px-3 py-2 rounded-md bg-secondary border border-border w-full sm:w-auto sm:flex-1 sm:max-w-xs">
                <Search size={14} className="text-muted-foreground shrink-0" />
                <input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Buscar jugador o pareja..."
                  className="bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none w-full"
                />
              </div>
              <button
                onClick={() => downloadCsv(`inscripciones-${tournamentId}`, filtered.map((p) => ({
                  "Jugador 1":      p.primary.user.name,
                  "Email J1":       p.primary.user.email ?? "",
                  "Nivel SPA J1":   p.primary.user.categoryLevel ?? "",
                  "SPA J1":         p.primary.user.spaPoints ?? "",
                  "Jugador 2":      p.primary.partner?.name ?? "",
                  "Email J2":       p.primary.partner?.email ?? "",
                  "Nivel SPA J2":   p.primary.partner?.categoryLevel ?? "",
                  "SPA J2":         p.primary.partner?.spaPoints ?? "",
                  "Categoría":      categoryLabel(p.primary.category),
                  // Por su nombre: salía el código («WAITLIST»)
                  "Estado":         STATUS_CFG[p.status]?.label ?? p.status,
                  ...paymentCsvColumns(p.primary),
                  "Fecha":          new Date(p.primary.createdAt).toLocaleDateString("es-ES"),
                })))}
                className="flex items-center gap-1.5 px-3 py-2 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground hover:border-[#D4AF37] transition-colors ml-auto"
              >
                <Download size={13} />
                Exportar CSV
              </button>
            </div>

            {/* Bulk action bar */}
            {canEdit && selected.size > 0 && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center px-3 py-2.5 sm:px-4 sm:py-3 bg-[rgba(212,175,55,0.08)] border border-[rgba(212,175,55,0.3)] rounded-lg">
                <div className="flex items-center gap-2">
                  <Users size={14} className="text-[#D4AF37] shrink-0" />
                  <span className="text-sm font-medium text-[#D4AF37]">{selected.size} pareja(s) seleccionada(s)</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap sm:ml-auto">
                  <button
                    onClick={() => handleBulkAction("CONFIRMED")}
                    disabled={bulkStatus.isPending}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-green-500/10 border border-green-500/30 text-xs font-medium text-green-400 hover:bg-green-500/20 disabled:opacity-50 transition-colors"
                  >
                    <Check size={12} /> Confirmar
                  </button>
                  <button
                    onClick={() => handleBulkAction("WAITLIST")}
                    disabled={bulkStatus.isPending}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-500/10 border border-blue-500/30 text-xs font-medium text-blue-400 hover:bg-blue-500/20 disabled:opacity-50 transition-colors"
                  >
                    <Clock size={12} /> En espera
                  </button>
                  <button
                    onClick={() => handleBulkAction("CANCELLED")}
                    disabled={bulkStatus.isPending}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-destructive/10 border border-destructive/30 text-xs font-medium text-destructive hover:bg-destructive/20 disabled:opacity-50 transition-colors"
                  >
                    <X size={12} /> Rechazar
                  </button>
                  <button
                    onClick={() => setSelected(new Set())}
                    className="text-xs text-muted-foreground hover:text-foreground ml-auto sm:ml-1 transition-colors"
                  >
                    Limpiar
                  </button>
                </div>
              </div>
            )}

            {/* Table / Cards */}
            {(() => {
              const pageItems = paginate(filtered, page, pageSize);
              const pageKeys  = pageItems.map((p) => p.pairKey);
              const allPageSelected = pageKeys.length > 0 && pageKeys.every((k) => selected.has(k));

              if (isLoading) {
                return (
                  <div className="bg-card border border-border rounded-lg overflow-hidden">
                    <div className="space-y-0">
                      {[...Array(6)].map((_, i) => (
                        <div key={i} className="flex gap-4 px-5 py-4 border-b border-border">
                          <div className="h-4 w-44 rounded bg-secondary animate-pulse" />
                          <div className="h-4 w-24 rounded bg-secondary animate-pulse" />
                          <div className="h-4 w-20 rounded bg-secondary animate-pulse ml-auto" />
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }

              if (filtered.length === 0) {
                return (
                  <div className="bg-card border border-border rounded-lg py-12 text-center text-sm text-muted-foreground">
                    No hay inscripciones para estos filtros
                  </div>
                );
              }

              return (
                <>
                  {/* Mobile: cards */}
                  <div className="sm:hidden space-y-2">
                    {/* Select-all toggle */}
                    {canEdit && (
                      <label className="flex items-center gap-2 px-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allPageSelected}
                          onChange={() => toggleAll(pageKeys)}
                          className="rounded border-border accent-[#D4AF37]"
                        />
                        <span className="text-[11px] text-muted-foreground">
                          {allPageSelected ? "Deseleccionar página" : "Seleccionar página"}
                        </span>
                      </label>
                    )}
                    {pageItems.map((pair) => {
                      const reg        = pair.primary;
                      const scfg       = STATUS_CFG[pair.status];
                      const isSelected = selected.has(pair.pairKey);
                      const isUpdating = pair.ids.some((id) => updatingIds.has(id));
                      const noAvail    = tournamentHasSchedule && !reg.hasAvailability;
                      const inviteLabel = pendingInviteLabel(reg);
                      return (
                        <div
                          key={pair.pairKey}
                          className={`rounded-lg border p-3 transition-colors ${
                            isSelected
                              ? "bg-[rgba(212,175,55,0.06)] border-[rgba(212,175,55,0.3)]"
                              : "bg-card border-border"
                          }`}
                        >
                          {/* Top row: checkbox + names + status */}
                          <div className="flex items-start gap-2.5">
                            {canEdit && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelect(pair.pairKey)}
                                className="mt-1 rounded border-border accent-[#D4AF37] cursor-pointer"
                              />
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="text-sm font-medium text-foreground truncate">{reg.user.name}</p>
                                {reg.enrolledByAdmin && (
                                  <span className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-semibold bg-purple-400/10 text-purple-400 border border-purple-400/30 leading-none">Admin</span>
                                )}
                              </div>
                              {reg.partner?.name
                                ? <p className="text-xs text-muted-foreground truncate">{reg.partner.name}</p>
                                : <p className="text-xs text-muted-foreground italic">Sin pareja</p>
                              }
                              {inviteLabel && <p className="text-[10px] text-yellow-400 truncate">{inviteLabel}</p>}
                            </div>
                            <span className={`inline-flex shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${scfg.cls}`}>
                              {scfg.label}{queuePosition.has(pair.pairKey) ? ` · ${queuePosition.get(pair.pairKey)}º` : ""}
                            </span>
                          </div>

                          {/* Metadata row */}
                          <div className="flex items-center gap-2 mt-2 text-[11px] text-muted-foreground flex-wrap">
                            <span className="font-medium text-foreground">
                              {categoryLabel(reg.category)}
                            </span>
                            <span>·</span>
                            <span>
                              {CATEGORY_LABEL[reg.user.categoryLevel as CategoryLevel] ?? reg.user.categoryLevel ?? "—"}
                              {reg.user.spaPoints != null && ` (${Math.round(Number(reg.user.spaPoints))} SPA)`}
                            </span>
                            <span className="ml-auto">{new Date(reg.createdAt).toLocaleDateString("es-ES")}</span>
                          </div>

                          {/* Payment + actions row */}
                          <div className="flex items-center justify-between gap-2 mt-2.5 pt-2.5 border-t border-border/60">
                            <PairPayment
                              registration={reg}
                              onEdit={(player) => setPaymentOf({ reg, player })}
                              withNames
                              readOnly={!canCash}
                            />
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => { setAvailRegId(reg.id); setAvailEditMode(noAvail && canEdit); }}
                                title={noAvail ? "Sin disponibilidad" : "Disponibilidad"}
                                className={`relative p-2 rounded-md ${
                                  noAvail
                                    ? "text-orange-400 hover:bg-orange-400/10"
                                    : "text-muted-foreground hover:bg-[rgba(212,175,55,0.1)] hover:text-[#D4AF37]"
                                }`}
                              >
                                <CalendarDays size={14} />
                                {noAvail && <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-orange-400" />}
                              </button>
                              {canEdit && pair.status !== "CONFIRMED" && (
                                <button
                                  onClick={() => handlePairStatus(pair, "CONFIRMED")}
                                  disabled={isUpdating}
                                  title="Confirmar"
                                  className="p-2 rounded-md hover:bg-green-400/10 text-muted-foreground hover:text-green-400 disabled:opacity-40"
                                >
                                  <Check size={14} />
                                </button>
                              )}
                              {canEdit && pair.status !== "WAITLIST" && (
                                <button
                                  onClick={() => handlePairStatus(pair, "WAITLIST")}
                                  disabled={isUpdating}
                                  title="Mover a espera"
                                  className="p-2 rounded-md hover:bg-blue-400/10 text-muted-foreground hover:text-blue-400 disabled:opacity-40"
                                >
                                  <Clock size={14} />
                                </button>
                              )}
                              {canEdit && (
                                <button
                                  onClick={() => setMovePair(pair)}
                                  disabled={isUpdating}
                                  title="Cambiar categoría"
                                  className="p-2 rounded-md hover:bg-[rgba(212,175,55,0.1)] text-muted-foreground hover:text-[#D4AF37] disabled:opacity-40"
                                >
                                  <ArrowLeftRight size={14} />
                                </button>
                              )}
                              {canEdit && reg.partnerId && (
                                <button
                                  onClick={() => setReplaceReg(reg)}
                                  disabled={isUpdating}
                                  title="Cambiar pareja"
                                  className="p-2 rounded-md hover:bg-purple-400/10 text-muted-foreground hover:text-purple-400 disabled:opacity-40"
                                >
                                  <Users size={14} />
                                </button>
                              )}
                              {canEdit && !reg.partnerId && pair.status !== "CANCELLED" && (
                                <button
                                  onClick={() => setReplaceReg(reg)}
                                  disabled={isUpdating}
                                  title="Poner pareja"
                                  className="p-2 rounded-md hover:bg-purple-400/10 text-muted-foreground hover:text-purple-400 disabled:opacity-40"
                                >
                                  <UserPlus size={14} />
                                </button>
                              )}
                              {canEdit && (
                                <button
                                  onClick={() => handlePairStatus(pair, "CANCELLED")}
                                  disabled={isUpdating}
                                  title="Cancelar"
                                  className="p-2 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive disabled:opacity-40"
                                >
                                  <X size={14} />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop: table */}
                  <div className="hidden sm:block bg-card border border-border rounded-lg overflow-hidden">
                    <>
                      <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead>
                          <tr className="border-b border-border bg-secondary/50">
                            {canEdit && (
                              <th className="px-4 py-3 w-10">
                                <input
                                  type="checkbox"
                                  checked={allPageSelected}
                                  onChange={() => toggleAll(pageKeys)}
                                  className="rounded border-border accent-[#D4AF37] cursor-pointer"
                                />
                              </th>
                            )}
                            {["Pareja", "Nivel SPA", "Categoría", "Fecha", "Estado", "Pago", "Acciones"].map((h) => (
                              <th key={h} className="px-5 py-3 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {pageItems.map((pair) => {
                            const reg        = pair.primary;
                            const scfg       = STATUS_CFG[pair.status];
                            const isSelected = selected.has(pair.pairKey);
                            const isUpdating = pair.ids.some((id) => updatingIds.has(id));
                            const inviteLabel = pendingInviteLabel(reg);
                            return (
                              <tr
                                key={pair.pairKey}
                                className={`border-b border-border last:border-0 hover:bg-secondary/30 transition-colors ${isSelected ? "bg-[rgba(212,175,55,0.04)]" : ""}`}
                              >
                                {canEdit && (
                                  <td className="px-4 py-3.5">
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={() => toggleSelect(pair.pairKey)}
                                      className="rounded border-border accent-[#D4AF37] cursor-pointer"
                                    />
                                  </td>
                                )}
                                <td className="px-5 py-3.5">
                                  <div className="flex items-center gap-1.5">
                                    <p className="text-sm font-medium text-foreground">{reg.user.name}</p>
                                    {reg.enrolledByAdmin && (
                                      <span className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-semibold bg-purple-400/10 text-purple-400 border border-purple-400/30 leading-none">Admin</span>
                                    )}
                                  </div>
                                  {reg.partner?.name
                                    ? <p className="text-xs text-muted-foreground">{reg.partner.name}</p>
                                    : <p className="text-xs text-muted-foreground italic">Sin pareja</p>
                                  }
                                  {inviteLabel && <p className="text-[10px] text-yellow-400">{inviteLabel}</p>}
                                </td>
                                <td className="px-5 py-3.5">
                                  <div className="space-y-0.5">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-semibold text-foreground">
                                        {CATEGORY_LABEL[reg.user.categoryLevel as CategoryLevel] ?? reg.user.categoryLevel ?? "—"}
                                      </span>
                                      {reg.user.spaPoints != null && (
                                        <span className="text-[10px] text-muted-foreground">({Math.round(Number(reg.user.spaPoints))} SPA)</span>
                                      )}
                                    </div>
                                    {reg.partner && (
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs text-muted-foreground">
                                          {CATEGORY_LABEL[reg.partner.categoryLevel as CategoryLevel] ?? reg.partner.categoryLevel ?? "—"}
                                        </span>
                                        {reg.partner.spaPoints != null && (
                                          <span className="text-[10px] text-muted-foreground">({Math.round(Number(reg.partner.spaPoints))} SPA)</span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </td>
                                <td className="px-5 py-3.5">
                                  <span className="text-xs text-muted-foreground">{categoryLabel(reg.category)}</span>
                                </td>
                                <td className="px-5 py-3.5">
                                  <span className="text-xs text-muted-foreground">
                                    {new Date(reg.createdAt).toLocaleDateString("es-ES")}
                                  </span>
                                </td>
                                <td className="px-5 py-3.5">
                                  <span
                                    className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${scfg.cls}`}
                                    title={queuePosition.has(pair.pairKey) ? "Puesto en la lista de espera de su categoría" : undefined}
                                  >
                                    {scfg.label}{queuePosition.has(pair.pairKey) ? ` · ${queuePosition.get(pair.pairKey)}º` : ""}
                                  </span>
                                </td>
                                <td className="px-5 py-3.5">
                                  <PairPayment
                                    registration={reg}
                                    onEdit={(player) => setPaymentOf({ reg, player })}
                                    withNames
                                    readOnly={!canCash}
                                  />
                                </td>
                                <td className="px-5 py-3.5">
                                  <div className="flex items-center gap-1.5 sm:gap-1">
                                    {(() => {
                                      const noAvail = tournamentHasSchedule && !reg.hasAvailability;
                                      return (
                                        <button
                                          onClick={() => { setAvailRegId(reg.id); setAvailEditMode(noAvail && canEdit); }}
                                          title={
                                            noAvail
                                              ? (canEdit ? "Sin disponibilidad — click para establecer" : "Sin disponibilidad")
                                              : (canEdit ? "Ver / editar disponibilidad" : "Ver disponibilidad")
                                          }
                                          className={`relative p-2 sm:p-1.5 rounded-md transition-colors ${
                                            noAvail
                                              ? "text-orange-400 hover:bg-orange-400/10"
                                              : "text-muted-foreground hover:bg-[rgba(212,175,55,0.1)] hover:text-[#D4AF37]"
                                          }`}
                                        >
                                          <CalendarDays size={14} />
                                          {noAvail && (
                                            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-orange-400" />
                                          )}
                                        </button>
                                      );
                                    })()}
                                    {canEdit && pair.status !== "CONFIRMED" && (
                                      <button
                                        onClick={() => handlePairStatus(pair, "CONFIRMED")}
                                        disabled={isUpdating}
                                        title={confirmTitle(pair.status)}
                                        className="p-2 sm:p-1.5 rounded-md hover:bg-green-400/10 text-muted-foreground hover:text-green-400 disabled:opacity-40 transition-colors"
                                      >
                                        <Check size={14} />
                                      </button>
                                    )}
                                    {canEdit && pair.status !== "WAITLIST" && (
                                      <button
                                        onClick={() => handlePairStatus(pair, "WAITLIST")}
                                        disabled={isUpdating}
                                        title="Mover a espera"
                                        className="p-2 sm:p-1.5 rounded-md hover:bg-blue-400/10 text-muted-foreground hover:text-blue-400 disabled:opacity-40 transition-colors"
                                      >
                                        <Clock size={14} />
                                      </button>
                                    )}
                                    {canEdit && (
                                      <button
                                        onClick={() => setMovePair(pair)}
                                        disabled={isUpdating}
                                        title="Cambiar categoría"
                                        className="p-2 sm:p-1.5 rounded-md hover:bg-[rgba(212,175,55,0.1)] text-muted-foreground hover:text-[#D4AF37] disabled:opacity-40 transition-colors"
                                      >
                                        <ArrowLeftRight size={14} />
                                      </button>
                                    )}
                                    {canEdit && reg.partnerId && (
                                      <button
                                        onClick={() => setReplaceReg(reg)}
                                        disabled={isUpdating}
                                        title="Cambiar pareja"
                                        className="p-2 sm:p-1.5 rounded-md hover:bg-purple-400/10 text-muted-foreground hover:text-purple-400 disabled:opacity-40 transition-colors"
                                      >
                                        <Users size={14} />
                                      </button>
                                    )}
                                    {canEdit && !reg.partnerId && pair.status !== "CANCELLED" && (
                                      <button
                                        onClick={() => setReplaceReg(reg)}
                                        disabled={isUpdating}
                                        title="Poner pareja"
                                        className="p-2 sm:p-1.5 rounded-md hover:bg-purple-400/10 text-muted-foreground hover:text-purple-400 disabled:opacity-40 transition-colors"
                                      >
                                        <UserPlus size={14} />
                                      </button>
                                    )}
                                    {canEdit && (
                                      <button
                                        onClick={() => handlePairStatus(pair, "CANCELLED")}
                                        disabled={isUpdating}
                                        title="Cancelar pareja"
                                        className="p-2 sm:p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive disabled:opacity-40 transition-colors"
                                      >
                                        <X size={14} />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      </div>
                    </>
                  </div>

                  {/* Shared pagination */}
                  <Pagination
                    page={page}
                    pageSize={pageSize}
                    total={filtered.length}
                    onPageChange={setPage}
                    onPageSizeChange={setPageSize}
                    itemLabel="parejas"
                  />
                </>
              );
            })()}
          </>
        )}
      </div>
    </div>
  );
}
