"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X, Search, Plus, UserPlus, AlertTriangle, Loader2, Check } from "lucide-react";
import { toast } from "@/lib/toast";
import { ApiError } from "@/lib/api";
import { adminService, invalidateRegistrations, registrationsQK } from "@/lib/services/admin";
import { clubCustomersQK, clubCustomersService, type ClubCustomer } from "@/lib/services/club-customers";
import { CATEGORY_LABEL_SHORT as LEVEL_LABEL, LEVELS, tournamentStatusLabel, levelLabel, playerGender, playerGenderLabel } from "@/lib/constants";
import { invitationNotice } from "@/lib/player-invite";
import { categoryLabel, genderRejection, genderRejectionNotice, genderSearchHint, searchGendersFor } from "@/lib/category-gender";
import { isClub, useRole } from "@/lib/use-role";
import { useClubAccess } from "@/lib/use-club-access";
import MissingGenderPicker from "@/components/admin/missing-gender-picker";
import PayPairModal from "@/components/admin/pay-pair-modal";
import { searchPlayersForCategory } from "@/lib/utils/eligible-players";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import type { AdminRegistration, Player, Tournament, AdminEnrollTeamPayload, CategoryLevel, CreatePlayerPayload, Gender } from "@/types";

interface Props {
  tournament: Tournament;
  onClose: () => void;
  /** Llamado tras inscripción exitosa con el ID de la primera inscripción */
  onEnrolled?: (registrationId: string) => void;
}

interface PlayerSlot {
  player: Player | null;
  searching: boolean;
  query: string;
  results: Player[];
  /** Clientes del club sin app que encajan con lo escrito (otra búsqueda, aparte de la de jugadores). */
  customers: ClubCustomer[];
  /** Falló la búsqueda de clientes: los jugadores se siguen viendo. */
  customersFailed: boolean;
  creating: boolean;
  createForm: Partial<CreatePlayerPayload>;
  createErrors: Record<string, string>;
  /** El cliente del que se da de alta el jugador (formulario abierto desde él); null en un alta normal. */
  fromCustomer: ClubCustomer | null;
}

const emptySlot = (): PlayerSlot => ({
  player: null, searching: false, query: "", results: [],
  customers: [], customersFailed: false,
  creating: false, createForm: {}, createErrors: {}, fromCustomer: null,
});

const emptyCreateForm = (): Partial<CreatePlayerPayload> => ({
  firstName: "", lastName: "", gender: undefined,
  email: "", phone: "", categoryLevel: undefined,
});

// ── Module-level utilities ────────────────────────────────────────────────────

// La búsqueda la lanza PlayerSlotSection al cambiar lo escrito o los géneros que admite
function handleQueryChange(val: string, setSlot: (fn: (s: PlayerSlot) => PlayerSlot) => void) {
  setSlot((s) => ({ ...s, query: val, player: null }));
}

/**
 * El aviso del jugador elegido que no puede jugar la categoría por su género,
 * solo o con el otro de la pareja (`otherGender`); null si puede o si aún no
 * hay categoría.
 */
function selectedPlayerNotice(
  player: Player | null,
  categoryGender: string | undefined,
  otherGender: Gender | null,
): string | null {
  if (!player || !categoryGender) return null;
  const rejection = genderRejection(categoryGender, playerGender(player), otherGender);
  return rejection
    ? genderRejectionNotice(rejection, categoryGender, player.name, { goal: "enroll" })
    : null;
}

function selectPlayer(player: Player, setSlot: (fn: (s: PlayerSlot) => PlayerSlot) => void) {
  setSlot((s) => ({ ...s, player, query: player.name, results: [], customers: [], customersFailed: false, creating: false }));
}

/** El aviso (y el motivo del toast) de quien ya tiene una inscripción viva donde se inscribe. */
const alreadyEnrolledText = (isRueda: boolean) =>
  isRueda ? "Ya inscrito en esta rueda" : "Ya inscrito en esta categoría";

/** El cliente del club guarda un solo nombre: nombre = la primera palabra, apellidos = el resto. */
function splitCustomerName(name: string | null): { firstName: string; lastName: string } {
  const [firstName = "", ...rest] = (name ?? "").trim().split(/\s+/);
  return { firstName, lastName: rest.join(" ") };
}

/**
 * Elegir un cliente sin app abre «Nuevo jugador» con su nombre: el jugador nace unido a su ficha. El teléfono y el
 * email no se piden: el back usa los de la ficha (que se vacían al unirla), para que no se pierdan
 */
function startFromCustomer(customer: ClubCustomer, setSlot: (fn: (s: PlayerSlot) => PlayerSlot) => void) {
  setSlot((s) => ({
    ...s,
    creating: true, query: "", results: [], customers: [], customersFailed: false,
    fromCustomer: customer,
    createForm: { ...emptyCreateForm(), ...splitCustomerName(customer.name) },
    createErrors: {},
  }));
}

function validateCreateForm(form: Partial<CreatePlayerPayload>): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!form.firstName?.trim()) errs.firstName = "Obligatorio";
  if (!form.lastName?.trim())  errs.lastName  = "Obligatorio";
  if (!form.gender)            errs.gender    = "Obligatorio";
  return errs;
}

// ── PlayerSlotSection (module-level component) ────────────────────────────────

/** El título de un grupo del desplegable (jugadores / clientes del club sin app). */
function GroupTitle({ children }: { children: ReactNode }) {
  return (
    <p className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{children}</p>
  );
}

interface PlayerSlotSectionProps {
  label: string;
  slot: PlayerSlot;
  setSlot: (fn: (s: PlayerSlot) => PlayerSlot) => void;
  otherPlayer?: Player | null;
  /** El género de la categoría elegida: solo se buscan los que pueden jugarla. */
  categoryGender?: string;
  /** Club cuyos clientes sin app se ofrecen; sin él (torneo sin club o sin acceso a clientes) no se buscan. */
  customersClubId?: string;
  /** Quien ya tiene inscripción viva en la categoría elegida; vacío mientras no hay categoría. */
  enrolledIds: ReadonlySet<string>;
  /** Lo que se dice de ellos («Ya inscrito en esta categoría», o en esta rueda). */
  enrolledText: string;
}

function PlayerSlotSection({
  label, slot, setSlot, otherPlayer, categoryGender, customersClubId, enrolledIds, enrolledText,
}: PlayerSlotSectionProps) {
  const qc = useQueryClient();
  const { role } = useRole();
  const canEditPlayer = !isClub(role);
  const createMut = useMutation({ mutationFn: (d: CreatePlayerPayload) => adminService.players.create(d) });
  const otherPlayerId = otherPlayer?.id;
  // En la mixta, con el otro ya elegido, se busca el género contrario. El
  // suyo de verdad: elegido en una general sin género en su ficha, sale 'M'
  const otherGender = otherPlayer ? playerGender(otherPlayer) : null;
  const genders = useMemo(
    () => (categoryGender ? searchGendersFor(categoryGender, otherGender) : null),
    [categoryGender, otherGender],
  );
  const genderHint = categoryGender
    ? genderSearchHint(categoryGender, otherGender, { canEditPlayer })
    : null;
  // El elegido que ya no encaja (se cambió la categoría, o su pareja): se
  // avisa antes de que lo rechace el back
  const playerNotice = selectedPlayerNotice(slot.player, categoryGender, otherGender);
  // El elegido que ya está inscrito (se cambió de categoría después): se avisa antes del 409 del back
  const enrolledNotice = slot.player && enrolledIds.has(slot.player.id) ? enrolledText : null;
  const visiblePlayers = slot.results.filter((p) => p.id !== otherPlayerId);
  // Los títulos de grupo solo hacen falta cuando hay de los dos
  const showGroupTitles = visiblePlayers.length > 0 && slot.customers.length > 0;

  // Busca al escribir y otra vez si cambian los géneros que admite (otra
  // categoría, o el otro jugador elegido): fuera los resultados de antes, y
  // una respuesta que llegue tarde ya no cuenta. Con club y acceso a clientes
  // busca también a los clientes sin app; son dos búsquedas independientes
  const { query, player } = slot;
  useEffect(() => {
    if (player) return;
    if (query.length < 2) {
      setSlot((s) => ({ ...s, results: [], customers: [], customersFailed: false, searching: false }));
      return;
    }
    let stale = false;
    setSlot((s) => ({ ...s, results: [], customers: [], customersFailed: false, searching: true }));
    const timer = setTimeout(async () => {
      const [players, customers] = await Promise.allSettled([
        searchPlayersForCategory(query, genders),
        customersClubId
          ? clubCustomersService.list(customersClubId, { q: query, hasAccount: "false", pageSize: 5 })
          : Promise.resolve(null),
      ]);
      if (stale) return;
      setSlot((s) => ({
        ...s,
        results: players.status === "fulfilled" ? players.value : [],
        customers: customers.status === "fulfilled" && customers.value ? customers.value.items : [],
        customersFailed: customers.status === "rejected",
        searching: false,
      }));
    }, 300);
    return () => { stale = true; clearTimeout(timer); };
  }, [query, player, genders, customersClubId, setSlot]);

  const handleCreatePlayer = async () => {
    const errs = validateCreateForm(slot.createForm);
    if (Object.keys(errs).length) { setSlot((s) => ({ ...s, createErrors: errs })); return; }

    const payload: CreatePlayerPayload = {
      firstName:     slot.createForm.firstName!.trim(),
      lastName:      slot.createForm.lastName!.trim(),
      gender:        slot.createForm.gender!,
      categoryLevel: slot.createForm.categoryLevel || undefined,
      // Desde un cliente, el teléfono y el email son los de su ficha (los pone el back)
      ...(slot.fromCustomer
        ? { fromCustomerId: slot.fromCustomer.id }
        : {
            email: slot.createForm.email?.trim() || undefined,
            phone: slot.createForm.phone?.trim() || undefined,
          }),
    };

    try {
      const created = await createMut.mutateAsync(payload);
      const asPlayer: Player = {
        id:    created.id,
        name:  `${payload.firstName} ${payload.lastName}`,
        email: created.email ?? null,
        gender: payload.gender,
        level: payload.categoryLevel ?? null,
        played: 0, wins: 0, points: 0, trend: "stable",
        managedByAdmin: true,
      };
      setSlot((s) => ({ ...s, player: asPlayer, query: asPlayer.name, creating: false, createErrors: {}, fromCustomer: null }));
      qc.invalidateQueries({ queryKey: ["admin", "players"] });
      // El cliente ya no es «sin app»: su ficha ahora cuelga del jugador
      if (slot.fromCustomer) qc.invalidateQueries({ queryKey: clubCustomersQK.all(slot.fromCustomer.clubId) });
      // Si no le ha llegado la invitación, decirlo: el club no ve el ajuste
      // de AMT que la apaga, ni la ficha del jugador desde la que se reenvía
      const notice = invitationNotice(created.invitation, { fromPlayerPage: !isClub(role) });
      if (notice?.kind === "warning") toast.warning(`${asPlayer.name}: ${notice.text}`);
    } catch (err) {
      // Al unir a un cliente el back da motivos pensados para quien lo lee (ya tiene cuenta, menor sin el
      // consentimiento del tutor, su email ya es de otra cuenta...): se enseñan tal cual en vez del genérico
      const reason = slot.fromCustomer && err instanceof ApiError
        && (err.code?.startsWith("CLUB_CUSTOMER_") || err.code === "EMAIL_ALREADY_EXISTS") ? err.message : null;
      toast.error(reason ?? "No se pudo crear el jugador");
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>

      {!slot.creating ? (
        <div className="relative">
          <div className="relative flex items-center">
            <Search size={14} className="absolute left-3 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              value={slot.query}
              onChange={(e) => handleQueryChange(e.target.value, setSlot)}
              placeholder="Buscar por nombre o email…"
              className="w-full h-9 pl-9 pr-9 rounded-md bg-secondary border border-border text-sm text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />
            {slot.player && (
              <button
                onClick={() => setSlot((s) => ({ ...s, player: null, query: "", results: [] }))}
                className="absolute right-2 text-muted-foreground hover:text-foreground"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Search results dropdown */}
          {!slot.player && (slot.results.length > 0 || slot.customers.length > 0 || slot.customersFailed || slot.searching) && (
            <div className="absolute z-10 mt-1 w-full bg-card border border-border rounded-md shadow-xl overflow-hidden">
              {slot.searching && (
                <div className="flex items-center gap-2 px-3 py-2 text-muted-foreground text-sm">
                  <Loader2 size={12} className="animate-spin" /> Buscando…
                </div>
              )}
              {showGroupTitles && <GroupTitle>Jugadores</GroupTitle>}
              {visiblePlayers.map((p) => {
                // Ya inscrito donde se inscribe: se ve, pero no se puede elegir
                const enrolled = enrolledIds.has(p.id);
                return (
                  <button
                    key={p.id}
                    onClick={() => selectPlayer(p, setSlot)}
                    disabled={enrolled}
                    className={`w-full text-left px-3 py-2 flex items-center gap-3 transition-colors ${enrolled ? "opacity-60 cursor-not-allowed" : "hover:bg-secondary"}`}
                  >
                    <div className="w-7 h-7 rounded-full bg-[rgba(212,175,55,0.15)] border border-[rgba(212,175,55,0.3)] flex items-center justify-center text-xs font-bold text-[#D4AF37] shrink-0">
                      {p.name[0]?.toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm text-foreground font-medium truncate">{p.name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {playerGenderLabel(p)} · {levelLabel(p.level, LEVEL_LABEL)}
                        {p.email ? ` · ${p.email}` : ""}
                      </p>
                      {enrolled && <p className="text-xs text-yellow-400">{enrolledText}</p>}
                    </div>
                  </button>
                );
              })}
              {showGroupTitles && <GroupTitle>Clientes del club sin app</GroupTitle>}
              {slot.customers.map((c) => {
                // Un menor de 14 sin el consentimiento del tutor apuntado no se puede dar de alta como jugador
                const blocked = !!c.guardianConsentMissing;
                return (
                  <button
                    key={c.id}
                    onClick={() => startFromCustomer(c, setSlot)}
                    disabled={blocked}
                    className={`w-full text-left px-3 py-2 flex items-center gap-3 transition-colors ${blocked ? "opacity-60 cursor-not-allowed" : "hover:bg-secondary"}`}
                  >
                    <div className="w-7 h-7 rounded-full bg-secondary border border-border flex items-center justify-center text-xs font-bold text-muted-foreground shrink-0">
                      {c.name?.[0]?.toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm text-foreground font-medium truncate">{c.name}</p>
                      <p className={`text-xs truncate ${blocked ? "text-yellow-400" : "text-muted-foreground"}`}>
                        {blocked ? "Menor: apunta el consentimiento del tutor en su ficha" : c.phone ?? "Sin teléfono"}
                      </p>
                    </div>
                  </button>
                );
              })}
              {slot.customersFailed && (
                <div className="px-3 py-2 text-yellow-400 text-xs">No se pudieron buscar los clientes del club</div>
              )}
              {!slot.searching && visiblePlayers.length === 0 && slot.customers.length === 0 && !slot.customersFailed && slot.query.length >= 2 && (
                <div className="px-3 py-2 text-muted-foreground text-sm">Sin resultados</div>
              )}
            </div>
          )}

          {/* Selected player badge */}
          {slot.player && (
            <div className="mt-2 flex items-center gap-2 px-3 py-2 rounded-md bg-[rgba(212,175,55,0.08)] border border-[rgba(212,175,55,0.3)]">
              <Check size={14} className="text-[#D4AF37] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm text-foreground font-medium truncate">{slot.player.name}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {playerGenderLabel(slot.player)} · {levelLabel(slot.player.level, LEVEL_LABEL)}
                  {slot.player.email ? ` · ${slot.player.email}` : ""}
                  {slot.player.managedByAdmin && " · creado por admin"}
                </p>
              </div>
            </div>
          )}

          {[playerNotice, enrolledNotice].map((notice) => notice && (
            <div key={notice} className="mt-2 flex items-start gap-2 bg-yellow-400/10 border border-yellow-400/30 rounded-md px-3 py-2.5">
              <AlertTriangle size={14} className="text-yellow-400 mt-0.5 shrink-0" />
              <p className="text-xs text-yellow-400">{notice}</p>
            </div>
          ))}
          {playerNotice && slot.player && playerGender(slot.player) === null && (
            <MissingGenderPicker
              playerId={slot.player.id}
              playerName={slot.player.name}
              onSet={(gender) => setSlot((s) => (s.player ? { ...s, player: { ...s.player, gender, hasGender: true } } : s))}
            />
          )}

          {genderHint && !slot.player && (
            <p className="mt-1.5 text-[11px] text-muted-foreground">{genderHint}</p>
          )}

          {/* Create new player link */}
          {!slot.player && (
            <button
              onClick={() => setSlot((s) => ({ ...s, creating: true, query: "", results: [], customers: [], customersFailed: false, createForm: emptyCreateForm(), createErrors: {}, fromCustomer: null }))}
              className="mt-2 flex items-center gap-1.5 text-xs text-[#D4AF37] hover:underline"
            >
              <Plus size={12} /> Crear nuevo jugador
            </button>
          )}
        </div>
      ) : (
        /* ── Inline create form ── */
        <div className="bg-secondary/60 border border-border rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#D4AF37] flex items-center gap-1.5 uppercase tracking-wide">
              <UserPlus size={12} className="shrink-0" />
              {slot.fromCustomer ? `Nuevo jugador · desde el cliente «${slot.fromCustomer.name}»` : "Nuevo jugador"}
            </p>
            {/* Cerrar el formulario olvida al cliente */}
            <button onClick={() => setSlot((s) => ({ ...s, creating: false, createErrors: {}, fromCustomer: null }))} className="text-muted-foreground hover:text-foreground">
              <X size={14} />
            </button>
          </div>
          {slot.fromCustomer && (
            <p className="text-xs text-muted-foreground">
              Quedará unido a su ficha de cliente del club, con su teléfono y su email:{" "}
              <span className="text-foreground">
                {[slot.fromCustomer.phone, slot.fromCustomer.email].filter(Boolean).join(" · ") || "no tiene ninguno"}
              </span>
              {slot.fromCustomer.email ? ". Al email le llega la invitación para activar la cuenta." : "."}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2">
            {(["firstName", "lastName"] as const).map((field) => (
              <div key={field}>
                <input
                  type="text"
                  placeholder={field === "firstName" ? "Nombre *" : "Apellidos *"}
                  value={(slot.createForm[field] as string) ?? ""}
                  onChange={(e) => setSlot((s) => ({ ...s, createForm: { ...s.createForm, [field]: e.target.value }, createErrors: { ...s.createErrors, [field]: "" } }))}
                  className="w-full h-8 px-3 rounded-md bg-card border border-border text-sm text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
                />
                {slot.createErrors[field] && <p className="text-destructive text-xs mt-0.5">{slot.createErrors[field]}</p>}
              </div>
            ))}
          </div>

          <div className={`grid gap-2 ${slot.fromCustomer ? "grid-cols-2" : "grid-cols-3"}`}>
            <div>
              <select
                value={slot.createForm.gender ?? ""}
                onChange={(e) => setSlot((s) => ({ ...s, createForm: { ...s.createForm, gender: e.target.value as "M" | "F" }, createErrors: { ...s.createErrors, gender: "" } }))}
                className="w-full h-8 px-2 rounded-md bg-card border border-border text-sm text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
              >
                <option value="">Género *</option>
                <option value="M">Masculino</option>
                <option value="F">Femenino</option>
              </select>
              {slot.createErrors.gender && <p className="text-destructive text-xs mt-0.5">{slot.createErrors.gender}</p>}
            </div>
            <select
              value={slot.createForm.categoryLevel ?? ""}
              onChange={(e) => setSlot((s) => ({ ...s, createForm: { ...s.createForm, categoryLevel: (e.target.value || undefined) as CategoryLevel | undefined } }))}
              className="w-full h-8 px-2 rounded-md bg-card border border-border text-sm text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
            >
              <option value="">Nivel (opc.)</option>
              {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
            </select>
            {!slot.fromCustomer && (
              <input
                type="tel"
                placeholder="Teléfono"
                value={slot.createForm.phone ?? ""}
                onChange={(e) => setSlot((s) => ({ ...s, createForm: { ...s.createForm, phone: e.target.value } }))}
                className="w-full h-8 px-2 rounded-md bg-card border border-border text-sm text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
              />
            )}
          </div>

          {!slot.fromCustomer && (
            <input
              type="email"
              placeholder="Email (opcional — se enviará invitación para activar cuenta)"
              value={slot.createForm.email ?? ""}
              onChange={(e) => setSlot((s) => ({ ...s, createForm: { ...s.createForm, email: e.target.value } }))}
              className="w-full h-8 px-3 rounded-md bg-card border border-border text-sm text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />
          )}

          <button
            onClick={handleCreatePlayer}
            disabled={createMut.isPending}
            className="w-full py-1.5 bg-[#D4AF37] hover:bg-[#C49F2A] disabled:opacity-50 text-[#0C0C0C] text-sm font-semibold rounded-md flex items-center justify-center gap-2 transition-colors"
          >
            {createMut.isPending ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
            Crear y seleccionar
          </button>
        </div>
      )}
    </div>
  );
}

// ── EnrollTeamModal ───────────────────────────────────────────────────────────

export function EnrollTeamModal({ tournament, onClose, onEnrolled }: Props) {
  const qc = useQueryClient();

  const [slot1, setSlot1] = useState<PlayerSlot>({ ...emptySlot(), createForm: emptyCreateForm() });
  const [slot2, setSlot2] = useState<PlayerSlot>({ ...emptySlot(), createForm: emptyCreateForm() });
  const [noPartner,   setNoPartner]   = useState(false);
  // Con varias categorías no viene ninguna elegida (la primera podría estar llena): se elige a propósito
  const [categoryId,  setCategoryId]  = useState(tournament.categories?.length === 1 ? tournament.categories[0].id : "");
  const [status,      setStatus]      = useState<"PENDING" | "CONFIRMED">("PENDING");
  // Tras inscribir, se abre el cobro de siempre sobre la inscripción nueva (no si queda en la lista de espera)
  const [collect,     setCollect]     = useState(false);
  const [toCollect,   setToCollect]   = useState<AdminRegistration | null>(null);
  const [forceEnroll, setForceEnroll] = useState(false);
  const [skipPlayerNotices, setSkipPlayerNotices] = useState(false);

  const selectedCategory = tournament.categories?.find((c) => c.id === categoryId);
  // En una rueda se «inscribe» (una pareja o un suelto) y se habla de la rueda; torneos y ligas, de la pareja
  const isRueda = tournament.kind === "RUEDA";
  // Con una sola categoría no hay nada que elegir: se usa esa
  const singleCategory = (tournament.categories?.length ?? 0) === 1;
  const isNotOpen = !["OPEN", "DRAW", "SCHEDULED"].includes(tournament.status ?? "");

  // Con club, los buscadores ofrecen también a sus clientes sin app. Darle de alta como jugador cambia su ficha
  // (la une a la cuenta): solo a quien escribe en los clientes, como pide el back
  const { can } = useClubAccess();
  const customersClubId = tournament.club?.id && can("customers", "write") ? tournament.club.id : undefined;

  // Quién ya está inscrito en la categoría elegida: la lista de las páginas, con su misma clave. Cuenta lo que
  // cuenta el back (assertPlayersFree): titular o pareja de una inscripción de esa categoría que no está cancelada
  const { data: registrations } = useQuery({
    queryKey: registrationsQK.list(tournament.id),
    queryFn:  () => adminService.registrations.list(tournament.id),
  });
  const enrolledIds = useMemo(() => {
    const ids = new Set<string>();
    if (!categoryId) return ids;
    for (const r of registrations ?? []) {
      if (r.categoryId !== categoryId || r.status === "CANCELLED") continue;
      ids.add(r.userId);
      if (r.partnerId) ids.add(r.partnerId);
    }
    return ids;
  }, [registrations, categoryId]);
  const enrolledText = alreadyEnrolledText(isRueda);

  const enrollMut = useMutation({
    mutationFn: async ({ data, collect: collectNow }: { data: AdminEnrollTeamPayload; collect: boolean }) => {
      try {
        return { res: await adminService.registrations.enroll(tournament.id, data), pendingUntilPaid: false };
      } catch (err) {
        // Un torneo que exige el pago no deja confirmar antes de cobrar: con «Cobrar al inscribir» se
        // inscribe pendiente y el cobro que se abre a continuación la confirma («Cobrar y confirmar»)
        if (collectNow && data.status === "CONFIRMED" && err instanceof ApiError && err.code === "PAYMENT_REQUIRED_TO_CONFIRM") {
          const res = await adminService.registrations.enroll(tournament.id, { ...data, status: "PENDING" });
          return { res, pendingUntilPaid: true };
        }
        throw err;
      }
    },
    onSuccess: async ({ res, pendingUntilPaid }, { collect: collectNow, data }) => {
      // La lista y las plazas (las páginas ya no lo hacen al cerrar)
      invalidateRegistrations(qc, tournament.id);
      const hasSchedule = (tournament.schedule?.length ?? 0) > 0;
      const regId = res.registration1.id;
      const action = hasSchedule && onEnrolled
        ? { label: "Disponibilidad →", onClick: () => onEnrolled(regId) }
        : undefined;

      if (res.movedToWaitlist) {
        const waitlistText = isRueda
          ? `La rueda está llena o tiene cola: ${data.noPartner ? "el suelto va" : "la pareja va"} a la lista de espera.`
          : "La categoría está llena o tiene cola: la pareja va a la lista de espera.";
        // Lo cobrado a una inscripción en espera no suma en «Cobrado»: no se abre el cobro, se cobra al subir
        toast.warning(collectNow ? `${waitlistText} Se cobrará cuando tenga plaza.` : waitlistText, { action });
      } else {
        const enrolledText = !isRueda ? "Pareja inscrita correctamente."
          : data.noPartner ? "Suelto inscrito en la rueda: se juntará con otro antes de empezar."
          : "Pareja inscrita en la rueda.";
        // Se pidió «Confirmada» y el torneo exige el pago: entró pendiente, y lo sigue si se cierra el cobro sin cobrar
        toast.success(
          pendingUntilPaid ? `${enrolledText} Queda pendiente hasta cobrar: si se cierra el cobro sin cobrar, sigue pendiente.` : enrolledText,
          { action },
        );
      }
      if (!collectNow || res.movedToWaitlist) {
        onClose();
        return;
      }
      // La respuesta del alta es la fila a secas (sin los jugadores ni el precio que enseña el cobro): se
      // pide la lista, la misma que pintan las páginas, y de ella sale la inscripción nueva
      const registrations = await qc.fetchQuery<AdminRegistration[]>({
        queryKey: registrationsQK.list(tournament.id),
        queryFn:  () => adminService.registrations.list(tournament.id),
        staleTime: 0,
      }).catch(() => null);
      const created = registrations?.find((r) => r.id === regId);
      if (created) {
        setToCollect(created);
      } else {
        toast.warning("No se pudo abrir el cobro: cóbrala desde la lista de inscritos.");
        onClose();
      }
    },
    // El interceptor de la API rechaza con Error(mensaje del back)
    onError: (err: Error) => {
      toast.error(err.message || "Error al inscribir la pareja");
    },
  });

  const handleSubmit = () => {
    if (!slot1.player) { toast.error("Selecciona o crea el jugador 1"); return; }
    if (!noPartner && !slot2.player) { toast.error("Selecciona o crea el jugador 2, o marca 'Sin pareja'"); return; }
    if (!categoryId) { toast.error("Elige una categoría"); return; }
    // Se eligió antes de cambiar de categoría: el aviso ya está bajo su ficha, y el back lo rechazaría igual
    if (enrolledIds.has(slot1.player.id) || (!noPartner && slot2.player && enrolledIds.has(slot2.player.id))) {
      toast.error(enrolledText);
      return;
    }

    enrollMut.mutate({
      collect,
      data: {
        categoryId,
        player1Id:  slot1.player.id,
        player2Id:  noPartner ? undefined : slot2.player?.id,
        noPartner:  noPartner || undefined,
        status,
        forceEnroll: forceEnroll || undefined,
        skipPlayerNotices: skipPlayerNotices || undefined,
      },
    });
  };

  // Inscrita: el cobro de siempre (con método, socio de Bizum y caja) sobre la inscripción nueva. Cerrarlo,
  // cobrando o no, cierra también el alta: la inscripción ya está hecha
  if (toCollect) {
    return (
      <PayPairModal
        registration={toCollect}
        tournamentId={tournament.id}
        clubId={tournament.club?.id}
        perPlayer={tournament.kind === "RUEDA"}
        timeZone={tournamentTimeZone(tournament)}
        onClose={onClose}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-card border border-border rounded-xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="min-w-0">
            <h2 className="font-heading text-lg text-foreground">{isRueda ? "Inscribir" : "Inscribir pareja"}</h2>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">{tournament.name}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground">
            <X size={15} />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Warning if tournament not open */}
          {isNotOpen && (
            <div className="flex items-start gap-2 bg-yellow-400/10 border border-yellow-400/30 rounded-md px-3 py-2.5">
              <AlertTriangle size={14} className="text-yellow-400 mt-0.5 shrink-0" />
              <p className="text-xs text-yellow-400">
                {isRueda ? "La rueda está" : "El torneo está"} <strong>«{tournamentStatusLabel(tournament.status, tournament.kind)}»</strong>. La inscripción se creará igualmente.
              </p>
            </div>
          )}

          {/* Category selector: con una sola categoría no se pide */}
          {!singleCategory && (
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">
                Categoría <span aria-hidden="true">*</span>
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
                className="w-full h-9 px-3 rounded-md bg-secondary border border-border text-sm text-foreground outline-none focus:ring-1 focus:ring-[#D4AF37]"
              >
                <option value="">Elige una categoría</option>
                {(tournament.categories ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {categoryLabel(c, "full")}
                    {" "}({c.occupiedCount}/{c.totalSpots} plazas{c.waitlistCount > 0 ? `, ${c.waitlistCount} en espera` : ""})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Player 1 */}
          <PlayerSlotSection
            label="Jugador 1"
            slot={slot1}
            setSlot={setSlot1}
            otherPlayer={slot2.player}
            categoryGender={selectedCategory?.gender}
            customersClubId={customersClubId}
            enrolledIds={enrolledIds}
            enrolledText={enrolledText}
          />

          {/* No partner toggle */}
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={noPartner}
              onChange={(e) => { setNoPartner(e.target.checked); if (e.target.checked) setSlot2(emptySlot()); }}
              className="w-4 h-4 rounded border-border bg-secondary accent-[#D4AF37]"
            />
            <span className="text-sm text-foreground">Sin pareja (inscripción individual)</span>
          </label>

          {/* Player 2 */}
          {!noPartner && (
            <PlayerSlotSection
              label="Jugador 2"
              slot={slot2}
              setSlot={setSlot2}
              otherPlayer={slot1.player}
              categoryGender={selectedCategory?.gender}
              customersClubId={customersClubId}
              enrolledIds={enrolledIds}
              enrolledText={enrolledText}
            />
          )}

          {/* Options */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">
                Estado inicial
              </label>
              <div className="flex rounded-md overflow-hidden border border-border">
                {(["PENDING", "CONFIRMED"] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setStatus(s)}
                    className={`flex-1 py-1.5 text-xs font-medium transition-colors ${
                      status === s
                        ? s === "CONFIRMED"
                          ? "bg-green-400/20 text-green-400"
                          : "bg-yellow-400/20 text-yellow-400"
                        : "bg-secondary text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s === "PENDING" ? "Pendiente" : "Confirmada"}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 cursor-pointer select-none mt-5">
                <input type="checkbox" checked={collect} onChange={(e) => setCollect(e.target.checked)}
                  className="w-4 h-4 rounded border-border bg-secondary accent-[#D4AF37]" />
                <span className="text-sm text-foreground">Cobrar al inscribir</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input type="checkbox" checked={forceEnroll} onChange={(e) => setForceEnroll(e.target.checked)}
                  className="w-4 h-4 rounded border-border bg-secondary accent-[#D4AF37]" />
                <span className="text-sm text-foreground">Forzar (ignorar límite de plazas)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input type="checkbox" checked={skipPlayerNotices} onChange={(e) => setSkipPlayerNotices(e.target.checked)}
                  className="w-4 h-4 rounded border-border bg-secondary accent-[#D4AF37]" />
                <span className="text-sm text-foreground">No avisar a los jugadores</span>
              </label>
            </div>
          </div>

          {/* Spot indicator */}
          {selectedCategory && (
            <p className="text-xs text-muted-foreground">
              Plazas ocupadas: {selectedCategory.occupiedCount} / {selectedCategory.totalSpots}
              {selectedCategory.waitlistCount > 0 && ` (${selectedCategory.waitlistCount} en espera)`}
              {/* Antes del alta, la cola sube a las plazas libres; el alta espera si después no queda plaza o sigue habiendo cola */}
              {selectedCategory.occupiedCount + selectedCategory.waitlistCount >= selectedCategory.totalSpots && !forceEnroll
                ? " — la inscripción irá a lista de espera"
                : ""}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-5 py-4 border-t border-border">
          <button onClick={onClose} className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
            Cancelar
          </button>
          <button
            onClick={handleSubmit}
            disabled={enrollMut.isPending}
            className="flex items-center gap-2 px-5 py-2 rounded-md bg-[#D4AF37] hover:bg-[#C49F2A] disabled:opacity-50 text-[#0C0C0C] text-sm font-semibold transition-colors"
          >
            {enrollMut.isPending ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
            {isRueda ? "Inscribir" : "Inscribir pareja"}
          </button>
        </div>
      </div>
    </div>
  );
}
