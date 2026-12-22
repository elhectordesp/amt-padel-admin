"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { toast } from "@/lib/toast";
import { adminService, invalidateRegistrations, registrationsQK } from "@/lib/services/admin";
import { categoryLabel } from "@/lib/category-gender";
import { compareWaitlist, groupByPair, type PairRegistration } from "@/lib/utils/registration-pairs";
import { isUnpaidPair } from "@/lib/utils/registration-amounts";
import { needsForce } from "@/lib/utils/registration-force";
import { leftMatchesNotice, type LeftMatch } from "@/lib/utils/registration-left-matches";
import { matchesSearch } from "@/lib/utils/search";
import type { RegistrationStatus } from "@/types";

/** Parejas por página en la lista de Inscripciones. */
export const REGISTRATIONS_PAGE_SIZE = 25;

/**
 * El filtro de Inscripciones: por estado o «Sin cobrar» (UNPAID: las no
 * canceladas a las que les falta pagar a alguno de sus jugadores).
 */
export type RegFilter = "all" | RegistrationStatus | "UNPAID";

/**
 * Las inscripciones de un torneo y todo lo que se deriva de ellas para la
 * ficha: la lista agrupada por pareja, los filtros y la página, el recuento
 * por estado, la selección y los cambios de estado (uno y en bloque, con el
 * aviso de «Cambiar el estado igualmente» cuando la categoría está llena).
 *
 * `enabled` dice cuándo se piden las inscripciones: la ficha las necesita en
 * Inscripciones, en el reparto manual de grupos y al crear un partido, y no
 * antes. `refetchInterval` (ms) las vuelve a pedir solas: la lista global de
 * Inscripciones, que se queda abierta en el mostrador, las trae así; la ficha, no.
 */
export function useTournamentRegistrations(tournamentId: string, enabled: boolean, refetchInterval?: number) {
  const qc = useQueryClient();

  const [regFilter,    setRegFilter]    = useState<RegFilter>("all");
  const [regCatFilter, setRegCatFilter] = useState<string>("all");
  const [regSearch,    setRegSearch]    = useState("");
  const [regPage,      setRegPage]      = useState(0);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [updatingIds,  setUpdatingIds]  = useState<Set<string>>(new Set());
  const [confirmCancel, setConfirmCancel] = useState<{ ids: string[]; name: string } | null>(null);
  const [confirmBulk,   setConfirmBulk]   = useState<{ ids: string[]; status: string; count: number } | null>(null);
  // Categoría llena o con cola: el aviso del back y el cambio a repetir con force
  const [forcePrompt, setForcePrompt] = useState<{ ids: string[]; status: string; message: string } | null>(null);

  const {
    data: registrations = [], isLoading: loadingRegs, isError: isErrorRegs, refetch: refetchRegs,
  } = useQuery({
    queryKey:  registrationsQK.list(tournamentId),
    queryFn:   () => adminService.registrations.list(tournamentId),
    enabled,
    staleTime: 60_000,
    refetchInterval,
  });

  const bulkStatus = useMutation({
    mutationFn: ({ ids, status, force }: { ids: string[]; status: string; force?: boolean }) =>
      adminService.registrations.bulkStatus(ids, status, force),
    onSuccess: (res: { count?: number; updated?: number; leftMatches?: LeftMatch[] } | null | undefined, { ids }) => {
      invalidateRegistrations(qc, tournamentId);
      setSelectedKeys(new Set());
      setUpdatingIds(new Set());
      const updated = res?.count ?? res?.updated ?? ids.length;
      toast.success(`${updated} inscripción(es) actualizadas`);
      // Cancelar con el sorteo hecho deja partidos sin jugar
      const left = leftMatchesNotice(res?.leftMatches);
      if (left) toast.warning(left, { duration: 20_000 });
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

  const pairs = useMemo(() => groupByPair(registrations), [registrations]);

  const filteredPairs = useMemo(() => {
    const list = pairs
      .filter((p) => regFilter === "all" || (regFilter === "UNPAID" ? isUnpaidPair(p) : p.status === regFilter))
      .filter((p) => regCatFilter === "all" || p.primary.categoryId === regCatFilter)
      // Sin mirar tildes («inigo» encuentra a «Íñigo») y también por la categoría como se ve
      // («mixta», «general») y su nivel como se escribe («4a»)
      .filter((p) => matchesSearch(
        regSearch,
        p.primary.user.name,
        p.primary.partner?.name,
        categoryLabel(p.primary.category, "full"),
        p.primary.category.level,
      ));
    // «En espera»: en el orden de la cola de cada categoría (el de subir)
    return regFilter === "WAITLIST"
      ? [...list].sort((a, b) =>
          a.primary.categoryId.localeCompare(b.primary.categoryId) || compareWaitlist(a.primary, b.primary))
      : list;
  }, [pairs, regFilter, regCatFilter, regSearch]);

  const totalPages = Math.ceil(filteredPairs.length / REGISTRATIONS_PAGE_SIZE);
  const pagedPairs = filteredPairs.slice(regPage * REGISTRATIONS_PAGE_SIZE, (regPage + 1) * REGISTRATIONS_PAGE_SIZE);

  const regCounts = useMemo(() => ({
    all:       pairs.length,
    confirmed: pairs.filter((p) => p.status === "CONFIRMED").length,
    pending:   pairs.filter((p) => p.status === "PENDING").length,
    waitlist:  pairs.filter((p) => p.status === "WAITLIST").length,
    unpaid:    pairs.filter(isUnpaidPair).length,
  }), [pairs]);

  const allPageSelected = pagedPairs.length > 0 && pagedPairs.every((p) => selectedKeys.has(p.pairKey));

  const toggleSelectAll = () => {
    if (allPageSelected) {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        pagedPairs.forEach((p) => next.delete(p.pairKey));
        return next;
      });
    } else {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        pagedPairs.forEach((p) => next.add(p.pairKey));
        return next;
      });
    }
  };

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) { next.delete(key); } else { next.add(key); }
      return next;
    });
  };

  const handleBulkAction = (status: string) => {
    const allIds = pairs.filter((p) => selectedKeys.has(p.pairKey)).flatMap((p) => p.ids);
    if (allIds.length === 0) return;
    setConfirmBulk({ ids: allIds, status, count: selectedKeys.size });
  };

  const handlePairStatus = (pair: PairRegistration, status: string) => {
    if (status === "CANCELLED") {
      setConfirmCancel({ ids: pair.ids, name: pair.primary.user.name });
      return;
    }
    setUpdatingIds(new Set(pair.ids));
    bulkStatus.mutate({ ids: pair.ids, status });
  };

  // Al cambiar el filtro o la búsqueda se vuelve a la primera página y se vacía la selección
  const handleFilterChange = (f: RegFilter) => {
    setRegFilter(f);
    setRegPage(0);
    setSelectedKeys(new Set());
  };
  const handleSearchChange = (v: string) => {
    setRegSearch(v);
    setRegPage(0);
    setSelectedKeys(new Set());
  };

  return {
    registrations, loadingRegs, isErrorRegs, refetchRegs,
    regFilter, regCatFilter, regSearch, regPage,
    setRegCatFilter, setRegPage,
    selectedKeys, setSelectedKeys, updatingIds, setUpdatingIds,
    confirmCancel, setConfirmCancel, confirmBulk, setConfirmBulk, forcePrompt, setForcePrompt,
    pairs, filteredPairs, pagedPairs, totalPages, regCounts, allPageSelected,
    toggleSelectAll, toggleSelect, handleBulkAction, handlePairStatus,
    handleFilterChange, handleSearchChange,
    bulkStatus,
  };
}
