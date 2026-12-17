"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { DEBTS_HREF } from "@/components/admin/cuentas-a/debt-pay-dialog";
import { FeePaymentDialog } from "@/components/admin/escuela-a/fee-payment-dialog";
import { PrivateClassPay } from "@/components/admin/escuela-a/private-class-pay";
import { CancelledPaymentPrompt } from "@/components/admin/inscripciones-a/cancelled-payment-prompt";
import type { Payer } from "@/components/admin/payment/payer-lines";
import { PaymentDialog } from "@/components/admin/payment/payment-dialog";
import type { PaymentResult, PaymentValues } from "@/components/admin/payment/use-payment-form";
import { counterMethods } from "@/components/admin/reservas-a/booking-money";
import { withSaleFormError } from "@/components/admin/sale/sale-model";
import { PersonName } from "@/components/ui/person-name";
import { notifyPaid } from "@/lib/notify-paid";
import { registrationsQK } from "@/lib/services/admin";
import type { DebtItem, DebtPerson } from "@/lib/services/cash";
import { toast } from "@/lib/toast";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { refreshBookingMoney, useBookingPayment } from "@/lib/use-booking-payment";
import { useCancelledPaymentPrompt } from "@/lib/use-cancelled-payment-prompt";
import { useDebtPayment } from "@/lib/use-debt-payment";
import { useSale } from "@/lib/use-sale";
import { useVoucherPayment } from "@/lib/use-voucher-payment";
import { accountsErrorText } from "@/lib/utils/booking-parts";
import { isPaymentConflict } from "@/lib/utils/booking-payment";
import { counterPaymentOf } from "@/lib/utils/club-money-actions";
import { isMoneyConflict } from "@/lib/utils/money-conflict";
import { registrationPaymentErrorKind } from "@/lib/utils/registration-payment";
import {
  PENDING_HREF, bookingPath, feeOfItem, itemSubject, privateClassSubtitle, registrationCollectRequest, sumCents,
  type PendingItem,
} from "./caja-model";

/**
 * Lo que se cobra desde «Sin cobrar»: una línea o todas las deudas del club de
 * una persona («Cobrar deudas»).
 */
export type Paying =
  | ({ kind: "item" } & PendingItem)
  | { kind: "debts"; person: DebtPerson; items: DebtItem[] };

/** Dónde se ve (y se deshace a mano) lo cobrado, para el aviso si el «Deshacer» falla o llega tarde. */
interface DoneWhere {
  href: string;
  hrefLabel: string;
  place: string;
}

const CAJA_WHERE: DoneWhere = { href: PENDING_HREF, hrefLabel: "Abrir la caja", place: "la caja" };

/**
 * Lo que comparten las ventanas de cobro que no son de la escuela: los métodos
 * (hasta saber si el club tiene Cuentas no se ofrece el Bizum: se cobraría sin
 * preguntar a qué móvil llegó) y, con Cuentas, los socios a cuyo móvil llega.
 */
function usePaySetup(clubId: string) {
  const { on, known } = useClubAccounts(clubId);
  const receivers = useBizumReceivers(clubId);
  return { methods: counterMethods(!known || on, receivers), partners: on ? receivers : undefined };
}

/**
 * Un cobro desde la ventana de cobro: si el back dice que no, la ventana lo
 * enseña con el texto en llano de Cuentas. El 409 de las guardas del dinero
 * (otro aparato ya movió lo que se veía) pasa tal cual, con su código: lo
 * atiende `onSubmitError`, que recarga, avisa y cierra, y la ventana no lo pinta.
 */
async function withPayFormError<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (err) {
    if (isMoneyConflict(err)) throw err;
    throw new Error(accountsErrorText(err));
  }
}

/**
 * Lo mismo para el cobro de una inscripción, salvo los errores que `attend` sabe
 * atender (ya pagó en una cancelada, ya cobrado, la pareja cambió): esos pasan
 * tal cual, con su código y sus datos, y la ventana no los pinta.
 */
async function withRegistrationFormError<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (err) {
    if (registrationPaymentErrorKind(err) !== "other") throw err;
    throw new Error(accountsErrorText(err));
  }
}

interface PendingPayProps {
  clubId: string;
  /** «Cobrar bono», «Cobrar deuda», «Cobrar la venta». */
  title: string;
  /** Qué se cobra, debajo del título: «Marta · Bono Bono 10». */
  concept: string;
  /** La única línea: lo que se cobra, entero (id, nombre e importe). */
  payer: { id: string; name: string; amountCents: number };
  /** De qué es el cobro, para el aviso: «Deuda de Ana». */
  subject: string;
  /** El cobro: lo que hace `useVoucherPayment().collect`, `useDebtPayment().pay` o `useSale().collect`. */
  pay: (values: PaymentValues) => Promise<PaymentResult>;
  /** El 409 de las guardas: recarga, avisa y dice `true`. */
  onConflict: (err: unknown) => boolean;
  /** Dónde se deshace a mano si el aviso falla; sin él, el aviso no enlaza a nada. */
  where?: DoneWhere;
  /** Para los errores de la venta, el texto de la tienda en vez del de Cuentas. */
  wrap?: <T>(request: Promise<T>) => Promise<T>;
  onClose: () => void;
}

/**
 * La ventana de cobro de A (`PaymentDialog`) con una sola línea de importe fijo
 * (el back cobra el del bono, el de la venta o el de cada deuda: para cambiarlo
 * se edita antes, no al cobrar), para un bono, una venta o las deudas del club.
 * El método es uno para todo lo que se cobra y, con Cuentas, el Bizum pregunta a
 * qué móvil llegó. Tras cobrar, el aviso trae «Deshacer» si el cobro lo da
 * (`pay` lo devuelve); si otro aparato ya había movido lo que se cobra (409),
 * `onConflict` recarga y avisa con el mensaje del back y la ventana se cierra.
 *
 * **Montarla es abrirla.**
 */
function PendingPayDialog({
  clubId, title, concept, payer, subject, pay, onConflict, where, wrap = withPayFormError, onClose,
}: PendingPayProps) {
  const { methods, partners } = usePaySetup(clubId);
  const payers: Payer[] = [
    { ...payer, display: <PersonName person={{ name: payer.name }} />, selectable: false },
  ];
  return (
    <PaymentDialog
      open
      onClose={onClose}
      title={title}
      concept={concept}
      payers={payers}
      methods={methods}
      bizumPartners={partners}
      subject={subject}
      onSubmit={(values) => wrap(pay(values))}
      onSubmitError={(err) => {
        if (!onConflict(err)) return false;
        onClose();
        return true;
      }}
      onPaid={(outcome) => notifyPaid({ ...outcome, ...where })}
    />
  );
}

interface ItemPayProps {
  clubId: string;
  person: DebtPerson;
  item: DebtItem;
  timeZone: string;
  onClose: () => void;
}

/** Una reserva: se cobra solo si sigue sin cobrar y con el precio que se ve, con el «Deshacer» de ese cobro. */
function BookingPay({ clubId, person, item, onClose }: ItemPayProps) {
  const qc = useQueryClient();
  const payment = useBookingPayment({
    clubId,
    bookingId: item.refId,
    onChanged: () => refreshBookingMoney(qc, item.refId),
  });
  const { methods, partners } = usePaySetup(clubId);
  const payers: Payer[] = [
    {
      id: item.refId,
      name: person.name,
      display: <PersonName person={{ name: person.name }} />,
      amountCents: item.amountCents,
      selectable: false,
    },
  ];

  const submit = async (values: PaymentValues): Promise<PaymentResult> => {
    const { method, bizumPartnerId } = counterPaymentOf(values);
    const [line] = values.lines;
    return withPayFormError(
      payment.collectWithUndo({
        method,
        priceCents: item.amountCents,
        amountCents: line.amountCents,
        ...(bizumPartnerId !== undefined ? { bizumPartnerId } : {}),
      }),
    );
  };

  return (
    <PaymentDialog
      open
      onClose={onClose}
      title="Cobrar reserva"
      concept={`${person.name} · ${item.concept}`}
      payers={payers}
      methods={methods}
      amountsEditable
      bizumPartners={partners}
      subject={itemSubject(item, person.name)}
      onSubmit={submit}
      // El 409 de la guarda de cobro ya ha recargado y avisado (lo hace el hook): solo queda cerrar
      onSubmitError={(err) => {
        if (!isPaymentConflict(err)) return false;
        onClose();
        return true;
      }}
      onPaid={(outcome) =>
        notifyPaid({ ...outcome, href: bookingPath(item.refId), hrefLabel: "Abrir la reserva", place: "la reserva" })
      }
    />
  );
}

/**
 * Un jugador de una inscripción: el importe se puede cambiar (se cobra una
 * parte) y el cobro no se deshace desde el aviso (se corrige desde su fila en
 * Inscripciones). Si el back dice que ese jugador ya pagó en una inscripción
 * cancelada del torneo, la ventana se cierra y el aviso de traspasar o cobrar
 * igualmente, que este componente mantiene montado hasta que se resuelve.
 * Un 409 de las guardas (ya cobrado, la pareja cambió) recarga, avisa y cierra.
 */
function RegistrationPay({ clubId, person, item, timeZone, onClose }: ItemPayProps) {
  const qc = useQueryClient();
  const { methods, partners } = usePaySetup(clubId);
  const cancelledPrompt = useCancelledPaymentPrompt();
  const [closed, setClosed] = useState(false);
  // Cerrada la ventana, el aviso de la cancelada (si lo hubo) sigue hasta resolverse; después, se desmonta
  const finished = closed && !cancelledPrompt.pending;
  useEffect(() => {
    if (finished) onClose();
  }, [finished, onClose]);

  const reload = () => {
    void qc.invalidateQueries({ queryKey: ["club-cash"] });
    void qc.invalidateQueries({ queryKey: registrationsQK.all });
  };
  const payers: Payer[] = [
    {
      id: item.refId,
      name: person.name,
      display: <PersonName person={{ name: person.name }} />,
      amountCents: item.amountCents,
      selectable: false,
    },
  ];

  const submit = async (values: PaymentValues): Promise<PaymentResult> => {
    const { method, bizumPartnerId } = counterPaymentOf(values);
    await withRegistrationFormError(registrationCollectRequest(item, method, values.lines[0].amountCents, bizumPartnerId));
    reload();
    return {};
  };

  const attend = (err: Error, values: PaymentValues): boolean => {
    const { method, bizumPartnerId } = counterPaymentOf(values);
    const amountCents = values.lines[0].amountCents;
    // El cobro traspasado ya deja pagado a ese jugador: no hay nada que repetir
    const transferredDone = () => {
      reload();
      toast.success("Cobro traspasado");
    };
    const handled = cancelledPrompt.onError(err, {
      registrationId: item.refId,
      onTransferred: transferredDone,
      onChargeAnyway: (transferred) => {
        // Si ese lado ya se traspasó, cobrar igualmente reescribiría ese cobro con los datos de hoy
        if (transferred.includes(item.slot ?? "titular")) {
          transferredDone();
          return;
        }
        registrationCollectRequest(item, method, amountCents, bizumPartnerId, true).then(
          () => {
            reload();
            toast.success("Cobrado");
          },
          (e: Error) => toast.error(e.message || "No se pudo cobrar"),
        );
      },
    });
    if (handled) {
      setClosed(true);
      return true;
    }
    // Ya no es lo que se veía (ya cobrado, la pareja cambió): se recarga, se dice y se cierra
    if (isRegistrationConflict(err)) {
      reload();
      toast.error(err.message);
      setClosed(true);
      return true;
    }
    return false;
  };

  return (
    <>
      <PaymentDialog
        open={!closed}
        onClose={() => setClosed(true)}
        title="Cobrar inscripción"
        concept={`${person.name} · ${item.concept}`}
        payers={payers}
        methods={methods}
        amountsEditable
        bizumPartners={partners}
        subject={itemSubject(item, person.name)}
        onSubmit={submit}
        onSubmitError={attend}
        onPaid={notifyPaid}
      />
      <CancelledPaymentPrompt prompt={cancelledPrompt.pending} timeZone={timeZone} onClose={cancelledPrompt.close} />
    </>
  );
}

/** Los 409 de un cobro de inscripción que dicen «esto ya no es lo que veías». */
function isRegistrationConflict(err: unknown): boolean {
  const kind = registrationPaymentErrorKind(err);
  return kind === "alreadyPaid" || kind === "changedMeanwhile" || kind === "paymentConflict";
}

function VoucherPay({ clubId, person, item, onClose }: ItemPayProps) {
  const payment = useVoucherPayment(clubId);
  return (
    <PendingPayDialog
      clubId={clubId}
      title="Cobrar bono"
      concept={`${person.name} · ${item.concept}`}
      payer={{ id: item.refId, name: person.name, amountCents: item.amountCents }}
      subject={itemSubject(item, person.name)}
      pay={(values) => payment.collect({ id: item.refId, priceCents: item.amountCents }, values)}
      onConflict={payment.onConflict}
      where={
        person.customerId
          ? { href: `/mi-club/clientes/${person.customerId}`, hrefLabel: "Abrir la ficha del cliente", place: "la ficha del cliente" }
          : CAJA_WHERE
      }
      onClose={onClose}
    />
  );
}

function SalePay({ clubId, person, item, onClose }: ItemPayProps) {
  const sale = useSale(clubId);
  return (
    <PendingPayDialog
      clubId={clubId}
      title="Cobrar la venta"
      concept={`${person.name} · ${item.concept}`}
      payer={{ id: item.refId, name: person.name, amountCents: item.amountCents }}
      subject={itemSubject(item, person.name)}
      pay={(values) => sale.collect({ id: item.refId, amountCents: item.amountCents }, values)}
      onConflict={sale.onConflict}
      wrap={withSaleFormError}
      onClose={onClose}
    />
  );
}

/** Las deudas del club de una persona, una o todas, de una vez y con un solo método. */
function DebtsPay({ clubId, person, items, onClose }: { clubId: string; person: DebtPerson; items: DebtItem[]; onClose: () => void }) {
  const payment = useDebtPayment(clubId);
  const debts = items.map((i) => ({ id: i.refId, amountCents: i.amountCents }));
  const what = items.length === 1 ? items[0].concept : `${items.length} deudas`;
  return (
    <PendingPayDialog
      clubId={clubId}
      title="Cobrar deuda"
      concept={`${person.name} · ${what}`}
      payer={{ id: "debts", name: person.name, amountCents: sumCents(items) }}
      subject={items.length === 1 ? `Deuda de ${person.name}` : `${items.length} deudas de ${person.name}`}
      pay={(values) => payment.pay(debts, values)}
      onConflict={payment.onConflict}
      where={{ href: DEBTS_HREF, hrefLabel: "Abrir las deudas", place: "la lista de deudas" }}
      onClose={onClose}
    />
  );
}

/**
 * La ventana de cobro de lo que se elige en «Sin cobrar»: cada origen se cobra
 * con su petición y su hook (la reserva, la inscripción, el bono, la venta y las
 * deudas del club con los del dinero común; las cuotas y las clases privadas de
 * la escuela, con sus propias ventanas, que cobran, avisan y recargan la Caja
 * por su cuenta). Se monta al elegir qué cobrar y se desmonta en `onClose`.
 */
export function CajaPayDialog({
  clubId, timeZone, paying, onClose,
}: { clubId: string; timeZone: string; paying: Paying; onClose: () => void }) {
  if (paying.kind === "debts") {
    return <DebtsPay clubId={clubId} person={paying.person} items={paying.items} onClose={onClose} />;
  }
  const { person, item } = paying;
  const props: ItemPayProps = { clubId, person, item, timeZone, onClose };
  switch (item.source) {
    case "BOOKING":
      return <BookingPay {...props} />;
    case "REGISTRATION":
      return <RegistrationPay {...props} />;
    case "VOUCHER":
      return <VoucherPay {...props} />;
    case "SALE":
      return <SalePay {...props} />;
    case "CLUB_DEBT":
      return <DebtsPay clubId={clubId} person={person} items={[item]} onClose={onClose} />;
    case "SCHOOL_FEE": {
      const fee = feeOfItem(person, item, timeZone);
      return fee ? <FeePaymentDialog clubId={clubId} fee={fee} onClose={onClose} /> : null;
    }
    case "PRIVATE_CLASS":
      return item.privateClassId ? (
        <PrivateClassPay
          clubId={clubId}
          classId={item.privateClassId}
          studentId={item.refId}
          studentName={person.name}
          priceCents={item.amountCents}
          subtitle={privateClassSubtitle(item, timeZone)}
          timeZone={timeZone}
          onClose={onClose}
        />
      ) : null;
    case "BOOKING_PART":
      // La parte se cobra en la hoja de su reserva: aquí no hay ventana
      return null;
  }
}
