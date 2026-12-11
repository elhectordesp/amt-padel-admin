"use client";

import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link2, Shuffle, UserPlus } from "lucide-react";
import { toast } from "@/lib/toast";
import { ConfirmModal } from "@/components/admin/confirm-modal";
import { EnrollTeamModal } from "@/components/admin/enroll-team-modal";
import { PaymentTotals } from "@/components/admin/payment-totals";
import PayPairModal from "@/components/admin/pay-pair-modal";
import PaymentModal from "@/components/admin/payment-modal";
import ReplacePartnerModal from "@/components/admin/replace-partner-modal";
import { RuedaCancelledPayments } from "@/components/admin/rueda/rueda-cancelled-payments";
import { RuedaRandomPairsDialog } from "@/components/admin/rueda/rueda-random-pairs-dialog";
import { RuedaRegistrationRow, registrationRowId } from "@/components/admin/rueda/rueda-registration-row";
import { useRuedaSync } from "@/components/admin/rueda/use-rueda-sync";
import { adminService, invalidateRegistrations, registrationsQK, ruedaViewQK } from "@/lib/services/admin";
import { needsForce } from "@/lib/utils/registration-force";
import { type PaymentPlayer } from "@/lib/utils/registration-pairs";
import { cancelledCollected, cancelledWithPayment } from "@/lib/utils/rueda-cancelled";
import { ruedaFrozenNotice } from "@/lib/utils/rueda-ficha";
import { tournamentTimeZone } from "@/lib/utils/time-zone";
import {
  isLiveRegistration,
  joinedMessage,
  pairedRegistrations,
  pendingJoined,
  soloRegistrations,
  waitlistRegistrations,
} from "@/lib/utils/rueda-pairing";
import type { AdminRegistration, RuedaView, Tournament } from "@/types";

interface Props {
  tournament:    Tournament;
  /** La rueda: su fase dice si las inscripciones aún cambian. */
  view:          RuedaView;
  registrations: AdminRegistration[];
  /** Puede cambiar las inscripciones. */
  canEdit:       boolean;
  /** Puede cobrar. */
  canCash:       boolean;
  /** Inscripciones marcadas (las que impiden empezar, venidas de las rondas): se señalan y se lleva la vista a ellas. */
  highlight?:    string[];
}

/** Lo que se pide confirmar antes de hacerlo: separar una pareja o anular una inscripción. */
type Pending =
  | { kind: "split";  reg: AdminRegistration }
  | { kind: "cancel"; reg: AdminRegistration }
  | { kind: "force";  reg: AdminRegistration; status: StatusChange; message: string };

type StatusChange = "CONFIRMED" | "CANCELLED";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Section({ title, hint, actions, children }: { title: string; hint?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5 border-b border-border">
        <div className="min-w-0">
          <h3 className="font-heading text-base text-foreground">{title}</h3>
          {hint && <p className="text-xs text-muted-foreground mt-0.5 max-w-xl">{hint}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

/**
 * Las inscripciones de la rueda: las parejas, los sueltos (que se juntan de
 * dos en dos o al azar) y la lista de espera, aparte. El cobro, el alta y el
 * cambio de compañero son los de torneos; en una rueda el precio es por
 * jugador. Empezada la rueda, las inscripciones ya no cambian: solo se cobra.
 * Lo que escribe en la rueda (juntar, separar) devuelve su vista y con ella se
 * repinta, sin volver a pedirla; si el back responde con un 409, la rueda ya no
 * es la que se ve y se vuelve a pedir.
 */
export function RuedaInscritos({ tournament, view, registrations, canEdit, canCash, highlight = [] }: Props) {
  const qc = useQueryClient();
  const id = tournament.id;
  const sync = useRuedaSync(id);
  const locked = view.phase !== "REGISTRATION";
  // Una rueda cancelada o terminada tampoco cambia sus inscripciones, aunque no hubiera empezado
  const frozen = locked || tournament.status === "CANCELLED" || tournament.status === "FINISHED";
  const frozenNotice = ruedaFrozenNotice(tournament.status, view.phase);

  // Se llega aquí desde lo que impide empezar: la vista va a la primera inscripción señalada
  const firstHighlighted = highlight[0];
  useEffect(() => {
    if (firstHighlighted) document.getElementById(registrationRowId(firstHighlighted))?.scrollIntoView?.({ block: "center" });
  }, [firstHighlighted]);

  const [enrollOpen, setEnrollOpen] = useState(false);
  const [randomOpen, setRandomOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [paymentOf, setPaymentOf] = useState<{ reg: AdminRegistration; player: PaymentPlayer } | null>(null);
  const [payPairOf, setPayPairOf] = useState<AdminRegistration | null>(null);
  const [partnerOf, setPartnerOf] = useState<AdminRegistration | null>(null);

  const pairs    = pairedRegistrations(registrations);
  const solos    = soloRegistrations(registrations);
  const waiting  = waitlistRegistrations(registrations);
  // Anuladas, pero con dinero cobrado: se siguen enseñando y su cobro cuenta en «Cobrado»
  const cancelledPaid = cancelledWithPayment(registrations);
  const live     = registrations.filter(isLiveRegistration);
  const category = tournament.categories[0];
  const mixed    = category?.gender === "MX";
  // Los cobros cuentan las inscripciones con plaza: cada una es «una pareja» para el cálculo (el suelto, con su mitad)
  const totals   = live.map((primary) => ({ status: primary.status, primary }));

  // Lo que escribe en la rueda: su vista repinta la ficha y la lista de cobros se vuelve a pedir
  // (juntar y separar mueven el pago de un jugador de una inscripción a otra). La mutación sigue
  // «en curso» hasta tener la lista nueva: con la de antes, un clic más separaría lo que ya no existe
  const afterWrite = async (next: RuedaView) => {
    qc.setQueryData(ruedaViewQK(id), next);
    await qc.invalidateQueries({ queryKey: registrationsQK.list(id), exact: true });
  };

  const joinMut = useMutation({
    mutationFn: (pairIds: [string, string][]) => adminService.rueda.joinPairs(id, pairIds),
    onSuccess: async (next, pairIds) => {
      await afterWrite(next);
      setPicked([]);
      setRandomOpen(false);
      // El back confirma la pareja solo si lo estaban los dos: si no, el aviso lo dice
      const pending = pendingJoined(next, pairIds);
      const message = joinedMessage(pairIds.length, pending);
      if (pending > 0) toast.warning(message);
      else toast.success(message);
    },
    // El back dice qué pareja falla («Pareja 2: …»): el mensaje, tal cual
    // Con el diálogo abierto el mensaje sale en él, junto a las parejas que hay que retocar
    onError: (err: Error) => {
      sync.failed(err);
      if (!randomOpen) toast.error(err.message || "No se pudo juntar las parejas");
    },
  });

  const splitMut = useMutation({
    mutationFn: (reg: AdminRegistration) => adminService.rueda.splitPair(reg.id),
    onSuccess: async (next, reg) => {
      await afterWrite(next);
      setPending(null);
      toast.success(`Pareja separada: ${reg.user.name} y ${reg.partner?.name ?? "su compañero"} vuelven a estar sueltos`);
    },
    onError: (err: Error) => {
      sync.failed(err);
      setPending(null);
      toast.error(err.message || "No se pudo separar la pareja");
    },
  });

  const statusMut = useMutation({
    mutationFn: ({ reg, status, force }: { reg: AdminRegistration; status: StatusChange; force?: boolean }) =>
      adminService.registrations.bulkStatus([reg.id], status, force),
    onSuccess: (_res, { status }) => {
      invalidateRegistrations(qc, id);
      setPending(null);
      toast.success(status === "CONFIRMED" ? "Inscripción confirmada" : "Inscripción anulada");
    },
    onError: (err: Error, { reg, status, force }) => {
      // Sin plaza libre o con cola por delante, el back pide confirmar: se pregunta y se repite con «force»
      if (needsForce(err) && !force) {
        setPending({ kind: "force", reg, status, message: err.message });
        return;
      }
      sync.failed(err);
      setPending(null);
      toast.error(err.message || "No se pudo cambiar la inscripción");
    },
  });

  // Juntar y separar tocan varias inscripciones: mientras tanto, ninguna fila se mueve
  const writing = joinMut.isPending || splitMut.isPending;
  const busy = (reg: AdminRegistration) => writing || (statusMut.isPending && statusMut.variables?.reg.id === reg.id);

  // Solo se juntan sueltos: el elegido que deja de serlo (otro lo juntó, se anuló o pasó a la espera
  // con la lista que se vuelve a pedir) sale de lo elegido, para que ni se cuente ni se mande
  const soloIds = new Set(solos.map((s) => s.id));
  if (picked.some((regId) => !soloIds.has(regId))) setPicked(picked.filter((regId) => soloIds.has(regId)));

  const toggle = (regId: string) =>
    setPicked((prev) => (prev.includes(regId) ? prev.filter((x) => x !== regId) : [...prev, regId]));
  const joinPicked = () => {
    if (picked.length === 2) joinMut.mutate([[picked[0], picked[1]]]);
  };

  const rowActions = {
    onPay:     (reg: AdminRegistration, player: PaymentPlayer) => setPaymentOf({ reg, player }),
    onPayPair: setPayPairOf,
    onConfirm: (reg: AdminRegistration) => statusMut.mutate({ reg, status: "CONFIRMED" }),
    onCancel:  (reg: AdminRegistration) => setPending({ kind: "cancel", reg }),
    onPartner: setPartnerOf,
    onSplit:   (reg: AdminRegistration) => setPending({ kind: "split", reg }),
  };
  const row = (reg: AdminRegistration, extra: { waitPosition?: number; selectable?: boolean } = {}) => (
    <RuedaRegistrationRow
      key={reg.id}
      reg={reg}
      waitPosition={extra.waitPosition}
      selection={extra.selectable ? { selected: picked.includes(reg.id), onToggle: () => toggle(reg.id) } : undefined}
      highlighted={highlight.includes(reg.id)}
      canEdit={canEdit}
      canCash={canCash}
      locked={frozen}
      busy={busy(reg)}
      {...rowActions}
    />
  );
  const head = (cols: string[]) => (
    <thead>
      <tr className="border-b border-border bg-secondary/50">
        {cols.map((c, i) => (
          <th key={`${c}-${i}`} className="px-5 py-2.5 text-left text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{c}</th>
        ))}
      </tr>
    </thead>
  );
  const empty = (text: string, cols: number) => (
    <tr><td colSpan={cols} className="text-center py-8 text-sm text-muted-foreground">{text}</td></tr>
  );

  const spotsLine = category
    ? `${category.occupiedCount} de ${category.totalSpots} plazas ocupadas (jugadores)`
    : null;
  const canEnroll = canEdit && !frozen;
  const editable = canEdit && !frozen;
  // En una rueda cancelada están anuladas todas (las tablas de parejas y sueltos quedan
  // vacías): lo cobrado va arriba, que es lo que el club tiene que mirar
  const cancelledSection = cancelledPaid.length > 0 && (
    <Section
      title={`Anuladas con cobro (${cancelledPaid.length})`}
      hint="Ya no ocupan plaza, pero pagaron. La rueda no devuelve nada sola: ese dinero sigue en la caja y, si hay que devolverlo, se hace aparte."
    >
      <RuedaCancelledPayments registrations={cancelledPaid} />
    </Section>
  );
  const cancelledFirst = tournament.status === "CANCELLED";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <p className="text-sm text-foreground">
            {plural(pairs.length, "pareja", "parejas")} · {plural(solos.length, "suelto", "sueltos")}
            {waiting.length > 0 && <span className="text-muted-foreground"> · {waiting.length} en espera</span>}
          </p>
          {spotsLine && <p className="text-xs text-muted-foreground">{spotsLine}. Una pareja ocupa dos plazas y un suelto, una.</p>}
          <PaymentTotals pairs={totals} perPlayer cancelledCollected={cancelledCollected(cancelledPaid)} />
        </div>
        {canEnroll && (
          <button
            onClick={() => setEnrollOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#D4AF37] hover:bg-[#c09b2a] text-black text-xs font-semibold transition-colors"
          >
            <UserPlus size={13} /> Inscribir
          </button>
        )}
      </div>

      {frozenNotice && (
        <p className="text-xs text-muted-foreground bg-secondary/60 border border-border rounded-md px-3 py-2">
          {frozenNotice}
        </p>
      )}

      {cancelledFirst && cancelledSection}

      <Section title={`Parejas (${pairs.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full">
            {head(["Pareja", "Estado", "Pago", "Acciones"])}
            <tbody>{pairs.length === 0 ? empty("Aún no hay parejas", 4) : pairs.map((reg) => row(reg))}</tbody>
          </table>
        </div>
      </Section>

      <Section
        title={`Sueltos (${solos.length})`}
        hint="Quien se apunta sin pareja. Se juntan de dos en dos antes de empezar; no se puede empezar con sueltos."
        actions={editable && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={joinPicked}
              disabled={picked.length !== 2 || joinMut.isPending}
              title={picked.length === 2 ? "Juntar los dos elegidos en una pareja" : "Elige dos sueltos para juntarlos"}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-border text-xs font-semibold text-foreground hover:bg-secondary transition-colors disabled:opacity-50"
            >
              <Link2 size={13} /> Juntar{picked.length > 0 ? ` (${picked.length}/2)` : ""}
            </button>
            <button
              onClick={() => { joinMut.reset(); setRandomOpen(true); }}
              disabled={solos.length < 2 || joinMut.isPending}
              title={solos.length < 2 ? "Hacen falta al menos dos sueltos" : "Propone parejas al azar para retocarlas y confirmarlas"}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#D4AF37]/40 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors disabled:opacity-50"
            >
              <Shuffle size={13} /> Emparejar al azar
            </button>
          </div>
        )}
      >
        <div className="overflow-x-auto">
          <table className="w-full">
            {head([...(editable ? [""] : []), "Jugador", "Estado", "Pago", "Acciones"])}
            <tbody>
              {solos.length === 0
                ? empty("No hay sueltos", editable ? 5 : 4)
                : solos.map((reg) => row(reg, { selectable: editable }))}
            </tbody>
          </table>
        </div>
      </Section>

      {waiting.length > 0 && (
        <Section
          title={`Lista de espera (${waiting.length})`}
          hint="No ocupan plaza. Suben solas, por orden, cuando queda sitio para todos sus jugadores."
        >
          <div className="overflow-x-auto">
            <table className="w-full">
              {head(["#", "Jugadores", "Estado", "Pago", "Acciones"])}
              <tbody>{waiting.map((reg, i) => row(reg, { waitPosition: i + 1 }))}</tbody>
            </table>
          </div>
        </Section>
      )}

      {!cancelledFirst && cancelledSection}

      {enrollOpen && <EnrollTeamModal tournament={tournament} onClose={() => setEnrollOpen(false)} />}

      {randomOpen && (
        <RuedaRandomPairsDialog
          solos={solos}
          mixed={mixed}
          saving={joinMut.isPending}
          error={joinMut.error?.message ?? null}
          onConfirm={(pairIds) => joinMut.mutate(pairIds)}
          onClose={() => setRandomOpen(false)}
        />
      )}

      {paymentOf && (
        <PaymentModal
          registration={paymentOf.reg}
          player={paymentOf.player}
          tournamentId={id}
          clubId={tournament.club?.id}
          timeZone={tournamentTimeZone(tournament)}
          onClose={() => setPaymentOf(null)}
        />
      )}
      {payPairOf && (
        <PayPairModal registration={payPairOf} tournamentId={id} clubId={tournament.club?.id} perPlayer timeZone={tournamentTimeZone(tournament)} onClose={() => setPayPairOf(null)} />
      )}
      {partnerOf && <ReplacePartnerModal registration={partnerOf} tournamentId={id} timeZone={tournamentTimeZone(tournament)} onClose={() => setPartnerOf(null)} />}

      <ConfirmModal
        open={pending?.kind === "split"}
        title="Separar la pareja"
        description={pending?.kind === "split"
          ? `${pending.reg.user.name} y ${pending.reg.partner?.name ?? "su compañero"} pasarán a ser dos sueltos, cada uno con su pago, y podrás juntarlos con otros.`
          : ""}
        confirmLabel="Separar"
        focusCancel
        loading={splitMut.isPending}
        onClose={() => setPending(null)}
        onConfirm={() => pending?.kind === "split" && splitMut.mutate(pending.reg)}
      />
      <ConfirmModal
        open={pending?.kind === "cancel"}
        title="Anular la inscripción"
        description={pending?.kind === "cancel"
          ? `¿Anular la inscripción de ${pending.reg.user.name}${pending.reg.partner ? ` y ${pending.reg.partner.name}` : ""}? Dejan de ocupar plaza.`
          : ""}
        confirmLabel="Anular"
        danger
        loading={statusMut.isPending}
        onClose={() => setPending(null)}
        onConfirm={() => pending?.kind === "cancel" && statusMut.mutate({ reg: pending.reg, status: "CANCELLED" })}
      />
      <ConfirmModal
        open={pending?.kind === "force"}
        title="¿Confirmar igualmente?"
        description={pending?.kind === "force" ? pending.message : ""}
        confirmLabel="Confirmar igualmente"
        loading={statusMut.isPending}
        onClose={() => setPending(null)}
        onConfirm={() => pending?.kind === "force" && statusMut.mutate({ reg: pending.reg, status: pending.status, force: true })}
      />
    </div>
  );
}
