/**
 * Los clientes del club que ya podrían ser la persona que se va a dar de alta
 * (R2b E1p). El back no lo comprueba para los clientes sin cuenta
 * (`club-customers.service.ts:388-402`), así que este aviso, antes de crear, es
 * la única barrera contra los duplicados. Lo usan el alta del selector de
 * persona (`findPossibleDuplicates`) y el diálogo de «Nuevo cliente»
 * (`findDuplicateCustomers` y `findCustomersWithSameName`).
 *
 * Buscan también entre los clientes de baja (archivados): el servidor, sin
 * `archived`, solo da los activos (`club-customers.service.ts:180-182`), y quien
 * se dio de baja y vuelve es la misma persona. Se marcan «De baja» donde se pintan.
 */
import { clubCustomersService, type ClubCustomer } from "@/lib/services/club-customers";
import { foldText } from "@/lib/utils/search";

const digits = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/** Los clientes que casan con `q`, los activos y los de baja. Si falla una de las dos búsquedas, falla esta. */
async function searchWithArchived(clubId: string, q: string): Promise<ClubCustomer[]> {
  const [active, archived] = await Promise.all([
    clubCustomersService.list(clubId, { q, pageSize: 20 }),
    clubCustomersService.list(clubId, { q, pageSize: 20, archived: "true" }),
  ]);
  const found = new Map<string, ClubCustomer>();
  for (const c of [...(active?.items ?? []), ...(archived?.items ?? [])]) found.set(c.id, c);
  return [...found.values()];
}

/** Quien del club ya tiene ese teléfono o email (el servidor busca por texto; aquí se afina). */
export async function findDuplicateCustomers(
  clubId: string,
  phone: string,
  email: string,
): Promise<ClubCustomer[]> {
  const terms = [phone.trim(), email.trim()].filter((t) => t.length > 0);
  const found = new Map<string, ClubCustomer>();
  for (const q of terms) {
    for (const c of await searchWithArchived(clubId, q)) {
      const samePhone = digits(phone).length > 0 && digits(c.phone) === digits(phone);
      const sameEmail = email.trim() !== "" && (c.email ?? "").toLowerCase() === email.trim().toLowerCase();
      if (samePhone || sameEmail) found.set(c.id, c);
    }
  }
  return [...found.values()];
}

/**
 * Quien del club se llama igual, sin mirar tildes, mayúsculas ni espacios de
 * sobra: el aviso del alta sin teléfono ni email, donde el nombre es lo único
 * que identifica a la persona.
 */
export async function findCustomersWithSameName(clubId: string, name: string): Promise<ClubCustomer[]> {
  const wanted = foldText(name);
  if (!wanted) return [];
  return (await searchWithArchived(clubId, wanted)).filter((c) => foldText(c.name) === wanted);
}

/**
 * Lo que se sabe de quien se va a dar de alta: con el nombre y, si lo hay, el
 * teléfono se buscan los parecidos.
 */
export interface PossibleDuplicateDraft {
  name: string;
  phone?: string | null;
}

/**
 * Los clientes del club que podrían ser la misma persona: la unión de los que
 * se llaman igual (nombre normalizado) y los que tienen el mismo teléfono (por
 * cifras), sin repetir a nadie. Sin nombre ni teléfono, ninguno. Si una de las
 * dos búsquedas falla, falla esta: no se da por bueno un alta sin comprobar.
 */
export async function findPossibleDuplicates(
  clubId: string,
  { name, phone }: PossibleDuplicateDraft,
): Promise<ClubCustomer[]> {
  const [sameName, samePhone] = await Promise.all([
    findCustomersWithSameName(clubId, name),
    digits(phone).length > 0 ? findDuplicateCustomers(clubId, phone ?? "", "") : Promise.resolve([]),
  ]);
  const found = new Map<string, ClubCustomer>();
  for (const c of [...sameName, ...samePhone]) found.set(c.id, c);
  return [...found.values()];
}
