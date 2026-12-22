"use client";

import { counterMethods } from "@/components/admin/reservas-a/booking-money";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { useSchoolPayment } from "@/lib/use-school-payment";
import { isNothingPending, isSchoolMoneyConflict, schoolMoneyErrorText } from "@/lib/utils/school-fee-actions";

/**
 * Lo que comparten las cuatro ventanas de cobro de la escuela (una cuota, un
 * alumno, todo lo pendiente del mes y una clase privada): el hook del dinero, y
 * los métodos y el receptor del Bizum según el módulo Cuentas. Con Cuentas, el
 * Bizum pregunta a qué móvil llegó y no se ofrece hasta tener los socios; sin
 * Cuentas no se pregunta y se ofrece siempre.
 */
export function useSchoolPaySetup(clubId: string) {
  const payment = useSchoolPayment(clubId);
  const { on, known } = useClubAccounts(clubId);
  const receivers = useBizumReceivers(clubId);
  return {
    payment,
    /** Con Cuentas, los socios activos (a quién llega un Bizum); sin Cuentas, `undefined`. */
    partners: on ? receivers : undefined,
    // Hasta saber si el club tiene Cuentas no se ofrece el Bizum: se cobraría sin preguntar a qué móvil llegó
    methods: counterMethods(!known || on, receivers),
  };
}

/**
 * Un cobro desde la ventana de cobro: si el back dice que no, la ventana lo
 * enseña con el texto en llano. El 409 (la cuota ya cobrada o anulada, la clase
 * ya pagada) y el 400 de «ya no queda nada pendiente» pasan tal cual, con su
 * código: los atiende `onSubmitError`, que recarga, avisa y cierra, y la ventana
 * no los pinta.
 */
export async function withSchoolFormError<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (err) {
    if (isSchoolMoneyConflict(err) || isNothingPending(err)) throw err;
    throw new Error(schoolMoneyErrorText(err));
  }
}
