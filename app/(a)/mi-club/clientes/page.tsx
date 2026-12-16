import { CustomerList } from "@/components/admin/clientes-a/customer-list";

/**
 * /mi-club/clientes en el diseño nuevo (R2b E5): la lista de los clientes del club, con su
 * alta y su importación. Es una pantalla solo de club: vive aquí, sin `ui-a`, y la ficha
 * (`/mi-club/clientes/[id]`) sigue en `(admin)` hasta R2b E8.
 */
export default function ClientesPage() {
  return <CustomerList />;
}
