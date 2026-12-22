/**
 * «Inscribir pareja» en A (R3 E2, contrato §E2): categoría sin valor por defecto
 * engañoso, los dos jugadores con el selector de persona («Ya inscrito» antes de
 * elegir), «Sin pareja», cobro «Después / Ahora» con el método y el importe de
 * cada uno, el aviso de la lista de espera antes de cobrar, «Más opciones»
 * cerrado y, si falla el cobro, «Pareja inscrita. No se ha podido cobrar» con
 * «Reintentar cobro». «Inscribir» siempre activo: lo que falta, junto al campo.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

const registrations = vi.hoisted(() => ({ list: vi.fn(), enroll: vi.fn(), payPair: vi.fn(), transferPayment: vi.fn() }));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations, players: { create: vi.fn() } },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
const search = vi.hoisted(() => vi.fn());
vi.mock("@/lib/person-search", async (orig) => ({ ...(await orig<typeof import("@/lib/person-search")>()), searchPeopleForEnrollment: search }));
const access = vi.hoisted(() => ({ can: (() => true) as (area: string, level?: string) => boolean }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: access.can, known: true }) }));
const receivers = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => receivers.value }));
// Lo que se sabe del módulo Cuentas del club: encendido o no, y si ya ha llegado
const club = vi.hoisted(() => ({ value: { on: false, known: true } }));
vi.mock("@/lib/use-accounts-enabled", async (orig) => ({
  ...(await orig<typeof import("@/lib/use-accounts-enabled")>()),
  useClubAccounts: () => club.value,
}));

import { EnrollSheet, type EnrollTournament } from "@/components/admin/inscripciones-a/enroll-sheet";
import type { EnrollOption } from "@/lib/person-search";
import { toast } from "@/lib/toast";
import type { Player, TournamentCategory } from "@/types";
import { PARTNER_ID, TITULAR_ID, registrationFor } from "../../golden/registration-money-rows";
import { renderA } from "./render-a";

const CATEGORIES = [
  { id: "cat-1", gender: "F", level: "3a", price: 30, totalSpots: 8, occupiedCount: 3, waitlistCount: 0 },
  { id: "cat-2", gender: "M", level: "2a", price: 20, totalSpots: 8, occupiedCount: 8, waitlistCount: 0 },
] as unknown as TournamentCategory[];

function tournament(over: Partial<EnrollTournament> = {}): EnrollTournament {
  return {
    id: "t1", name: "Open de Navidad", status: "OPEN", kind: "TOURNAMENT", categories: CATEGORIES, schedule: [],
    timezone: "Europe/Madrid", club: { id: "c1" }, ...over,
  } as unknown as EnrollTournament;
}

const option = (id: string, name: string, gender: "M" | "F" = "F"): EnrollOption =>
  ({ kind: "player", hasApp: true, id, name, phone: null, email: null, player: { id, name, gender, hasGender: true } as Player }) as EnrollOption;
const PEOPLE = [option(TITULAR_ID, "Ana López"), option(PARTNER_ID, "Bea Ruiz")];

function show(t: EnrollTournament = tournament(), props: { initialCategoryId?: string | null } = { initialCategoryId: "cat-1" }) {
  const onClose = vi.fn();
  const onEnrolled = vi.fn();
  const view = renderA(<EnrollSheet tournament={t} {...props} onClose={onClose} onEnrolled={onEnrolled} />);
  return { ...view, onClose, onEnrolled };
}
/** «Cerrar» del pie: la X del encabezado lleva el mismo nombre y va antes en el DOM. */
const footerClose = (d: HTMLElement) => within(d).getAllByRole("button", { name: "Cerrar" }).at(-1)!;
const sheet = (name = "Inscribir pareja") => screen.findByRole("dialog", { name });
type User = ReturnType<typeof renderA>["user"];

async function pick(user: User, d: HTMLElement, label: RegExp, typed: string, name: RegExp) {
  await user.type(within(d).getByRole("combobox", { name: label }), typed);
  await user.click(await screen.findByRole("option", { name }));
}
async function pickPair(user: User, d: HTMLElement) {
  await pick(user, d, /Jugador 1/, "an", /Ana López/);
  await pick(user, d, /Jugador 2/, "be", /Bea Ruiz/);
}

const ENROLLED = (status: "PENDING" | "WAITLIST" | "CONFIRMED" = "PENDING", moved = false, solo = false) => ({
  registration1: registrationFor({ status, paid: "none", solo }), registration2: null, status, movedToWaitlist: moved,
});

beforeEach(() => {
  vi.clearAllMocks();
  access.can = () => true;
  receivers.value = undefined;
  club.value = { on: false, known: true };
  search.mockImplementation(async ({ q, excludeIds }: { q: string; excludeIds?: Set<string> }) =>
    PEOPLE.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) && !excludeIds?.has(p.id)),
  );
  registrations.list.mockResolvedValue([]);
  registrations.enroll.mockResolvedValue(ENROLLED());
  registrations.payPair.mockResolvedValue({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
});

describe("la categoría", () => {
  it("con la del filtro activo se abre en ella; con varias y sin filtro, ninguna elegida y no se puede inscribir sin elegirla", async () => {
    const first = show(tournament(), { initialCategoryId: "cat-2" });
    expect(within(await sheet()).getByRole("combobox", { name: "Categoría" })).toHaveValue("cat-2");
    first.unmount();

    const second = show(tournament(), { initialCategoryId: null });
    const d = await sheet();
    expect(within(d).getByRole("combobox", { name: "Categoría" })).toHaveValue("");
    await second.user.click(within(d).getByRole("button", { name: "Inscribir pareja" }));
    expect(await within(d).findByText("Elige la categoría")).toBeInTheDocument();
    expect(registrations.enroll).not.toHaveBeenCalled();
  });

  it("con una sola categoría no hay que elegir: se dice cuál es", async () => {
    show(tournament({ categories: [CATEGORIES[0]] }), { initialCategoryId: null });
    const d = await sheet();
    expect(within(d).queryByRole("combobox", { name: "Categoría" })).not.toBeInTheDocument();
    expect(d).toHaveTextContent("Categoría: Femenina · 3ª (3/8 plazas)");
  });

  it("las opciones llevan las plazas y la cola de cada categoría", async () => {
    show(tournament(), { initialCategoryId: null });
    const d = await sheet();
    const labels = within(within(d).getByRole("combobox", { name: "Categoría" })).getAllByRole("option").map((o) => o.textContent);
    expect(labels).toEqual(["Elige una categoría", "Femenina · 3ª (3/8 plazas)", "Masculina · 2ª (8/8 plazas)"]);
  });

  it("un torneo que no está abierto lo avisa, pero deja inscribir", async () => {
    show(tournament({ status: "DRAFT" }));
    expect(await sheet()).toHaveTextContent("El torneo está «Borrador». La inscripción se creará igualmente.");
  });
});

describe("inscribir sin cobrar", () => {
  it("categoría, jugador 1, jugador 2 e «Inscribir pareja»: una llamada, sin `paid`, y cierra", async () => {
    const { user, onClose } = show();
    const d = await sheet();
    await pickPair(user, d);
    await user.click(within(d).getByRole("button", { name: "Inscribir pareja" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.enroll).toHaveBeenCalledTimes(1);
    expect(registrations.enroll).toHaveBeenCalledWith("t1", { categoryId: "cat-1", player1Id: TITULAR_ID, player2Id: PARTNER_ID, status: "PENDING" });
    expect(registrations.payPair).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Pareja inscrita correctamente.", undefined);
  });

  it("el buscador recibe la regla de género de la categoría, quién ya está inscrito y que el compañero no es el mismo jugador", async () => {
    registrations.list.mockResolvedValue([{ ...registrationFor({ status: "CONFIRMED", paid: "none" }), userId: "u-ya", partnerId: "u-ya2" }]);
    const { user } = show();
    const d = await sheet();
    await waitFor(() => expect(registrations.list).toHaveBeenCalled());
    await pick(user, d, /Jugador 1/, "an", /Ana López/);
    await user.type(within(d).getByRole("combobox", { name: /Jugador 2/ }), "be");
    await screen.findByRole("option", { name: /Bea Ruiz/ });

    const second = search.mock.calls.at(-1)![0];
    expect(second.genders).toEqual(["F"]);
    expect([...second.excludeIds]).toEqual([TITULAR_ID]);
    expect([...second.enrolled.ids].sort()).toEqual(["u-ya", "u-ya2"]);
    expect(second.canCustomers).toBe(true);
    expect(second.clubId).toBe("c1");
  });

  it("sin los jugadores lo dice junto a cada campo y no inscribe", async () => {
    const { user } = show();
    const d = await sheet();
    await user.click(within(d).getByRole("button", { name: "Inscribir pareja" }));
    expect(await within(d).findByText("Elige al jugador 1")).toBeInTheDocument();
    expect(within(d).getByText("Elige al jugador 2 o marca «Sin pareja»")).toBeInTheDocument();
    expect(registrations.enroll).not.toHaveBeenCalled();
  });

  it("«Sin pareja» deja la inscripción individual: `noPartner` y sin jugador 2", async () => {
    const { user, onClose } = show();
    const d = await sheet();
    await pick(user, d, /Jugador 1/, "an", /Ana López/);
    await user.click(within(d).getByRole("checkbox", { name: "Sin pareja (inscripción individual)" }));
    expect(within(d).queryByRole("combobox", { name: /Jugador 2/ })).not.toBeInTheDocument();
    await user.click(within(d).getByRole("button", { name: "Inscribir pareja" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.enroll.mock.calls[0][1]).toEqual({ categoryId: "cat-1", player1Id: TITULAR_ID, noPartner: true, status: "PENDING" });
  });

  it("en una rueda se llama «Inscribir» y el compañero que falta es un «Suelto»", async () => {
    registrations.enroll.mockResolvedValue(ENROLLED("PENDING", false, true));
    const { user, onClose } = show(tournament({ kind: "RUEDA", categories: [CATEGORIES[0]] }), {});
    const d = await sheet("Inscribir");
    await pick(user, d, /Jugador 1/, "an", /Ana López/);
    await user.click(within(d).getByRole("checkbox", { name: "Suelto (sin pareja)" }));
    await user.click(within(d).getByRole("button", { name: "Inscribir" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Suelto inscrito en la rueda: se juntará con otro antes de empezar.", undefined);
  });

  it("si el back rechaza el alta, el motivo queda en la hoja y no se cobra ni se cierra", async () => {
    registrations.enroll.mockRejectedValue(new Error("Esta pareja ya está inscrita"));
    const { user, onClose } = show();
    const d = await sheet();
    await pickPair(user, d);
    await user.click(within(d).getByRole("button", { name: "Inscribir pareja" }));

    expect(await within(d).findByText("Esta pareja ya está inscrita")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(registrations.payPair).not.toHaveBeenCalled();
  });
});

describe("más opciones", () => {
  it("está cerrado; abierto ofrece forzar, no avisar e inscribir ya confirmada, y las banderas viajan en el alta", async () => {
    const { user, onClose } = show();
    const d = await sheet();
    expect(within(d).queryByRole("checkbox", { name: "No avisar a los jugadores" })).not.toBeInTheDocument();
    await user.click(within(d).getByRole("button", { name: "Más opciones" }));
    await user.click(within(d).getByRole("checkbox", { name: "No avisar a los jugadores" }));
    await user.click(within(d).getByRole("checkbox", { name: "Inscribir aunque la categoría esté llena" }));
    await user.click(within(d).getByRole("checkbox", { name: "Inscribir ya confirmada" }));
    await pickPair(user, d);
    await user.click(within(d).getByRole("button", { name: "Inscribir pareja" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.enroll.mock.calls[0][1]).toEqual({
      categoryId: "cat-1", player1Id: TITULAR_ID, player2Id: PARTNER_ID, status: "CONFIRMED", forceEnroll: true, skipPlayerNotices: true,
    });
  });
});

describe("inscribir y cobrar", () => {
  async function payNow(user: User, d: HTMLElement) {
    await user.click(within(d).getByRole("button", { name: "Ahora" }));
  }

  it("«Ahora» ofrece el método y el importe de cada uno (la mitad del precio); inscribir y cobrar son dos llamadas", async () => {
    const { user, onClose } = show();
    const d = await sheet();
    await pickPair(user, d);
    await payNow(user, d);
    expect(within(d).getByRole("textbox", { name: "Importe de Ana López" })).toHaveValue("15,00");
    expect(within(d).getByRole("textbox", { name: "Importe de Bea Ruiz" })).toHaveValue("15,00");
    await user.click(within(d).getByRole("radio", { name: "Efectivo" }));
    await user.click(within(d).getByRole("button", { name: "Inscribir y cobrar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.enroll).toHaveBeenCalledTimes(1);
    expect(registrations.payPair).toHaveBeenCalledWith("reg-1", {
      players: ["titular", "partner"], paymentMethod: "CASH", paidAmountCents: 1500, titularId: TITULAR_ID, partnerId: PARTNER_ID,
    });
    expect(toast.success).toHaveBeenCalledWith("Pareja inscrita. Cobrado y pareja confirmada", undefined);
  });

  it("importes distintos: van en la misma llamada de cobro", async () => {
    const { user, onClose } = show();
    const d = await sheet();
    await pickPair(user, d);
    await payNow(user, d);
    const bea = within(d).getByRole("textbox", { name: "Importe de Bea Ruiz" });
    await user.clear(bea);
    await user.type(bea, "10");
    await user.click(within(d).getByRole("radio", { name: "Tarjeta" }));
    await user.click(within(d).getByRole("button", { name: "Inscribir y cobrar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.payPair.mock.calls[0][1]).toMatchObject({ paymentMethod: "CARD", paidAmountCents: 1500, partnerPaidAmountCents: 1000 });
  });

  it("sin elegir el método, o con un importe que no se entiende, lo dice y no inscribe", async () => {
    const { user } = show();
    const d = await sheet();
    await pickPair(user, d);
    await payNow(user, d);
    await user.click(within(d).getByRole("button", { name: "Inscribir y cobrar" }));
    expect(await within(d).findByText("Elige cómo paga")).toBeInTheDocument();
    expect(registrations.enroll).not.toHaveBeenCalled();

    await user.click(within(d).getByRole("radio", { name: "Efectivo" }));
    const ana = within(d).getByRole("textbox", { name: "Importe de Ana López" });
    await user.clear(ana);
    await user.type(ana, "abc");
    await user.click(within(d).getByRole("button", { name: "Inscribir y cobrar" }));
    expect(await within(d).findByText("Escribe un importe válido (por ejemplo 12,50)")).toBeInTheDocument();
    expect(registrations.enroll).not.toHaveBeenCalled();
  });

  it("sin pareja, solo se cobra al jugador 1", async () => {
    const { user, onClose } = show();
    const d = await sheet();
    await pick(user, d, /Jugador 1/, "an", /Ana López/);
    await user.click(within(d).getByRole("checkbox", { name: "Sin pareja (inscripción individual)" }));
    await payNow(user, d);
    expect(within(d).queryByRole("textbox", { name: /Importe de jugador 2|Importe de Bea/ })).not.toBeInTheDocument();
    await user.click(within(d).getByRole("radio", { name: "Efectivo" }));
    await user.click(within(d).getByRole("button", { name: "Inscribir y cobrar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.payPair.mock.calls[0][1]).toMatchObject({ players: ["titular"], paidAmountCents: 1500 });
  });

  it("sin Cuentas, el Bizum se ofrece y se inscribe y cobra sin preguntar a qué móvil llegó", async () => {
    const { user, onClose } = show();
    const d = await sheet();
    await pickPair(user, d);
    await payNow(user, d);
    await user.click(within(d).getByRole("radio", { name: "Bizum" }));
    await user.click(within(d).getByRole("button", { name: "Inscribir y cobrar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.payPair.mock.calls[0][1]).toMatchObject({ paymentMethod: "BIZUM" });
    expect(registrations.payPair.mock.calls[0][1]).not.toHaveProperty("bizumPartnerId");
  });

  it.each([
    ["con Cuentas y los socios sin cargar (o sin permiso para verlos)", { on: true, known: true }, "c1"],
    ["sin saber aún si el club tiene Cuentas", { on: false, known: false }, "c1"],
  ])("%s, el Bizum no se ofrece: se apuntaría sin móvil y el back lo daría al teléfono del club", async (_name, state, clubId) => {
    club.value = state;
    const { user } = show(tournament({ club: { id: clubId } as EnrollTournament["club"] }));
    const d = await sheet();
    await payNow(user, d);
    for (const name of ["Efectivo", "Tarjeta", "Transferencia", "Otro"]) {
      expect(within(d).getByRole("radio", { name })).toBeInTheDocument();
    }
    expect(within(d).queryByRole("radio", { name: "Bizum" })).not.toBeInTheDocument();
  });

  it("un torneo sin club (el circuito) no tiene Cuentas: el Bizum se ofrece como siempre", async () => {
    club.value = { on: false, known: false };
    const { user } = show(tournament({ club: undefined }));
    const d = await sheet();
    await payNow(user, d);
    expect(within(d).getByRole("radio", { name: "Bizum" })).toBeInTheDocument();
  });

  it("con Cuentas, el Bizum pregunta a qué móvil llegó antes de inscribir", async () => {
    club.value = { on: true, known: true };
    receivers.value = [{ id: "s1", name: "Miguel", active: true }];
    const { user, onClose } = show();
    const d = await sheet();
    await pickPair(user, d);
    await payNow(user, d);
    await user.click(within(d).getByRole("radio", { name: "Bizum" }));
    await user.click(within(d).getByRole("button", { name: "Inscribir y cobrar" }));
    expect(await within(d).findByText("Elige a qué móvil llegó")).toBeInTheDocument();
    expect(registrations.enroll).not.toHaveBeenCalled();

    await user.click(within(d).getByRole("radio", { name: "Miguel" }));
    await user.click(within(d).getByRole("button", { name: "Inscribir y cobrar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.payPair.mock.calls[0][1]).toMatchObject({ paymentMethod: "BIZUM", bizumPartnerId: "s1", partnerBizumPartnerId: "s1" });
  });

  it("una categoría gratuita no ofrece cobrar al inscribir", async () => {
    show(tournament({ categories: [{ ...CATEGORIES[0], price: 0 } as TournamentCategory] }));
    const d = await sheet();
    expect(d).toHaveTextContent("Esta categoría no tiene precio: no hay nada que cobrar al inscribir.");
    expect(within(d).queryByRole("button", { name: "Ahora" })).not.toBeInTheDocument();
  });
});

describe("categoría llena", () => {
  it("el aviso de la lista de espera sale antes de cobrar y desaparece al forzar", async () => {
    const { user } = show(tournament(), { initialCategoryId: "cat-2" });
    const d = await sheet();
    const warning = "La categoría está llena: la pareja irá a la lista de espera. Si cobras ahora, se cobra pero no se confirma.";
    expect(d).toHaveTextContent(warning);
    await user.click(within(d).getByRole("button", { name: "Más opciones" }));
    await user.click(within(d).getByRole("checkbox", { name: "Inscribir aunque la categoría esté llena" }));
    expect(d.textContent).not.toContain(warning);
  });

  it("el aviso y el cobro usan el estado de la respuesta: en espera, «Cobrado. Sigue en la lista de espera»", async () => {
    registrations.enroll.mockResolvedValue(ENROLLED("WAITLIST", true));
    registrations.payPair.mockResolvedValue({ registrationId: "reg-1", confirmed: false, status: "WAITLIST" });
    const { user, onClose } = show(tournament(), { initialCategoryId: "cat-2" });
    const d = await sheet();
    await pickPair(user, d);
    await user.click(within(d).getByRole("button", { name: "Ahora" }));
    await user.click(within(d).getByRole("radio", { name: "Efectivo" }));
    await user.click(within(d).getByRole("button", { name: "Inscribir y cobrar" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Pareja inscrita. Cobrado. Sigue en la lista de espera", undefined);
  });
});

describe("si falla el cobro, la inscripción queda hecha", () => {
  it("la hoja pasa a «Pareja inscrita. No se ha podido cobrar» con «Reintentar cobro» y «Cerrar»; reintentar no vuelve a inscribir", async () => {
    registrations.payPair.mockRejectedValueOnce(new Error("Network Error"));
    const { user, onClose } = show();
    const d = await sheet();
    await pickPair(user, d);
    await user.click(within(d).getByRole("button", { name: "Ahora" }));
    await user.click(within(d).getByRole("radio", { name: "Efectivo" }));
    await user.click(within(d).getByRole("button", { name: "Inscribir y cobrar" }));

    const failed = await screen.findByRole("dialog", { name: "Pareja inscrita. No se ha podido cobrar" });
    expect(failed).toHaveTextContent("Network Error");
    expect(footerClose(failed)).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();

    registrations.payPair.mockResolvedValueOnce({ registrationId: "reg-1", confirmed: true, status: "CONFIRMED" });
    await user.click(within(failed).getByRole("button", { name: "Reintentar cobro" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(registrations.enroll).toHaveBeenCalledTimes(1);
    expect(registrations.payPair).toHaveBeenCalledTimes(2);
  });

  it("«Cerrar» deja la inscripción hecha y cierra sin cobrar", async () => {
    registrations.payPair.mockRejectedValue(new Error("Network Error"));
    const { user, onClose } = show();
    const d = await sheet();
    await pickPair(user, d);
    await user.click(within(d).getByRole("button", { name: "Ahora" }));
    await user.click(within(d).getByRole("radio", { name: "Efectivo" }));
    await user.click(within(d).getByRole("button", { name: "Inscribir y cobrar" }));

    const failed = await screen.findByRole("dialog", { name: "Pareja inscrita. No se ha podido cobrar" });
    await user.click(footerClose(failed));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(registrations.enroll).toHaveBeenCalledTimes(1);
  });
});

describe("el cliente sin app", () => {
  it("no se inscribe hasta darlo de alta como jugador: lo dice junto al campo", async () => {
    search.mockResolvedValue([
      { kind: "customer", hasApp: false, id: "cu1", name: "Marta Ruiz", phone: "600123456", email: null, minor: false, customer: { id: "cu1", name: "Marta Ruiz", phone: "600123456" } } as unknown as EnrollOption,
    ]);
    const { user } = show();
    const d = await sheet();
    await pick(user, d, /Jugador 1/, "ma", /Marta Ruiz/);
    await user.click(within(d).getByRole("checkbox", { name: "Sin pareja (inscripción individual)" }));
    await user.click(within(d).getByRole("button", { name: "Inscribir pareja" }));

    expect(await within(d).findByText("Da de alta a Marta Ruiz como jugador para inscribirlo")).toBeInTheDocument();
    expect(registrations.enroll).not.toHaveBeenCalled();
  });

  it("sin permiso para escribir en los clientes, la búsqueda no los pide", async () => {
    access.can = (area) => area !== "customers";
    const { user } = show();
    const d = await sheet();
    await user.type(within(d).getByRole("combobox", { name: /Jugador 1/ }), "an");
    await screen.findByRole("option", { name: /Ana López/ });
    expect(search.mock.calls[0][0].canCustomers).toBe(false);
  });
});
