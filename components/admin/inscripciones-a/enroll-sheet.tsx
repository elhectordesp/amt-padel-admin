"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { focusChoiceCards } from "@/components/ui/choice-cards";
import { Field } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/input";
import { Modal, ModalFooter } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { BizumReceiverPicker } from "@/components/admin/payment/bizum-receiver-picker";
import { PaymentMethodPicker, type PaymentMethod } from "@/components/admin/payment/payment-method-picker";
import type { BizumReceiver } from "@/components/admin/bizum-receiver";
import { CancelledPaymentPrompt } from "@/components/admin/inscripciones-a/cancelled-payment-prompt";
import { EnrollPersonField, optionGender } from "@/components/admin/inscripciones-a/enroll-person-field";
import { categoryLabel } from "@/lib/category-gender";
import { tournamentStatusLabel } from "@/lib/constants";
import { alreadyEnrolledText, enrolledPlayerIds, type EnrollOption } from "@/lib/person-search";
import { adminService, registrationsQK } from "@/lib/services/admin";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { useClubAccess } from "@/lib/use-club-access";
import { useEnrollRegistration } from "@/lib/use-enroll-registration";
import { PAYMENT_METHOD_OPTIONS, eurosToCents, playerShareCents } from "@/lib/utils/payment-methods";
import {
  buildEnrollPayload, defaultEnrollCategoryId, defaultShareText, enrollPaymentValues, waitlistWarning,
} from "@/lib/utils/registration-enroll";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import type { Tournament } from "@/types";

/** Lo que la hoja necesita saber del torneo, la liga o la rueda donde se inscribe. */
export type EnrollTournament = Pick<Tournament, "id" | "name" | "status" | "kind" | "categories" | "schedule" | "timezone" | "club">;

/** Los métodos con los que el club cobra en mano: una inscripción no se apunta a deber ni se paga con bono. */
const METHODS: readonly PaymentMethod[] = PAYMENT_METHOD_OPTIONS.map((o) => o.value);

type Collect = "later" | "now";

const COLLECT_ITEMS = [
  { value: "later", label: "Después" },
  { value: "now", label: "Ahora" },
] as const;

/** Lo que falta o está mal al pulsar «Inscribir», cada cosa junto a su campo. */
interface Errors {
  category?: string;
  player1?: string;
  player2?: string;
  method?: string;
  receiver?: string;
  amounts?: { titular?: string; partner?: string };
}

const AMOUNT_ERROR = "Escribe un importe válido (por ejemplo 12,50)";

const IDS = {
  category: "inscribir-categoria",
  player1: "inscribir-jugador-1",
  player2: "inscribir-jugador-2",
  method: "inscribir-metodo",
  receiver: "inscribir-bizum",
  titular: "inscribir-importe-1",
  partner: "inscribir-importe-2",
};

/**
 * «Inscribir pareja» en A (R3 E2, contrato §E2): hoja inferior en el móvil y
 * panel lateral en el PC (`Modal` `panel`, patrón de «Nueva reserva»).
 *
 * - **Categoría**: la del filtro activo (`initialCategoryId`), la única si solo
 *   hay una; si no, hay que elegirla y no se inscribe sin ella (nunca la primera
 *   «por defecto»: podría estar llena).
 * - **Jugador 1 y 2**: el selector de persona con búsqueda, «Ya inscrito»
 *   desactivado antes de elegir y alta rápida con género obligatorio. «Sin
 *   pareja» (en una rueda, «Suelto») deja la segunda plaza sin rellenar.
 * - **Cobro** «Después / Ahora»: «Ahora» pide el método, el importe de cada
 *   jugador (la mitad del precio, editable) y, con Cuentas, a qué móvil llegó
 *   el Bizum. Inscribir y cobrar son dos llamadas: si falla la segunda, la
 *   inscripción queda hecha y la hoja lo dice, con «Reintentar cobro».
 * - **Categoría llena**: el aviso de la lista de espera sale antes de cobrar.
 * - **Más opciones** (cerrado): inscribir aunque esté llena, no avisar a los
 *   jugadores e inscribir ya confirmada.
 *
 * «Inscribir» siempre está activo: si falta algo, lo dice junto al campo y lleva
 * allí el foco. Quien la monta decide si el rol puede inscribir
 * (`canManageRegistrations`): la hoja no se pinta para Recepción ni Resultados.
 * Se monta al abrirse.
 */
export function EnrollSheet({
  tournament,
  initialCategoryId,
  onClose,
  onEnrolled,
}: {
  tournament: EnrollTournament;
  /** La categoría del filtro activo de la lista, si hay una. */
  initialCategoryId?: string | null;
  onClose: () => void;
  /** Con jornadas, el aviso de «inscrita» lleva «Disponibilidad →» a la inscripción nueva. */
  onEnrolled?: (registrationId: string) => void;
}) {
  const categories = tournament.categories;
  const isRueda = tournament.kind === "RUEDA";
  const clubId = tournament.club?.id ?? null;
  const timeZone = tournamentTimeZone(tournament);
  const { can } = useClubAccess();
  const canCustomers = can("customers", "write");
  const receivers = useBizumReceivers(clubId);

  const [categoryId, setCategoryId] = useState(() => defaultEnrollCategoryId(categories, initialCategoryId));
  const [player1, setPlayer1] = useState<EnrollOption | null>(null);
  const [player2, setPlayer2] = useState<EnrollOption | null>(null);
  const [noPartner, setNoPartner] = useState(false);
  const [collect, setCollect] = useState<Collect>("later");
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [receiver, setReceiver] = useState<BizumReceiver>(undefined);
  // Lo escrito en cada importe; sin tocar, la mitad del precio de la categoría
  const [amountTexts, setAmountTexts] = useState<{ titular?: string; partner?: string }>({});
  const [moreOpen, setMoreOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [forceEnroll, setForceEnroll] = useState(false);
  const [skipPlayerNotices, setSkipPlayerNotices] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  const category = categories.find((c) => c.id === categoryId);
  const single = noPartner;

  const enroll = useEnrollRegistration({ tournament, onDone: onClose, onEnrolled });

  // Quién ya está inscrito en la categoría elegida: la lista que ya cargan las páginas, con su misma clave
  const registrationsQuery = useQuery({
    queryKey: registrationsQK.list(tournament.id),
    queryFn: () => adminService.registrations.list(tournament.id),
  });
  const enrolledIds = useMemo(
    () => enrolledPlayerIds(registrationsQuery.data, categoryId),
    [registrationsQuery.data, categoryId],
  );
  const enrolledScope = useMemo(() => ({ ids: enrolledIds, isRueda }), [enrolledIds, isRueda]);
  const excludeFor1 = useMemo(() => new Set(player2 ? [player2.id] : []), [player2]);
  const excludeFor2 = useMemo(() => new Set(player1 ? [player1.id] : []), [player1]);

  const price = category?.price;
  const shareCents = price === undefined ? undefined : playerShareCents(price);
  // Una categoría gratuita no tiene nada que cobrar al inscribir
  const nothingToCollect = price === 0;
  const collectNow = collect === "now" && !nothingToCollect;
  const asksReceiver = receivers !== undefined;
  const amountText = (side: "titular" | "partner") => amountTexts[side] ?? defaultShareText(category);
  const waitlistNotice = waitlistWarning(category, { isRueda, single, force: forceEnroll });
  const notOpen = !["OPEN", "DRAW", "SCHEDULED"].includes(tournament.status ?? "");
  const noun = isRueda ? "La rueda" : "El torneo";

  const busy = enroll.busy;
  const dirty =
    !!player1 || !!player2 || noPartner || collect === "now" || confirmed || forceEnroll || skipPlayerNotices;
  const submitLabel = collectNow ? "Inscribir y cobrar" : isRueda ? "Inscribir" : "Inscribir pareja";

  const clearError = (key: keyof Errors) => setErrors((prev) => ({ ...prev, [key]: undefined }));

  /** «Inscribir»: si falta algo, el error junto al campo y el foco ahí; si no, inscribe (y cobra). */
  const submit = () => {
    if (busy) return;
    const next: Errors = {};
    if (!categoryId) next.category = "Elige la categoría";
    if (!player1) next.player1 = "Elige al jugador 1";
    else if (player1.kind === "customer") next.player1 = `Da de alta a ${player1.name} como jugador para inscribirlo`;
    else if (enrolledIds.has(player1.id)) next.player1 = alreadyEnrolledText(isRueda);
    if (!noPartner) {
      if (!player2) next.player2 = `Elige al jugador 2 o marca «${isRueda ? "Suelto" : "Sin pareja"}»`;
      else if (player2.kind === "customer") next.player2 = `Da de alta a ${player2.name} como jugador para inscribirlo`;
      else if (enrolledIds.has(player2.id)) next.player2 = alreadyEnrolledText(isRueda);
      else if (player1 && player2.id === player1.id) next.player2 = "Elige a otra persona: es el mismo jugador";
    }
    if (collectNow) {
      if (!method) next.method = "Elige cómo paga";
      else if (method === "BIZUM" && asksReceiver && receiver === undefined) next.receiver = "Elige a qué móvil llegó";
      const bad: NonNullable<Errors["amounts"]> = {};
      if (eurosToCents(amountText("titular")) === null) bad.titular = AMOUNT_ERROR;
      if (!noPartner && eurosToCents(amountText("partner")) === null) bad.partner = AMOUNT_ERROR;
      if (bad.titular || bad.partner) next.amounts = bad;
    }
    setErrors(next);

    if (next.category) return document.getElementById(IDS.category)?.focus();
    if (next.player1) return document.getElementById(IDS.player1)?.focus();
    if (next.player2) return document.getElementById(IDS.player2)?.focus();
    if (next.amounts?.titular) return document.getElementById(IDS.titular)?.focus();
    if (next.amounts?.partner) return document.getElementById(IDS.partner)?.focus();
    if (next.method) return focusChoiceCards(IDS.method);
    if (next.receiver) return focusChoiceCards(IDS.receiver);
    if (!player1 || (!noPartner && !player2) || !categoryId) return;

    const payload = buildEnrollPayload({
      categoryId,
      player1Id: player1.id,
      player2Id: noPartner ? null : (player2?.id ?? null),
      confirmed,
      forceEnroll,
      skipPlayerNotices,
    });
    const values =
      collectNow && method
        ? enrollPaymentValues({
            method,
            receiverId: method === "BIZUM" && asksReceiver ? receiver : undefined,
            amounts: { titular: amountText("titular"), partner: noPartner ? null : amountText("partner") },
            shareCents,
          })
        : null;
    void enroll.submit({ payload, ...(values ? { collect: values } : {}) });
  };

  const prompt = (
    <CancelledPaymentPrompt prompt={enroll.cancelledPrompt.pending} timeZone={timeZone} onClose={enroll.cancelledPrompt.close} />
  );

  // La inscripción ya está hecha y el cobro no salió: se dice, y se reintenta o se cierra
  if (enroll.failure) {
    const title = `${single ? "Suelto inscrito" : "Pareja inscrita"}. No se ha podido cobrar`;
    return (
      <>
        <Modal
          open
          onOpenChange={(open) => {
            if (!open) onClose();
          }}
          title={title}
          description="La inscripción está hecha: solo falta el cobro."
          variant="panel"
          busy={busy}
          footer={
            <ModalFooter
              secondary={
                <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
                  Cerrar
                </Button>
              }
              primary={
                <Button size="md" loading={busy} loadingLabel="Cobrando…" onClick={() => void enroll.retryCollect()}>
                  Reintentar cobro
                </Button>
              }
            />
          }
        >
          <Banner tone="warning" blocking>
            {enroll.failure.message}
          </Banner>
          <p className="text-sm text-muted-foreground">
            También puedes cerrar y cobrarla después desde su fila de la lista: «Cobrar a…».
          </p>
        </Modal>
        {prompt}
      </>
    );
  }

  return (
    <>
      <Modal
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={isRueda ? "Inscribir" : "Inscribir pareja"}
        description={tournament.name}
        variant="panel"
        busy={busy}
        dirty={dirty}
        footer={
          <ModalFooter
            secondary={
              <Button variant="secondary" size="md" onClick={onClose} disabled={busy}>
                Cancelar
              </Button>
            }
            primary={
              <Button size="md" loading={busy} loadingLabel={collectNow ? "Inscribiendo y cobrando…" : "Inscribiendo…"} onClick={submit}>
                {submitLabel}
              </Button>
            }
          />
        }
      >
        <form
          noValidate
          aria-busy={busy || undefined}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-5"
        >
          {notOpen && (
            <Banner tone="warning">
              {noun} está «{tournamentStatusLabel(tournament.status, tournament.kind)}». La inscripción se creará igualmente.
            </Banner>
          )}

          {categories.length > 1 ? (
            <Field label="Categoría" id={IDS.category} error={errors.category}>
              <Select
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  clearError("category");
                }}
                placeholder="Elige una categoría"
                options={categories.map((c) => ({
                  value: c.id,
                  label: `${categoryLabel(c, "full")} (${c.occupiedCount}/${c.totalSpots} plazas${c.waitlistCount > 0 ? `, ${c.waitlistCount} en espera` : ""})`,
                }))}
              />
            </Field>
          ) : (
            category && (
              <p className="text-sm">
                <span className="font-medium">Categoría: </span>
                {categoryLabel(category, "full")}{" "}
                <span className="text-muted-foreground">
                  ({category.occupiedCount}/{category.totalSpots} plazas{category.waitlistCount > 0 ? `, ${category.waitlistCount} en espera` : ""})
                </span>
              </p>
            )
          )}

          <EnrollPersonField
            id={IDS.player1}
            label="Jugador 1"
            required
            value={player1}
            onChange={(next) => {
              setPlayer1(next);
              clearError("player1");
            }}
            error={errors.player1}
            clubId={clubId}
            canCustomers={canCustomers}
            categoryGender={category?.gender}
            otherGender={optionGender(player2)}
            enrolled={enrolledScope}
            excludeIds={excludeFor1}
            goal="enroll"
          />

          <Checkbox
            label={isRueda ? "Suelto (sin pareja)" : "Sin pareja (inscripción individual)"}
            checked={noPartner}
            onCheckedChange={(on) => {
              setNoPartner(on);
              if (on) {
                setPlayer2(null);
                setErrors((prev) => ({ ...prev, player2: undefined, amounts: { ...prev.amounts, partner: undefined } }));
              }
            }}
          />

          {!noPartner && (
            <EnrollPersonField
              id={IDS.player2}
              label="Jugador 2"
              required
              value={player2}
              onChange={(next) => {
                setPlayer2(next);
                clearError("player2");
              }}
              error={errors.player2}
              clubId={clubId}
              canCustomers={canCustomers}
              categoryGender={category?.gender}
              otherGender={optionGender(player1)}
              enrolled={enrolledScope}
              excludeIds={excludeFor2}
              goal="enroll"
            />
          )}

          {waitlistNotice && <Banner tone="warning">{waitlistNotice}</Banner>}

          {nothingToCollect ? (
            <p className="text-sm text-muted-foreground">Esta categoría no tiene precio: no hay nada que cobrar al inscribir.</p>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Cobro</p>
                <Segmented<Collect>
                  label="Cobro de la inscripción"
                  value={collect}
                  onValueChange={(next) => {
                    setCollect(next);
                    setErrors((prev) => ({ ...prev, method: undefined, receiver: undefined, amounts: undefined }));
                  }}
                  items={COLLECT_ITEMS}
                />
              </div>
              {collectNow && (
                <>
                  <PaymentMethodPicker
                    id={IDS.method}
                    methods={METHODS}
                    value={method}
                    onValueChange={(next) => {
                      setMethod(next);
                      clearError("method");
                    }}
                    error={errors.method}
                  />
                  {method === "BIZUM" && receivers && (
                    <BizumReceiverPicker
                      id={IDS.receiver}
                      partners={receivers}
                      value={receiver}
                      onValueChange={(next) => {
                        setReceiver(next);
                        clearError("receiver");
                      }}
                      error={errors.receiver}
                    />
                  )}
                  <div className={noPartner ? undefined : "grid grid-cols-2 gap-3"}>
                    <Field label={`Importe de ${player1?.name ?? "jugador 1"}`} id={IDS.titular} error={errors.amounts?.titular}>
                      <MoneyInput
                        value={amountText("titular")}
                        onValueChange={(text) => {
                          setAmountTexts((prev) => ({ ...prev, titular: text }));
                          setErrors((prev) => ({ ...prev, amounts: { ...prev.amounts, titular: undefined } }));
                        }}
                      />
                    </Field>
                    {!noPartner && (
                      <Field label={`Importe de ${player2?.name ?? "jugador 2"}`} id={IDS.partner} error={errors.amounts?.partner}>
                        <MoneyInput
                          value={amountText("partner")}
                          onValueChange={(text) => {
                            setAmountTexts((prev) => ({ ...prev, partner: text }));
                            setErrors((prev) => ({ ...prev, amounts: { ...prev.amounts, partner: undefined } }));
                          }}
                        />
                      </Field>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="space-y-2">
            <button
              type="button"
              aria-expanded={moreOpen}
              aria-controls="inscribir-mas-opciones"
              onClick={() => setMoreOpen((open) => !open)}
              className="inline-flex min-h-(--target-min) items-center gap-1.5 text-sm font-medium text-foreground"
            >
              <ChevronDown aria-hidden className={`size-4 transition-transform ${moreOpen ? "rotate-180" : ""}`} />
              Más opciones
            </button>
            <div id="inscribir-mas-opciones" hidden={!moreOpen} className="space-y-1">
              <Checkbox
                label={`Inscribir aunque ${isRueda ? "la rueda" : "la categoría"} esté llena`}
                checked={forceEnroll}
                onCheckedChange={setForceEnroll}
              />
              <Checkbox label="No avisar a los jugadores" checked={skipPlayerNotices} onCheckedChange={setSkipPlayerNotices} />
              <Checkbox label="Inscribir ya confirmada" checked={confirmed} onCheckedChange={setConfirmed} />
            </div>
          </div>

          {enroll.enrollError && <Banner tone="danger">{enroll.enrollError}</Banner>}
        </form>
      </Modal>
      {prompt}
    </>
  );
}
