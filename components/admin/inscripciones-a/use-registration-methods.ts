"use client";

import { canCharge, counterMethods } from "@/components/admin/reservas-a/booking-money";
import { useClubAccounts } from "@/lib/use-accounts-enabled";
import { useBizumReceivers } from "@/lib/use-bizum-receivers";
import { useClubAccess } from "@/lib/use-club-access";

/**
 * Los métodos con los que se cobra una inscripción y, con Cuentas, los socios a
 * cuyo móvil llega un Bizum: lo que comparten «Inscribir pareja», «Cobrar pareja»
 * y «Corregir cobro». Con Cuentas, el Bizum pregunta a qué móvil llegó y no se
 * ofrece hasta tener los socios: se apuntaría sin receptor y el back lo asignaría
 * al teléfono del club. Eso incluye mientras llegan, mientras no se sabe si el club
 * tiene Cuentas y a quien no puede pedirlos (Torneos: el back le responde 403, y
 * no se piden). Sin Cuentas no se pregunta y se ofrece siempre, y un torneo sin club
 * (el circuito) no tiene Cuentas.
 */
export function useRegistrationMethods(clubId: string | null) {
  const { can, known } = useClubAccess();
  const accounts = useClubAccounts(clubId);
  const receivers = useBizumReceivers(known && canCharge(can) ? clubId : null);
  return {
    methods: counterMethods(clubId !== null && (!accounts.known || accounts.on), receivers),
    /** Con Cuentas y ya cargados, los socios activos; si no, `undefined` y el Bizum no pregunta. */
    receivers,
  };
}
