import { CustomerDetail } from "@/components/admin/clientes-a/customer-detail";

/**
 * /mi-club/clientes/[id] en el diseño nuevo (R2b E8): la ficha de un cliente del club, con
 * sus datos en un solo formulario, sus bonos, sus deudas y su historial. Es una pantalla
 * solo de club: vive aquí, sin `ui-a`, y no se prerenderiza (el `id` llega en la petición).
 */
export default async function ClienteFichaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CustomerDetail id={id} />;
}
