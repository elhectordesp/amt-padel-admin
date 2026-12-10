"use client";

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { X, Search, UserCheck, Loader2, AlertTriangle } from "lucide-react";
import { toast } from "@/lib/toast";
import { adminService, registrationsQK } from "@/lib/services/admin";
import { levelLabel, playerGenderLabel } from "@/lib/constants";
import { genderRejection, genderRejectionNotice, genderSearchHint, searchGendersFor } from "@/lib/category-gender";
import { isClub, useRole } from "@/lib/use-role";
import MissingGenderPicker from "@/components/admin/missing-gender-picker";
import { formatCents } from "@/lib/utils/booking-price";
import { paymentDayText } from "@/lib/utils/cancelled-payment";
import { methodLabel } from "@/lib/utils/payment-methods";
import { pendingInviteeName } from "@/lib/utils/registration-pairs";
import { searchPlayersForCategory } from "@/lib/utils/eligible-players";
import { DEFAULT_TIME_ZONE } from "@/lib/utils/time-zone";
import type { AdminRegistration, Gender, Player } from "@/types";

interface Props {
  registration: AdminRegistration;
  tournamentId: string;
  /** La zona del torneo, para el día del cobro del compañero que se va. */
  timeZone?:    string;
  onClose: () => void;
}

export default function ReplacePartnerModal({ registration, tournamentId, timeZone = DEFAULT_TIME_ZONE, onClose }: Props) {
  const [query, setQuery]       = useState("");
  const [results, setResults]   = useState<Player[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<Player | null>(null);
  // El cobro del compañero que se va pasa al nuevo (no se le devuelve): sin marcarlo, no se cambia
  const [transferPayment, setTransferPayment] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const qc = useQueryClient();
  const { role } = useRole();

  const categoryGender = registration.category.gender;
  // Sin pareja, la pone; con ella, la sustituye (el mismo endpoint)
  const isNew = !registration.partnerId;
  // Quien puede jugar la categoría con el titular: en la mixta, el género
  // contrario al suyo
  const [titularGenderSet, setTitularGenderSet] = useState<Gender | null>(null);
  const titularGender = registration.user.gender ?? titularGenderSet;
  const canEditPlayer = !isClub(role);
  const genders = useMemo(() => searchGendersFor(categoryGender, titularGender), [categoryGender, titularGender]);
  // El back comprueba antes al titular: sin su género en la ficha, o con uno
  // que no encaja, rechaza cualquier pareja. No se le busca (el buscador,
  // desactivado) y se dice por qué
  const titularRejection = genderRejection(categoryGender, titularGender);
  const titularNotice = titularRejection
    ? genderRejectionNotice(titularRejection, categoryGender, registration.user.name, { goal: "partner" })
    : null;
  const genderHint = genderSearchHint(categoryGender, titularGender, { canEditPlayer });

  const search = useCallback((q: string) => {
    clearTimeout(debounceRef.current);
    if (q.trim().length < 2) { setResults([]); return; }
    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        setResults(await searchPlayersForCategory(q, genders));
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 350);
  }, [genders]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { search(query); }, [query, search]);
  useEffect(() => () => clearTimeout(debounceRef.current), []);

  // El compañero que se va ya pagó su parte: el back no deja cambiarlo sin traspasar ese cobro o quitarlo antes
  const leavingPayment = registration.partnerId ? registration.partnerPayment : null;
  const leavingPaid = !!leavingPayment?.paid;

  const replaceMut = useMutation({
    mutationFn: () =>
      leavingPaid && transferPayment
        ? adminService.registrations.replacePartner(registration.id, selected!.id, registration.partnerId!)
        : adminService.registrations.replacePartner(registration.id, selected!.id),
    onSuccess: () => {
      // Antes invalidaba una clave que no usaba ninguna página: la lista
      // seguía con el compañero viejo (y su pago, con el que ya no está)
      qc.invalidateQueries({ queryKey: registrationsQK.list(tournamentId) });
      toast.success(isNew
        ? `${selected!.name} es ahora la pareja de ${registration.user.name}`
        : `Pareja actualizada a ${selected!.name}`);
      onClose();
    },
    // El interceptor de la API rechaza con Error(mensaje del back)
    onError: (err: Error) => {
      toast.error(err.message || (isNew ? "Error al poner la pareja" : "Error al cambiar la pareja"));
    },
  });

  const currentPartnerName = registration.partner?.name ?? "Sin pareja";
  // La invitación pendiente se vacía al poner la pareja (salvo que sea la invitada)
  const inviteeName = pendingInviteeName(registration);
  const voidsInvitation = !!inviteeName && selected?.id !== registration.invitedPartnerId;
  // «Bea Ruiz pagó 15,00 € (Efectivo, 28/11/2026).»: lo que consta de ese cobro
  const leavingDetail = [
    leavingPayment?.paymentMethod ? methodLabel(leavingPayment.paymentMethod) : "",
    paymentDayText(leavingPayment?.paidAt, timeZone),
  ].filter(Boolean).join(", ");
  const leavingText =
    `${currentPartnerName} pagó` +
    (leavingPayment?.paidAmountCents != null ? ` ${formatCents(leavingPayment.paidAmountCents)}` : "") +
    (leavingDetail ? ` (${leavingDetail})` : "") + ".";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-card border border-border rounded-xl shadow-2xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="min-w-0">
            <h2 className="font-heading text-lg text-foreground">{isNew ? "Poner pareja" : "Cambiar pareja"}</h2>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">
              {registration.user.name} · Pareja actual: <span className="font-medium text-foreground">{currentPartnerName}</span>
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground">
            <X size={15} />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          {/* Warning */}
          {registration.partner && (
            <div className="flex gap-2 p-3 rounded-md bg-yellow-400/10 border border-yellow-400/30 text-xs text-yellow-400">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>La inscripción de <strong>{currentPartnerName}</strong> quedará cancelada.</span>
            </div>
          )}
          {leavingPaid && (
            <div className="flex flex-col gap-2 p-3 rounded-md bg-yellow-400/10 border border-yellow-400/30 text-xs">
              <p className="text-yellow-400">{leavingText}</p>
              <label className="flex items-start gap-2 py-1 cursor-pointer text-foreground">
                <input
                  type="checkbox"
                  checked={transferPayment}
                  onChange={(e) => setTransferPayment(e.target.checked)}
                  disabled={replaceMut.isPending}
                  className="h-4 w-4 mt-0.5 shrink-0 accent-[#D4AF37]"
                />
                <span>
                  Traspasar su cobro a <strong>{selected?.name ?? "la nueva pareja"}</strong> (no se le devuelve)
                </span>
              </label>
              <p className="text-muted-foreground">Si se lo devolviste, quita antes su cobro en «Cobrar».</p>
            </div>
          )}
          {voidsInvitation && (
            <div className="flex gap-2 p-3 rounded-md bg-yellow-400/10 border border-yellow-400/30 text-xs text-yellow-400">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>La invitación a <strong>{inviteeName}</strong> quedará sin efecto.</span>
            </div>
          )}

          {/* Search */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">{isNew ? "Buscar compañero" : "Buscar nuevo compañero"}</label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              <input
                type="text"
                placeholder="Nombre o email…"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setSelected(null); }}
                disabled={!!titularNotice}
                className="w-full h-9 pl-9 pr-9 rounded-md bg-secondary border border-border text-sm text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-[#D4AF37] disabled:opacity-50 disabled:cursor-not-allowed"
                autoFocus
              />
              {searching && (
                <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground animate-spin" />
              )}
            </div>
            {titularNotice ? (
              <>
                <div className="flex gap-2 p-3 mt-2 rounded-md bg-yellow-400/10 border border-yellow-400/30 text-xs text-yellow-400">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  <span>{titularNotice}</span>
                </div>
                {titularRejection === "unknown" && (
                  <MissingGenderPicker
                    playerId={registration.userId}
                    playerName={registration.user.name}
                    onSet={setTitularGenderSet}
                  />
                )}
              </>
            ) : genderHint && !selected && (
              <p className="text-[11px] text-muted-foreground mt-1.5">{genderHint}</p>
            )}
          </div>

          {/* Results */}
          {results.length > 0 && !selected && (
            <ul className="border border-border rounded-md divide-y divide-border max-h-48 overflow-y-auto bg-secondary/40">
              {results.map((p) => {
                const isCurrentPlayer  = p.id === registration.userId;
                const isCurrentPartner = p.id === registration.partnerId;
                const disabled = isCurrentPlayer || isCurrentPartner;
                return (
                  <li key={p.id}>
                    <button
                      onClick={() => { if (!disabled) { setSelected(p); setQuery(p.name); setResults([]); } }}
                      disabled={disabled}
                      className={`w-full text-left px-3 py-2.5 text-sm flex items-center justify-between gap-2 transition-colors ${
                        disabled ? "opacity-40 cursor-not-allowed" : "hover:bg-[rgba(212,175,55,0.08)]"
                      }`}
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-medium text-foreground">{p.name}</span>
                        {p.email && <span className="text-muted-foreground ml-2 text-xs">{p.email}</span>}
                      </span>
                      <span className="text-[10px] text-muted-foreground shrink-0">
                        {levelLabel(p.level)} · {playerGenderLabel(p)}
                        {isCurrentPartner && " · (pareja actual)"}
                        {isCurrentPlayer  && " · (jugador)"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Selected confirmation */}
          {selected && (
            <div className="flex items-center gap-3 p-3 rounded-md bg-[rgba(212,175,55,0.08)] border border-[rgba(212,175,55,0.3)]">
              <UserCheck size={16} className="text-[#D4AF37] shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{selected.name}</p>
                <p className="text-xs text-muted-foreground">{levelLabel(selected.level)} · {playerGenderLabel(selected, "full")}</p>
              </div>
              <button
                onClick={() => { setSelected(null); setQuery(""); }}
                className="text-xs text-[#D4AF37] hover:underline shrink-0"
              >
                Cambiar
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 px-5 pb-5">
          <button
            onClick={onClose}
            className="flex-1 py-2 rounded-md border border-border text-sm text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={() => replaceMut.mutate()}
            disabled={!selected || replaceMut.isPending || (leavingPaid && !transferPayment)}
            className="flex-1 py-2 rounded-md bg-[#D4AF37] text-[#0C0C0C] text-sm font-semibold hover:bg-[#C49F2A] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {replaceMut.isPending ? (
              <><Loader2 size={14} className="animate-spin" /> Guardando…</>
            ) : (
              isNew ? "Poner pareja" : "Confirmar cambio"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
