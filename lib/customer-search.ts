/**
 * El adaptador de clientes del selector de persona (R2b E1p, spec §4.17): lo
 * que el selector no sabe de dónde sale. Busca en los clientes del club, los da
 * de alta y avisa de los duplicados; el selector solo recibe estas funciones.
 *
 * El back busca por nombre y email sin tildes y por teléfono, por cifras desde 3
 * (`club-customers.service.ts:196-217`). Sin `archived` solo salen los
 * clientes en activo (`:180-182`), como el selector de reservas de hoy.
 */
import type { PickerPerson, QuickCreate, QuickCreateDraft } from "@/components/admin/person-picker";
import { findPossibleDuplicates } from "@/lib/customer-duplicates";
import { customerPerson } from "@/lib/person";
import { clubCustomersService, type ClubCustomer } from "@/lib/services/club-customers";

/** Los resultados que se enseñan: como el selector de reservas de hoy. */
export const CUSTOMER_SEARCH_LIMIT = 6;

/** Un cliente del club como opción del selector; lleva la ficha entera para quien elige. */
export interface CustomerOption extends PickerPerson {
  kind: "customer";
  customer: ClubCustomer;
}

/** Un cliente del club como opción del selector. */
export function customerOption(customer: ClubCustomer): CustomerOption {
  return { ...customerPerson(customer), customer };
}

/** Busca a los clientes del club por nombre, email o teléfono. */
export async function searchClubCustomers(clubId: string, q: string): Promise<CustomerOption[]> {
  const page = await clubCustomersService.list(clubId, { q, pageSize: CUSTOMER_SEARCH_LIMIT });
  return (page?.items ?? []).map(customerOption);
}

/** Da de alta a un cliente solo con lo que se sabe: el nombre y, si lo hay, el teléfono y la fecha de nacimiento. */
export async function createCustomerQuick(clubId: string, draft: QuickCreateDraft): Promise<CustomerOption> {
  const created = await clubCustomersService.create(clubId, {
    name: draft.name.trim(),
    ...(draft.phone?.trim() ? { phone: draft.phone.trim() } : {}),
    ...(draft.birthDate ? { birthDate: draft.birthDate } : {}),
  });
  return customerOption(created);
}

/**
 * Los clientes que podrían ser ya la persona que se da de alta. Uno de baja se
 * enseña, para no darle de alta otra vez, pero no se elige: la búsqueda no los
 * ofrece y una reserva fija lo rechaza; primero se reactiva en su ficha.
 */
export async function findCustomerDuplicates(clubId: string, draft: QuickCreateDraft): Promise<CustomerOption[]> {
  const found = await findPossibleDuplicates(clubId, draft);
  return found.map((customer) => {
    const option = customerOption(customer);
    return option.inactive ? { ...option, disabledReason: "Está de baja: reactívalo desde su ficha" } : option;
  });
}

/** El `quickCreate` del selector para clientes del club: el alta y el aviso de duplicados. */
export function customerQuickCreate(
  clubId: string,
  fields: QuickCreate<CustomerOption>["fields"] = ["phone"],
): QuickCreate<CustomerOption> {
  return {
    fields,
    onCreate: (draft) => createCustomerQuick(clubId, draft),
    findDuplicates: (draft) => findCustomerDuplicates(clubId, draft),
  };
}
