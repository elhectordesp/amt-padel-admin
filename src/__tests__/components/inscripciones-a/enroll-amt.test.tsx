/**
 * Las ramas de AMT (rol `admin`) al inscribir en A (R5 E3), frente al equipo de
 * un club. Vienen de `enroll-team-modal.tsx:144,233` y `replace-partner-modal.tsx:46`
 * (lo que se hace según `!isClub(role)`) y de la búsqueda de personas de R3:
 *
 * - **A quién ofrece** una categoría con regla de género: a AMT se le dice además
 *   que a quien falte le ponga el género en su ficha; un club no la ve.
 * - **La invitación que no salió** al dar de alta a alguien (envío automático
 *   apagado en la Configuración de AMT, o fallo del envío): AMT lee además que
 *   puede enviarla desde la ficha del jugador; un club no ve esa ficha ni la
 *   Configuración, y no lo lee. Por las dos vías de alta: el alta rápida del
 *   selector y el cliente sin app dado de alta como jugador.
 * - **Los clientes sin app** salen en la búsqueda con el club del torneo (no el de
 *   la sesión: AMT no tiene uno fijo), `GET /admin/clubs/:clubId/customers`, que
 *   el back deja a `admin` en cualquier club y a un club solo en el suyo. Quien
 *   no escribe en los clientes del club (Torneos, solo lee) no los pide.
 */
import { useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiError } from "@/lib/api";
import { ME_QUERY_KEY } from "@/lib/use-me";

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 5000 };

const admin = vi.hoisted(() => ({
  players: { create: vi.fn(), list: vi.fn() },
  registrations: { list: vi.fn(), enroll: vi.fn(), payPair: vi.fn(), transferPayment: vi.fn() },
}));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: admin,
}));
const customers = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: customers,
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/use-bizum-receivers", () => ({ useBizumReceivers: () => undefined }));
const useRoleMock = vi.fn();
vi.mock("@/lib/use-role", async (orig) => ({
  ...(await orig<typeof import("@/lib/use-role")>()),
  useRole: (...args: unknown[]) => useRoleMock(...args),
}));

import { EnrollPersonField } from "@/components/admin/inscripciones-a/enroll-person-field";
import { EnrollSheet, type EnrollTournament } from "@/components/admin/inscripciones-a/enroll-sheet";
import type { EnrollOption } from "@/lib/person-search";
import { toast } from "@/lib/toast";
import type { ClubCustomer } from "@/lib/services/club-customers";
import type { TournamentCategory } from "@/types";

/** Lo que dice el aviso en AMT y no en un club. */
const FROM_PLAYER_PAGE = "Puedes enviarla o compartirla desde su ficha.";

type Session = { role: "admin" } | { role: "club"; staffRole: string } | { role: null };

const staff = (role: string) => ({
  id: "staff",
  name: "Equipo",
  activeClubId: "club-1",
  clubs: [{ clubId: "club-1", clubName: "Club Centro", roles: [role] }],
});

/** Pinta con la sesión de AMT o con el rol de equipo de un club (el que manda /auth/me); `null`, el primer pintado sin rol leído. */
function renderFor(session: Session, ui: React.ReactNode) {
  useRoleMock.mockReturnValue({ role: session.role, clubId: session.role === "club" ? "club-1" : null });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  if (session.role === "club") qc.setQueryData(ME_QUERY_KEY, staff(session.staffRole));
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">{ui}</div>
    </QueryClientProvider>,
  );
  return { user };
}

const SESSIONS: { name: string; session: Session; seesFicha: boolean }[] = [
  { name: "AMT", session: { role: "admin" }, seesFicha: true },
  { name: "un club", session: { role: "club", staffRole: "OWNER" }, seesFicha: false },
];

beforeEach(() => {
  vi.clearAllMocks();
  admin.players.list.mockResolvedValue({ data: [], total: 0, page: 1, pageSize: 8 });
  admin.players.create.mockResolvedValue({ id: "p9", email: "dani@x.es", invitation: "disabled" });
  admin.registrations.list.mockResolvedValue([]);
  customers.list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 5 });
});

function Field({
  value = null,
  onChange = vi.fn(),
  categoryGender,
}: {
  value?: EnrollOption | null;
  onChange?: (v: EnrollOption | null) => void;
  categoryGender?: string;
}) {
  return (
    <EnrollPersonField
      label="Jugador 1"
      value={value}
      onChange={onChange}
      clubId="club-1"
      canCustomers={false}
      categoryGender={categoryGender}
      otherGender={null}
      enrolled={{ ids: new Set(), isRueda: false }}
      goal="enroll"
    />
  );
}

describe.each(SESSIONS)("a quién ofrece una categoría con regla, con $name", ({ session, seesFicha }) => {
  it("dice quién sale y, solo a AMT, dónde ponerle el género a quien falte", () => {
    renderFor(session, <Field categoryGender="F" />);
    expect(screen.getByText(/Femenina: solo salen jugadoras con el género puesto en su ficha\./)).toBeInTheDocument();
    const fix = screen.queryByText(/Si falta alguien, ponle el género en su ficha\./);
    if (seesFicha) expect(fix).toBeInTheDocument();
    else expect(fix).not.toBeInTheDocument();
  });

  it("una categoría sin regla (General) no dice nada", () => {
    renderFor(session, <Field categoryGender="G" />);
    expect(screen.queryByText(/solo salen/)).not.toBeInTheDocument();
  });
});

describe("mientras no se sabe el rol (primer pintado), no se enseña lo de AMT", () => {
  it("la categoría con regla no manda poner el género en la ficha", () => {
    renderFor({ role: null }, <Field categoryGender="F" />);
    expect(screen.getByText(/Femenina: solo salen jugadoras con el género puesto en su ficha\./)).toBeInTheDocument();
    expect(screen.queryByText(/Si falta alguien, ponle el género en su ficha\./)).not.toBeInTheDocument();
  });

  it("el aviso de la invitación que no salió no manda a la ficha del jugador", async () => {
    const { user } = renderFor({ role: null }, <Field />);
    await user.type(screen.getByRole("combobox", { name: /Jugador 1/ }), "Dani Ortiz");
    await user.click(await screen.findByRole("option", { name: 'Dar de alta a "Dani Ortiz"' }, WAIT));
    const panel = screen.getByRole("group", { name: /Dar de alta/ });
    await user.selectOptions(within(panel).getByLabelText("Género"), "M");
    await user.click(within(panel).getByRole("button", { name: "Dar de alta" }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1), WAIT);
    expect(vi.mocked(toast.warning).mock.calls[0][0] as string).not.toContain(FROM_PLAYER_PAGE);
  });
});

describe.each(SESSIONS)("la invitación que no salió, con $name", ({ session, seesFicha }) => {
  const said = (warning: string) => (seesFicha ? expect(warning).toContain(FROM_PLAYER_PAGE) : expect(warning).not.toContain(FROM_PLAYER_PAGE));

  it("el alta rápida del selector", async () => {
    const { user } = renderFor(session, <Field />);
    await user.type(screen.getByRole("combobox", { name: /Jugador 1/ }), "Dani Ortiz");
    await user.click(await screen.findByRole("option", { name: 'Dar de alta a "Dani Ortiz"' }, WAIT));
    const panel = screen.getByRole("group", { name: /Dar de alta/ });
    await user.selectOptions(within(panel).getByLabelText("Género"), "M");
    await user.click(within(panel).getByRole("button", { name: "Dar de alta" }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1), WAIT);
    const warning = vi.mocked(toast.warning).mock.calls[0][0] as string;
    expect(warning).toContain("Dani Ortiz: No se le ha enviado la invitación por email");
    said(warning);
  });

  it("el cliente sin app dado de alta como jugador", async () => {
    const customer = { id: "c7", clubId: "club-1", name: "Marta Ruiz", phone: "600", email: null } as ClubCustomer;
    const option = { kind: "customer", hasApp: false, id: "c7", name: "Marta Ruiz", phone: "600", email: null, minor: false, guardianConsentMissing: false, customer } as EnrollOption;
    const { user } = renderFor(session, <Field value={option} />);
    await user.selectOptions(await screen.findByRole("combobox", { name: "Género" }), "F");
    await user.click(screen.getByRole("button", { name: "Dar de alta como jugador" }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1), WAIT);
    expect(admin.players.create).toHaveBeenCalledWith({ firstName: "Marta", lastName: "Ruiz", gender: "F", fromCustomerId: "c7" });
    said(vi.mocked(toast.warning).mock.calls[0][0] as string);
  });

  it("con la invitación enviada no hay aviso, sea quien sea", async () => {
    admin.players.create.mockResolvedValue({ id: "p9", email: "dani@x.es", invitation: "sent" });
    const { user } = renderFor(session, <Field />);
    await user.type(screen.getByRole("combobox", { name: /Jugador 1/ }), "Dani Ortiz");
    await user.click(await screen.findByRole("option", { name: 'Dar de alta a "Dani Ortiz"' }, WAIT));
    const panel = screen.getByRole("group", { name: /Dar de alta/ });
    await user.selectOptions(within(panel).getByLabelText("Género"), "M");
    await user.click(within(panel).getByRole("button", { name: "Dar de alta" }));

    await waitFor(() => expect(admin.players.create).toHaveBeenCalledTimes(1), WAIT);
    expect(toast.warning).not.toHaveBeenCalled();
  });
});

describe("los clientes sin app en la hoja de inscribir", () => {
  const CATEGORIES = [
    { id: "cat-1", gender: "G", level: "3a", price: 30, totalSpots: 8, occupiedCount: 3, waitlistCount: 0 },
  ] as unknown as TournamentCategory[];
  const tournament = (over: Partial<EnrollTournament> = {}): EnrollTournament =>
    ({
      id: "t1", name: "Open de Navidad", status: "OPEN", kind: "TOURNAMENT", categories: CATEGORIES, schedule: [],
      timezone: "Europe/Madrid", club: { id: "club-de-otro", name: "Club Costa" }, ...over,
    }) as unknown as EnrollTournament;
  const CLIENTA = { id: "c7", clubId: "club-de-otro", name: "Marta Ruiz", phone: "600", email: null, isMinor: false } as ClubCustomer;

  async function search(session: Session, t = tournament()) {
    const { user } = renderFor(session, <EnrollSheet tournament={t} initialCategoryId="cat-1" onClose={vi.fn()} onEnrolled={vi.fn()} />);
    const dialog = await screen.findByRole("dialog", { name: "Inscribir pareja" }, WAIT);
    await user.type(within(dialog).getByRole("combobox", { name: /Jugador 1/ }), "mar");
    return { user, dialog };
  }

  it("AMT los pide con el club del torneo, no con uno de la sesión, y los ofrece", async () => {
    customers.list.mockResolvedValue({ items: [CLIENTA], total: 1, page: 1, pageSize: 5 });
    await search({ role: "admin" });
    expect(await screen.findByRole("option", { name: /Marta Ruiz/ }, WAIT)).toBeInTheDocument();
    expect(customers.list).toHaveBeenCalledWith("club-de-otro", { q: "mar", hasAccount: "false", pageSize: 5 });
  });

  it("un club con permiso en sus clientes también", async () => {
    customers.list.mockResolvedValue({ items: [CLIENTA], total: 1, page: 1, pageSize: 5 });
    await search({ role: "club", staffRole: "MANAGER" });
    expect(await screen.findByRole("option", { name: /Marta Ruiz/ }, WAIT)).toBeInTheDocument();
    expect(customers.list).toHaveBeenCalledTimes(1);
  });

  it("un club que solo lee los clientes (Torneos) no los pide: darlos de alta como jugador lo exige el back", async () => {
    customers.list.mockResolvedValue({ items: [CLIENTA], total: 1, page: 1, pageSize: 5 });
    await search({ role: "club", staffRole: "TOURNAMENTS" });
    await waitFor(() => expect(admin.players.list).toHaveBeenCalled(), WAIT);
    expect(customers.list).not.toHaveBeenCalled();
    expect(screen.queryByRole("option", { name: /Marta Ruiz/ })).not.toBeInTheDocument();
  });

  it("un torneo sin club (AMT) no tiene clientes que ofrecer: busca solo jugadores", async () => {
    await search({ role: "admin" }, tournament({ club: null as never }));
    await waitFor(() => expect(admin.players.list).toHaveBeenCalled(), WAIT);
    expect(customers.list).not.toHaveBeenCalled();
  });
});

/**
 * Darlo de alta como jugador cuando el back lo rechaza, y cambiar de persona tras elegir al
 * cliente. Vienen de los casos de `enroll-team-modal.test.tsx` (borrado en R5 E4) sobre «Nuevo
 * jugador · desde el cliente»; en A el motivo sale en el propio formulario, no en un aviso aparte.
 */
describe("el cliente sin app dado de alta como jugador: si el back lo rechaza y si se cambia de persona", () => {
  const MARTA = { id: "c7", clubId: "club-1", name: "Marta Ruiz", phone: "600", email: null } as ClubCustomer;
  const MARTA_OPTION = {
    kind: "customer", hasApp: false, id: "c7", name: "Marta Ruiz", phone: "600", email: null,
    minor: false, guardianConsentMissing: false, customer: MARTA,
  } as EnrollOption;

  /** La persona elegida vive en un estado, como en la hoja: «Cambiar» la vacía y un alta la sustituye. */
  function Host({ onChange }: { onChange?: (v: EnrollOption | null) => void }) {
    const [value, setValue] = useState<EnrollOption | null>(MARTA_OPTION);
    return (
      <Field
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
      />
    );
  }

  async function submitAsMarta(onChange?: (v: EnrollOption | null) => void) {
    const { user } = renderFor({ role: "admin" }, <Host onChange={onChange} />);
    await user.selectOptions(await screen.findByRole("combobox", { name: "Género" }), "F");
    await user.click(screen.getByRole("button", { name: "Dar de alta como jugador" }));
    return { user };
  }

  it("un motivo del back (ya tiene cuenta) sale tal cual en el formulario, que sigue abierto, y nadie sustituye al cliente", async () => {
    const message = "Este cliente ya tiene cuenta: búscalo como jugador";
    admin.players.create.mockRejectedValue(new ApiError(message, 409, "CLUB_CUSTOMER_HAS_ACCOUNT"));
    const onChange = vi.fn();
    await submitAsMarta(onChange);

    const slot = document.querySelector<HTMLElement>('[data-slot="customer-as-player"]')!;
    expect(await within(slot).findByRole("alert")).toHaveTextContent(message);
    expect(within(slot).getByRole("button", { name: "Dar de alta como jugador" })).toBeEnabled();
    expect(onChange).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("si el email de su ficha ya es de otra cuenta, sale el motivo del back (qué hacer)", async () => {
    const message = "Ya hay una cuenta con el email de este cliente: búscala como jugador por ese email";
    admin.players.create.mockRejectedValue(new ApiError(message, 409, "EMAIL_ALREADY_EXISTS"));
    await submitAsMarta();

    const slot = document.querySelector<HTMLElement>('[data-slot="customer-as-player"]')!;
    expect(await within(slot).findByRole("alert")).toHaveTextContent(message);
  });

  it("un error sin mensaje dice «No se pudo dar de alta»", async () => {
    admin.players.create.mockRejectedValue(new Error(""));
    await submitAsMarta();

    const slot = document.querySelector<HTMLElement>('[data-slot="customer-as-player"]')!;
    expect(await within(slot).findByRole("alert")).toHaveTextContent("No se pudo dar de alta");
  });

  it("tras un rechazo se puede reintentar: sale bien, el aviso se va y el jugador sustituye al cliente", async () => {
    admin.players.create
      .mockRejectedValueOnce(new ApiError("Este cliente ya tiene cuenta: búscalo como jugador", 409, "CLUB_CUSTOMER_HAS_ACCOUNT"))
      .mockResolvedValue({ id: "p9", email: null, invitation: "sent" });
    const onChange = vi.fn();
    const { user } = await submitAsMarta(onChange);
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dar de alta como jugador" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1), WAIT);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ kind: "player", id: "p9", name: "Marta Ruiz" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dar de alta como jugador" })).not.toBeInTheDocument();
  });

  it("cambiar de persona tras elegir al cliente: el siguiente alta a mano no manda fromCustomerId", async () => {
    const { user } = renderFor({ role: "admin" }, <Host />);
    expect(await screen.findByRole("button", { name: "Dar de alta como jugador" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cambiar Jugador 1" }));
    // El formulario del cliente se va con él
    expect(screen.queryByRole("button", { name: "Dar de alta como jugador" })).not.toBeInTheDocument();

    await user.type(screen.getByRole("combobox", { name: /Jugador 1/ }), "Eva Gil");
    await user.click(await screen.findByRole("option", { name: 'Dar de alta a "Eva Gil"' }, WAIT));
    const panel = screen.getByRole("group", { name: /Dar de alta/ });
    await user.selectOptions(within(panel).getByLabelText("Género"), "F");
    await user.click(within(panel).getByRole("button", { name: "Dar de alta" }));

    await waitFor(() => expect(admin.players.create).toHaveBeenCalledTimes(1), WAIT);
    expect(admin.players.create).toHaveBeenCalledWith({ firstName: "Eva", lastName: "Gil", gender: "F" });
    expect(admin.players.create.mock.calls[0][0]).not.toHaveProperty("fromCustomerId");
  });
});
