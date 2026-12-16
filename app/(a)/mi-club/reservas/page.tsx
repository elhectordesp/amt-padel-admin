import { redirect } from "next/navigation";

/**
 * /mi-club/reservas en el diseño nuevo (R5 E1): ya no hay portada del módulo. Las secciones de las
 * reservas se eligen en la navegación de ajustes de Mi club, y lo que enseñaba la portada (el
 * estado de la activación y la invitación a pedirla) está en «Reservas en la app». Va a la primera
 * sección (Pistas); sin comprobar el rol, como el resto de rutas de ajustes: cada sección dice por
 * sí misma si el rol solo puede leerla.
 */
export default function ReservasIndexPage() {
  redirect("/mi-club/reservas/pistas");
}
