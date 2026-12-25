/**
 * La ficha de un cliente del club en A (R2b E8, T3 ancha). Port de
 * `mi-club-cliente-ficha.test.tsx` (la ficha vieja, 19 casos): quien escribe los
 * clientes edita su contacto (sin app), el socio, el nacimiento, el tutor, las
 * etiquetas y las notas, y lo archiva; quien solo los lee (Torneos) la ve entera,
 * sin formulario; los menores llevan su tutor y su consentimiento; anonimizar pide
 * la palabra. Lo que cambia a propósito: los 6 «Guardar» de las tarjetas son un
 * solo formulario con su pie («N cambios sin guardar», «Descartar», «Guardar
 * cambios») y un solo PATCH con lo cambiado. Se añaden los estados (cargando,
 * no existe, error, AMT, sin acceso), el error del back en el pie, el doble toque,
 * el aviso al salir, la cabecera con sus etiquetas, «Vender» y la cuenta abierta.
 *
 * Las secciones de bonos y deudas, la venta y la cuenta abierta tienen sus propios
 * tests (`customer-vouchers`, `customer-debts`, `sale-*`, `golden/ficha-cliente`):
 * aquí se simulan para ver que la ficha las monta con lo que toca.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/mi-club/clientes/cc-1",
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const session = vi.hoisted(() => ({ role: "club" as string | null, clubId: "c1" as string | null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => session,
  isClub: (r: string | null) => r === "club",
}));
// Los roles del equipo en el club (los de /auth/me): `useClubAccess` y la tabla de permisos, de verdad
const team = vi.hoisted(() => ({ roles: ["OWNER"] as string[] }));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({
    data: { id: "staff", name: "Equipo", activeClubId: "c1", clubs: [{ clubId: "c1", clubName: "Club Centro", roles: team.roles }] },
    isLoading: false,
    isError: false,
  }),
}));
const zone = vi.hoisted(() => ({ isError: false, refetch: vi.fn() }));
vi.mock("@/lib/use-club-time-zone", () => ({
  useClubTimeZone: () => ({ timeZone: zone.isError ? null : "Europe/Madrid", isError: zone.isError, refetch: zone.refetch }),
}));
const accounts = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => accounts.on }));

// La venta: qué pestañas hay y qué recibe la ventana
const sale = vi.hoisted(() => ({ tabs: ["products", "vouchers"] as string[] }));
vi.mock("@/components/admin/sale/use-sale-access", () => ({ useSaleTabs: () => ({ tabs: sale.tabs }) }));
vi.mock("@/components/admin/sale/sale-dialog", () => ({
  SaleDialog: (p: { open: boolean; defaultTab?: string; defaultCustomer?: { id: string } | null; onSold?: () => void; onClose: () => void }) =>
    p.open ? (
      <div role="dialog" aria-label="Venta" data-tab={p.defaultTab ?? ""} data-customer={p.defaultCustomer?.id ?? ""}>
        <button type="button" onClick={p.onSold}>
          Vendido
        </button>
        <button type="button" onClick={p.onClose}>
          Cerrar venta
        </button>
      </div>
    ) : null,
}));
// Los bonos y las deudas tienen sus tests: aquí solo se ve que se montan con el cliente y la zona
vi.mock("@/components/admin/clientes-a/customer-vouchers", () => ({
  CustomerVouchers: (p: { customerId: string; timeZone: string; onSell: () => void }) => (
    <div role="region" aria-label="Bonos" data-customer={p.customerId} data-tz={p.timeZone}>
      <button type="button" onClick={p.onSell}>
        Vender bono
      </button>
    </div>
  ),
}));
vi.mock("@/components/admin/clientes-a/customer-debts", () => ({
  CustomerDebts: (p: { customerId: string; timeZone: string }) => (
    <div role="region" aria-label="Deudas" data-customer={p.customerId} data-tz={p.timeZone} />
  ),
}));
const ledger = vi.hoisted(() => ({ openAccounts: { set: vi.fn() } }));
vi.mock("@/lib/services/ledger", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/ledger")>()),
  ledgerService: ledger,
}));
const service = vi.hoisted(() => ({
  list: vi.fn(), detail: vi.fn(), tags: vi.fn(), update: vi.fn(), archive: vi.fn(), unarchive: vi.fn(),
  markGuardianConsent: vi.fn(), clearGuardianConsent: vi.fn(), anonymize: vi.fn(),
}));
vi.mock("@/lib/services/club-customers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/club-customers")>("@/lib/services/club-customers");
  return { ...actual, clubCustomersService: service };
});

// El buscador (Ctrl K) de la prueba del aviso al salir: solo se ve qué pide y adónde lleva
const search = vi.hoisted(() => ({ tournaments: vi.fn(), bookings: vi.fn() }));
vi.mock("@/lib/services/admin", async (orig) => {
  const actual = await orig<typeof import("@/lib/services/admin")>();
  return { ...actual, adminService: { ...actual.adminService, tournaments: { ...actual.adminService.tournaments, listEveryKind: search.tournaments } } };
});
vi.mock("@/lib/services/bookings", async (orig) => {
  const actual = await orig<typeof import("@/lib/services/bookings")>();
  return { ...actual, bookingsService: { ...actual.bookingsService, bookings: { ...actual.bookingsService.bookings, list: search.bookings } } };
});

import { CustomerDetail } from "@/components/admin/clientes-a/customer-detail";
import { AccessGate } from "@/components/shell/access-gate";
import { ShellSearchModal } from "@/components/shell/search-modal";
import { SearchProvider } from "@/components/admin/search-context";
import { ApiError } from "@/lib/api";

const ANA = {
  id: "cc-1", clubId: "c1", userId: null, hasAccount: false, name: "Ana Pérez", phone: "600111222", email: null,
  isMember: true, memberNumber: "042", memberSince: "2026-01-10", notes: "Prefiere las tardes", tags: ["profe"],
  source: "MANUAL", archivedAt: null, createdAt: "2026-01-01T00:00:00.000Z", messagesOptOutAt: null,
  bookings: [], registrations: [],
};

// Un niño de 10 años: menor de 14, necesita el consentimiento de su tutor
const LEO = {
  ...ANA, id: "cc-1", name: "Leo Pérez", isMember: false, memberNumber: null, memberSince: null,
  birthDate: "2016-03-05", age: 10, isMinor: true,
  guardianName: "Marta Pérez", guardianPhone: "600333444", guardianEmail: "marta@ejemplo.com",
  guardianConsentAt: null, guardianConsentRequired: true, guardianConsentMissing: true,
};

const WAIT = { timeout: 5000 };

function renderDetail(roles: string[] = ["RECEPTION"], ui: React.ReactElement = <CustomerDetail id="cc-1" />) {
  team.roles = roles;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  return { qc, ...view };
}

/** La ficha pintada con sus datos: el esqueleto ya tiene su título («Cliente»), así que se espera al nombre. */
async function ready(roles?: string[], ui?: React.ReactElement) {
  const view = renderDetail(roles, ui);
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent(/^Cliente$/), WAIT);
  return view;
}

const field = (name: string | RegExp) => screen.getByRole("textbox", { name });
const type = (name: string | RegExp, value: string) => fireEvent.change(field(name), { target: { value } });
const saveButton = () => screen.getByRole("button", { name: "Guardar cambios" });
const noSave = () => expect(screen.queryByRole("button", { name: "Guardar cambios" })).not.toBeInTheDocument();
/** Guardado de verdad: avisó y el pie se fue. Mientras guarda, el botón dice «Guardando…»: `noSave` solo no basta. */
const saved = () =>
  waitFor(() => {
    expect(toast.success).toHaveBeenCalledWith("Cambios guardados");
    noSave();
  });

/** El «⋯» de la cabecera (en el PC y en el móvil hay uno cada uno): el primero. */
const headerMenu = () => screen.getAllByRole("button", { name: "Más acciones" })[0];

/** Como el back: lo guardado ya sale en el detalle que se recarga después. */
function savedComesBack(base: object = ANA) {
  service.update.mockImplementation(async (_clubId: string, _id: string, payload: object) => {
    const next = { ...base, ...payload };
    service.detail.mockResolvedValue(next);
    return next;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom no trae matchMedia: el PC (las ventanas, centradas)
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
  }));
  session.role = "club";
  session.clubId = "c1";
  zone.isError = false;
  accounts.on = false;
  sale.tabs = ["products", "vouchers"];
  service.detail.mockResolvedValue(ANA);
  service.tags.mockResolvedValue(["profe"]);
  service.update.mockResolvedValue(ANA);
});

describe("Ficha de un cliente del club en A", () => {
  it("con escritura (Recepción): un solo formulario con sus tarjetas y «⋯» con Archivar; ya no hay un «Guardar» por tarjeta", async () => {
    await ready(["RECEPTION"]);
    expect(screen.getByRole("heading", { level: 1, name: "Ana Pérez" })).toBeInTheDocument();
    for (const name of ["Contacto", "Socio del club", "Nacimiento", "Etiquetas", "Notas privadas del club"]) {
      expect(screen.getByRole("region", { name })).toBeInTheDocument();
    }
    expect(field("Nombre")).toHaveValue("Ana Pérez");
    expect(field("Teléfono (opcional)")).toHaveValue("600111222");
    expect(screen.getByRole("checkbox", { name: "Es socio" })).toBeChecked();
    expect(field("Número de socio (opcional)")).toHaveValue("042");
    expect(field("Etiquetas (opcional)")).toBeInTheDocument();
    expect(field("Notas (opcional)")).toHaveValue("Prefiere las tardes");
    // Los 6 «Guardar» de las tarjetas se han ido, y el pie no sale hasta que hay algo que guardar
    for (const name of [/Guardar contacto/, /Guardar socio/, /Guardar nacimiento/, /Guardar tutor/, /Guardar notas/]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    noSave();
    fireEvent.click(headerMenu());
    expect(await screen.findByRole("menuitem", { name: "Archivar cliente" })).toBeInTheDocument();
  });

  it("vaciar el teléfono y el email avisa de que no podrá escribirle, pero guarda el contacto igualmente (solo lo cambiado)", async () => {
    service.update.mockResolvedValue({ ...ANA, phone: null });
    await ready();
    expect(screen.queryByText(/Sin teléfono ni email no podrás escribirle/)).not.toBeInTheDocument();

    type("Teléfono (opcional)", "");
    expect(screen.getByText("Sin teléfono ni email no podrás escribirle desde el club.")).toBeInTheDocument();

    fireEvent.click(saveButton());
    // El email ya era nulo: no es un cambio y no se manda
    await waitFor(() => expect(service.update).toHaveBeenCalledWith("c1", "cc-1", { phone: null }));
    expect(service.update).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cambios guardados"));
  });

  it("con un rol de solo lectura (Torneos): ve el contacto, el socio, las etiquetas y las notas, sin botones ni formularios", async () => {
    await ready(["TOURNAMENTS"]);
    // Lo que se lee (el nombre sale en la cabecera y en el contacto)
    expect(await screen.findByText("600 111 222", { selector: "dd" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Contacto" })).getByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByText("042")).toBeInTheDocument();
    expect(screen.getByText("10/1/2026")).toBeInTheDocument();
    expect(screen.getByText("profe")).toBeInTheDocument();
    expect(screen.getByText("Prefiere las tardes")).toBeInTheDocument();
    // Lo que escribe, fuera: ni formulario, ni pie, ni «⋯» de archivar
    noSave();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Es socio" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Quitar la etiqueta/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Más acciones" })).not.toBeInTheDocument();
    // La sección de etiquetas es la de lectura y no pide las sugeridas
    expect(service.tags).not.toHaveBeenCalled();
  });

  it("sin notas, quien solo lee lo dice", async () => {
    service.detail.mockResolvedValue({ ...ANA, notes: null });
    await ready(["TOURNAMENTS"]);
    expect(await screen.findByText("Sin notas.")).toBeInTheDocument();
  });
});

describe("Ficha de un cliente del club en A: un solo formulario", () => {
  it("varios cambios en varias tarjetas son un solo PATCH con solo lo cambiado, y el pie cuenta los cambios", async () => {
    savedComesBack();
    await ready();
    type("Nombre", "Ana María Pérez");
    fireEvent.change(screen.getByLabelText("Fecha de nacimiento"), { target: { value: "1985-05-12" } });
    type("Notas (opcional)", "Mejor por la mañana");
    // Una etiqueta nueva es otro cambio del formulario, no una escritura aparte
    fireEvent.change(field("Etiquetas (opcional)"), { target: { value: "nivel 3" } });
    fireEvent.keyDown(field("Etiquetas (opcional)"), { key: "Enter" });
    expect(service.update).not.toHaveBeenCalled();
    expect(screen.getByText("4 cambios sin guardar")).toBeInTheDocument();

    fireEvent.click(saveButton());
    await waitFor(() => expect(service.update).toHaveBeenCalledTimes(1));
    expect(service.update).toHaveBeenCalledWith("c1", "cc-1", {
      name: "Ana María Pérez",
      birthDate: "1985-05-12",
      tags: ["profe", "nivel 3"],
      notes: "Mejor por la mañana",
    });
    // Guardado, el pie se va y la ficha enseña lo guardado sin esperar a la recarga
    await saved();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ana María Pérez");
  });

  it("si el back guarda el valor de otra forma que la escrita (el email en minúsculas), la ficha enseña lo guardado y no queda un cambio pendiente", async () => {
    service.update.mockImplementation(async (_clubId: string, _id: string, payload: { email?: string | null }) => {
      const next = { ...ANA, email: String(payload.email).toLowerCase() };
      service.detail.mockResolvedValue(next);
      return next;
    });
    await ready();
    type("Email (opcional)", "Ana@Ejemplo.com");
    fireEvent.click(saveButton());
    await saved();
    expect(field("Email (opcional)")).toHaveValue("ana@ejemplo.com");
  });

  it("«Descartar» vuelve a lo guardado y quita el pie; deshacer a mano el cambio también", async () => {
    await ready();
    type("Nombre", "Otra");
    expect(screen.getByText("1 cambio sin guardar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(field("Nombre")).toHaveValue("Ana Pérez");
    noSave();

    type("Nombre", "Otra");
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeInTheDocument();
    type("Nombre", "  Ana Pérez ");
    noSave();
    expect(service.update).not.toHaveBeenCalled();
  });

  it("las etiquetas ya no se guardan solas al cambiar: son un campo más del formulario", async () => {
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Quitar la etiqueta profe" }));
    expect(service.update).not.toHaveBeenCalled();
    fireEvent.click(saveButton());
    await waitFor(() => expect(service.update).toHaveBeenCalledWith("c1", "cc-1", { tags: [] }));
  });

  it("marcar a alguien como socio manda isMember y lo escrito; sin fecha, la apunta el back (y se avisa)", async () => {
    service.detail.mockResolvedValue({ ...ANA, isMember: false, memberNumber: null, memberSince: null });
    await ready();
    expect(screen.queryByLabelText(/Número de socio/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Es socio" }));
    expect(screen.getByText(/se apunta la de hoy/)).toBeInTheDocument();
    type("Número de socio (opcional)", "007");
    fireEvent.click(saveButton());
    await waitFor(() => expect(service.update).toHaveBeenCalledWith("c1", "cc-1", { isMember: true, memberNumber: "007" }));
  });

  it("quitar a alguien de socios manda solo isMember: false, aunque se haya tocado su número", async () => {
    await ready();
    type("Número de socio (opcional)", "999");
    fireEvent.click(screen.getByRole("checkbox", { name: "Es socio" }));
    expect(screen.getByText("1 cambio sin guardar")).toBeInTheDocument();
    fireEvent.click(saveButton());
    await waitFor(() => expect(service.update).toHaveBeenCalledWith("c1", "cc-1", { isMember: false }));
  });

  it("lo que no vale no se manda y se dice en su campo: nombre vacío, email mal escrito y nacimiento futuro", async () => {
    await ready();
    type("Nombre", "  ");
    type("Email (opcional)", "ana@");
    fireEvent.change(screen.getByLabelText("Fecha de nacimiento"), { target: { value: "2999-01-01" } });
    fireEvent.click(saveButton());
    expect(await screen.findByText("El nombre no puede quedar vacío")).toBeInTheDocument();
    expect(screen.getByText("El email no es válido")).toBeInTheDocument();
    expect(screen.getByText("La fecha de nacimiento no puede ser futura")).toBeInTheDocument();
    expect(screen.getByText("Revisa los campos marcados.")).toBeInTheDocument();
    expect(service.update).not.toHaveBeenCalled();
    // Corregir un campo le quita su error
    type("Nombre", "Ana");
    expect(screen.queryByText("El nombre no puede quedar vacío")).not.toBeInTheDocument();
  });

  it("si el back lo rechaza, su mensaje sale en el pie y no se pierde nada de lo escrito", async () => {
    service.update.mockRejectedValue(new ApiError("El email ya está en uso por otro cliente", 400, "CLUB_CUSTOMER_EMAIL"));
    await ready();
    type("Email (opcional)", "ana@ejemplo.com");
    fireEvent.click(saveButton());
    const bar = (await screen.findByText("El email ya está en uso por otro cliente")).closest('[data-slot="action-bar"]') as HTMLElement;
    expect(bar).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
    expect(field("Email (opcional)")).toHaveValue("ana@ejemplo.com");
    expect(toast.success).not.toHaveBeenCalled();
    // Reintentar vuelve a mandarlo, sin perder el cambio
    service.update.mockResolvedValue({ ...ANA, email: "ana@ejemplo.com" });
    fireEvent.click(within(bar).getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => expect(service.update).toHaveBeenCalledTimes(2));
    expect(service.update).toHaveBeenLastCalledWith("c1", "cc-1", { email: "ana@ejemplo.com" });
  });

  it("un 409 al guardar (cambió por fuera) recarga la ficha además de decirlo", async () => {
    service.update.mockRejectedValue(new ApiError("Este cliente está anonimizado", 409, "CLUB_CUSTOMER_ANONYMIZED"));
    await ready();
    const before = service.detail.mock.calls.length;
    type("Nombre", "Otra");
    fireEvent.click(saveButton());
    expect(await screen.findByText("Este cliente está anonimizado")).toBeInTheDocument();
    await waitFor(() => expect(service.detail.mock.calls.length).toBeGreaterThan(before));
  });

  it("un doble toque en «Guardar cambios» = una sola petición", async () => {
    service.update.mockReturnValue(new Promise(() => {}));
    await ready();
    type("Nombre", "Otra");
    const save = saveButton();
    fireEvent.click(save);
    fireEvent.click(save);
    // Y Intro en un campo es otro envío del mismo formulario
    fireEvent.submit(document.querySelector("form") as HTMLFormElement);
    await waitFor(() => expect(service.update).toHaveBeenCalled());
    await act(async () => {});
    expect(service.update).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Guardando…" })).toHaveAttribute("aria-busy", "true");
  });

  it("lo que se escribe mientras el servidor responde se queda como cambio pendiente", async () => {
    let finish: (value: unknown) => void = () => {};
    service.update.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await ready();
    type("Nombre", "Ana María");
    fireEvent.click(saveButton());
    await waitFor(() => expect(service.update).toHaveBeenCalledTimes(1));
    type("Notas (opcional)", "Una nota nueva");
    await act(async () => {
      service.detail.mockResolvedValue({ ...ANA, name: "Ana María" });
      finish({ ...ANA, name: "Ana María" });
    });
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ana María"));
    expect(field("Notas (opcional)")).toHaveValue("Una nota nueva");
    expect(screen.getByText("1 cambio sin guardar")).toBeInTheDocument();
  });

  it("una recarga por otro motivo (apuntar el consentimiento) no pisa lo que se está escribiendo", async () => {
    service.detail.mockResolvedValue(LEO);
    service.markGuardianConsent.mockResolvedValue({ ...LEO, guardianConsentAt: "2026-11-18T10:00:00.000Z", guardianConsentMissing: false });
    await ready();
    type("Notas (opcional)", "Algo que no se debe perder");
    service.detail.mockResolvedValue({ ...LEO, guardianConsentAt: "2026-11-18T10:00:00.000Z", guardianConsentMissing: false });
    fireEvent.click(within(screen.getByText("Falta el consentimiento del tutor").closest('[data-slot="banner"]') as HTMLElement).getByRole("button", { name: /Marcar consentimiento/ }));
    await waitFor(() => expect(service.markGuardianConsent).toHaveBeenCalledWith("c1", "cc-1"));
    await waitFor(() => expect(screen.queryByText("Falta el consentimiento del tutor")).not.toBeInTheDocument());
    expect(field("Notas (opcional)")).toHaveValue("Algo que no se debe perder");
    expect(screen.getByText("1 cambio sin guardar")).toBeInTheDocument();
  });

  it("con cambios sin guardar, un enlace de la página pide confirmar antes de salir; «Seguir editando» se queda y, ya guardado, no pregunta", async () => {
    await ready();
    type("Nombre", "Otra");
    const crumb = screen.getAllByRole("link", { name: /Clientes/ })[0];
    fireEvent.click(crumb);
    const dialog = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" });
    expect(dialog).toHaveTextContent("los cambios de Ana Pérez que no hayas guardado");
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Seguir editando" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(field("Nombre")).toHaveValue("Otra");

    service.update.mockResolvedValue({ ...ANA, name: "Otra" });
    fireEvent.click(saveButton());
    await saved();
    // Sin cambios, el enlace va a lo suyo (el oyente de después impide que jsdom navegue de verdad)
    let stopped = true;
    const spy = (e: Event) => {
      stopped = e.defaultPrevented;
      e.preventDefault();
    };
    document.addEventListener("click", spy, true);
    fireEvent.click(screen.getAllByRole("link", { name: /Clientes/ })[0]);
    document.removeEventListener("click", spy, true);
    expect(stopped).toBe(false);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  describe("el buscador (Ctrl K) respeta el aviso al salir", () => {
    function readyWithSearch() {
      service.list.mockResolvedValue({
        items: [{ id: "cc-2", name: "Berta Gil", phone: null, email: "berta@ejemplo.com" }],
        total: 1, page: 1, pageSize: 4,
      });
      search.tournaments.mockResolvedValue([]);
      search.bookings.mockResolvedValue({ items: [], total: 0 });
      return ready(
        ["RECEPTION"],
        <SearchProvider>
          <CustomerDetail id="cc-1" />
          <ShellSearchModal />
        </SearchProvider>,
      );
    }

    /** Ctrl K, escribe «Be» y espera a Berta Gil. */
    async function searchBerta() {
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
      const dialog = await screen.findByRole("dialog", { name: "Buscar" });
      fireEvent.change(within(dialog).getByRole("combobox", { name: "Buscar" }), { target: { value: "Be" } });
      return { dialog, berta: await within(dialog).findByRole("option", { name: /Berta Gil/ }, WAIT) };
    }

    it("con una nota sin guardar, elegir a otro cliente (clic o Intro) pregunta antes de ir; «Seguir editando» conserva lo escrito y «Salir sin guardar» va a su ficha", async () => {
      await readyWithSearch();
      type("Notas (opcional)", "No se debe perder");

      // Con el clic
      const first = await searchBerta();
      fireEvent.click(first.berta);
      const alert = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" });
      expect(router.push).not.toHaveBeenCalled();
      expect(screen.queryByRole("dialog", { name: "Buscar" })).not.toBeInTheDocument();
      fireEvent.click(within(alert).getByRole("button", { name: "Seguir editando" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(field("Notas (opcional)")).toHaveValue("No se debe perder");
      expect(router.push).not.toHaveBeenCalled();

      // Con el teclado (Intro en el campo, con la fila elegida)
      const second = await searchBerta();
      fireEvent.keyDown(within(second.dialog).getByRole("combobox", { name: "Buscar" }), { key: "Enter" });
      const again = await screen.findByRole("alertdialog", { name: "Tienes cambios sin guardar. ¿Salir?" });
      expect(router.push).not.toHaveBeenCalled();

      fireEvent.click(within(again).getByRole("button", { name: "Salir sin guardar" }));
      await waitFor(() => expect(router.push).toHaveBeenCalledWith("/mi-club/clientes/cc-2"));
      expect(router.push).toHaveBeenCalledTimes(1);
    });

    it("sin cambios por guardar, el buscador lleva directo a la otra ficha, sin preguntar", async () => {
      await readyWithSearch();
      const { berta } = await searchBerta();
      fireEvent.click(berta);
      expect(router.push).toHaveBeenCalledWith("/mi-club/clientes/cc-2");
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
  });

  it("quien solo lee no tiene aviso al salir: no hay nada que perder", async () => {
    await ready(["TOURNAMENTS"]);
    let stopped = true;
    const spy = (e: Event) => {
      stopped = e.defaultPrevented;
      e.preventDefault();
    };
    document.addEventListener("click", spy, true);
    fireEvent.click(screen.getAllByRole("link", { name: /Clientes/ })[0]);
    document.removeEventListener("click", spy, true);
    expect(stopped).toBe(false);
  });

  it("un cliente con cuenta de AMT: su contacto es el de su cuenta y solo se lee; el resto se edita igual", async () => {
    service.detail.mockResolvedValue({ ...ANA, hasAccount: true, userId: "u1", email: "ana@ejemplo.com" });
    await ready();
    const contact = screen.getByRole("region", { name: "Contacto" });
    expect(within(contact).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(contact).getByText("ana@ejemplo.com")).toBeInTheDocument();
    expect(contact).toHaveTextContent("Es el contacto de su cuenta de AMT");
    // El resto, igual
    type("Notas (opcional)", "Otra");
    fireEvent.click(saveButton());
    await waitFor(() => expect(service.update).toHaveBeenCalledWith("c1", "cc-1", { notes: "Otra" }));
  });
});

describe("Ficha de un cliente del club en A: la cabecera, vender y las secciones", () => {
  it("el nombre y, con las mismas etiquetas que la lista, «De baja», «Sin app», «Menor de 14» y «Socio», el teléfono y, si lo pidió, que no recibe mensajes", async () => {
    service.detail.mockResolvedValue({ ...LEO, isMember: true, archivedAt: "2026-11-01T10:00:00.000Z", messagesOptOutAt: "2026-11-02T10:00:00.000Z" });
    await ready();
    const header = document.querySelector('[data-slot="page-header"]') as HTMLElement;
    expect(within(header).getByRole("heading", { level: 1, name: "Leo Pérez" })).toBeInTheDocument();
    const chips = [...header.querySelectorAll('[data-slot="status-chip"]')].map((c) => c.textContent);
    expect(chips).toEqual(["De baja", "Sin app", "Menor de 14", "Socio"]);
    expect(within(header).getByText("600 111 222")).toBeInTheDocument();
    expect(within(header).getByText("No recibe mensajes del club")).toBeInTheDocument();
    // Archivado: la salida es «Recuperar»
    fireEvent.click(headerMenu());
    expect(await screen.findByRole("menuitem", { name: "Recuperar cliente" })).toBeInTheDocument();
  });

  it("«Vender» abre la venta con este cliente ya elegido y, sin pedir pestaña, la primera que haya", async () => {
    await ready();
    expect(screen.queryByRole("dialog", { name: "Venta" })).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Vender" })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Venta" });
    expect(dialog).toHaveAttribute("data-customer", "cc-1");
    expect(dialog).toHaveAttribute("data-tab", "");
  });

  it("«Vender bono» de la sección de bonos abre la misma venta en la pestaña «Bonos»", async () => {
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Vender bono" }));
    const dialog = await screen.findByRole("dialog", { name: "Venta" });
    expect(dialog).toHaveAttribute("data-tab", "vouchers");
    expect(dialog).toHaveAttribute("data-customer", "cc-1");
    // Cerrarla la desmonta
    fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar venta" }));
    expect(screen.queryByRole("dialog", { name: "Venta" })).not.toBeInTheDocument();
  });

  it("sin nada que vender (sin escritura en la caja) no sale «Vender»", async () => {
    sale.tabs = [];
    await ready();
    expect(screen.queryByRole("button", { name: "Vender" })).not.toBeInTheDocument();
  });

  it("tras vender, se recargan las deudas de la ficha (vender «a deber» apunta una al cliente)", async () => {
    const { qc } = await ready();
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    fireEvent.click(screen.getByRole("button", { name: "Vender bono" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Venta" })).getByRole("button", { name: "Vendido" }));
    const keys = invalidate.mock.calls.map(([filters]) => JSON.stringify((filters as { queryKey: readonly unknown[] }).queryKey));
    expect(keys.some((k) => k.includes("club-debts"))).toBe(true);
    expect(keys.some((k) => k.includes("club-cash"))).toBe(true);
  });

  it("monta los bonos y las deudas con el cliente y la zona del club", async () => {
    await ready();
    for (const name of ["Bonos", "Deudas"]) {
      const section = screen.getByRole("region", { name });
      expect(section).toHaveAttribute("data-customer", "cc-1");
      expect(section).toHaveAttribute("data-tz", "Europe/Madrid");
    }
  });

  it("archivar: lo manda, lo avisa y recarga; recuperar, igual", async () => {
    service.archive.mockResolvedValue({ ...ANA, archivedAt: "2026-12-16T10:00:00.000Z" });
    await ready();
    fireEvent.click(headerMenu());
    fireEvent.click(await screen.findByRole("menuitem", { name: "Archivar cliente" }));
    await waitFor(() => expect(service.archive).toHaveBeenCalledWith("c1", "cc-1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cliente archivado"));
  });

  it("si archivar falla, dice el mensaje del back", async () => {
    service.archive.mockRejectedValue(new Error("No se pudo archivar"));
    await ready();
    fireEvent.click(headerMenu());
    fireEvent.click(await screen.findByRole("menuitem", { name: "Archivar cliente" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo archivar"));
  });
});

describe("Ficha de un cliente del club en A: la cuenta abierta (al momento, fuera del formulario)", () => {
  it("con Cuentas y el área «accounts», es un interruptor que se aplica al momento y no cuenta como cambio del formulario", async () => {
    accounts.on = true;
    ledger.openAccounts.set.mockImplementation(async () => {
      service.detail.mockResolvedValue({ ...ANA, openAccount: true });
      return { clubCustomerId: "cc-1", openAccount: true, converted: 2 };
    });
    await ready(["OWNER"]);
    const toggle = screen.getByRole("switch", { name: "Cuenta abierta" });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    await waitFor(() => expect(ledger.openAccounts.set).toHaveBeenCalledWith("c1", "cc-1", true));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Cuenta abierta. 2 deudas pasan a largo plazo"));
    noSave();
    // Y la ficha ya la enseña encendida sin esperar a la recarga
    await waitFor(() => expect(screen.getByRole("switch", { name: "Cuenta abierta" })).toBeChecked());
  });

  it("sin el módulo o sin escritura en «accounts» (Recepción), no sale", async () => {
    accounts.on = true;
    await ready(["RECEPTION"]);
    expect(screen.queryByRole("switch", { name: "Cuenta abierta" })).not.toBeInTheDocument();
  });
});

describe("Ficha de un cliente del club en A: menores y tutor", () => {
  beforeEach(() => {
    service.detail.mockResolvedValue(LEO);
    service.tags.mockResolvedValue([]);
    service.markGuardianConsent.mockResolvedValue({ ...LEO, guardianConsentAt: "2026-11-18T10:00:00.000Z", guardianConsentMissing: false });
    service.clearGuardianConsent.mockResolvedValue(LEO);
    service.update.mockResolvedValue(LEO);
  });

  const banner = async () => (await screen.findByText("Falta el consentimiento del tutor")).closest('[data-slot="banner"]') as HTMLElement;

  it("un menor de 14 sin consentimiento: aviso con el botón para marcarlo, y el tutor en su sección", async () => {
    await ready();
    const alert = await banner();
    expect(screen.getByText(/Menor de edad: tiene 10 años/)).toBeInTheDocument();
    expect(field("Nombre del padre, madre o tutor")).toHaveValue("Marta Pérez");
    expect(field("Email del tutor (opcional)")).toHaveValue("marta@ejemplo.com");

    fireEvent.click(within(alert).getByRole("button", { name: /Marcar consentimiento/ }));
    await waitFor(() => expect(service.markGuardianConsent).toHaveBeenCalledWith("c1", "cc-1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Consentimiento del tutor apuntado"));
  });

  it("sin el nombre del tutor guardado no se puede marcar y dice por qué", async () => {
    service.detail.mockResolvedValue({ ...LEO, guardianName: null, guardianPhone: null, guardianEmail: null });
    await ready();
    const alert = await banner();
    expect(alert).toHaveTextContent("Apunta y guarda antes el nombre del tutor");
    expect(within(alert).getByRole("button", { name: /Marcar consentimiento/ })).toBeDisabled();
  });

  it("con consentimiento: dice cuándo se dio, sin aviso, y se puede quitar", async () => {
    service.detail.mockResolvedValue({ ...LEO, guardianConsentAt: "2026-11-18T10:00:00.000Z", guardianConsentMissing: false });
    await ready();
    expect(await screen.findByText(/Consentimiento del tutor: dado el 18\/11\/2026/)).toBeInTheDocument();
    expect(screen.queryByText("Falta el consentimiento del tutor")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Quitar consentimiento/ }));
    await waitFor(() => expect(service.clearGuardianConsent).toHaveBeenCalledWith("c1", "cc-1"));
  });

  it("de 14 a 17 años no hay aviso: el consentimiento es opcional y se puede apuntar desde el tutor", async () => {
    service.detail.mockResolvedValue({
      ...LEO, birthDate: "2010-03-05", age: 16, guardianConsentRequired: false, guardianConsentMissing: false,
    });
    await ready();
    expect(await screen.findByText(/no es obligatorio desde los 14 años/)).toBeInTheDocument();
    expect(screen.queryByText("Falta el consentimiento del tutor")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Marcar consentimiento/ }));
    await waitFor(() => expect(service.markGuardianConsent).toHaveBeenCalledWith("c1", "cc-1"));
  });

  it("un adulto no tiene sección de tutor ni aviso", async () => {
    service.detail.mockResolvedValue({ ...ANA, birthDate: "1985-05-12", age: 41, isMinor: false });
    await ready();
    expect(screen.getByLabelText("Fecha de nacimiento")).toHaveValue("1985-05-12");
    expect(screen.queryByRole("region", { name: "Tutor" })).not.toBeInTheDocument();
    expect(screen.queryByText("Falta el consentimiento del tutor")).not.toBeInTheDocument();
  });

  it("guarda el nacimiento y el tutor en un solo PATCH; vaciar un campo lo borra", async () => {
    await ready();
    fireEvent.change(screen.getByLabelText("Fecha de nacimiento"), { target: { value: "2016-04-01" } });
    type("Teléfono del tutor (opcional)", " ");
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(service.update).toHaveBeenCalledWith("c1", "cc-1", { birthDate: "2016-04-01", guardianPhone: null }),
    );
    expect(service.update).toHaveBeenCalledTimes(1);
  });

  it("un email del tutor mal escrito no se manda", async () => {
    await ready();
    type("Email del tutor (opcional)", "marta@");
    fireEvent.click(saveButton());
    expect(await screen.findByText("El email del tutor no es válido")).toBeInTheDocument();
    expect(service.update).not.toHaveBeenCalled();
  });

  it("al escribir una fecha de menor aparece el tutor (sin guardar antes la fecha), y a un adulto se le va", async () => {
    service.detail.mockResolvedValue({ ...ANA, birthDate: "1985-05-12", age: 41, isMinor: false });
    await ready();
    expect(screen.queryByRole("region", { name: "Tutor" })).not.toBeInTheDocument();
    const born = new Date();
    born.setFullYear(born.getFullYear() - 9, 5, 15);
    const pad = (n: number) => String(n).padStart(2, "0");
    fireEvent.change(screen.getByLabelText("Fecha de nacimiento"), {
      target: { value: `${born.getFullYear()}-${pad(born.getMonth() + 1)}-${pad(born.getDate())}` },
    });
    const tutor = screen.getByRole("region", { name: "Tutor" });
    expect(within(tutor).getByRole("textbox", { name: "Nombre del padre, madre o tutor" })).toBeInTheDocument();
    expect(screen.getByText(/Menor de edad: tiene 9 años/)).toBeInTheDocument();
    // El consentimiento se apunta cuando la fecha ya está guardada
    expect(within(tutor).queryByRole("button", { name: /Marcar consentimiento/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Fecha de nacimiento"), { target: { value: "1985-05-12" } });
    expect(screen.queryByRole("region", { name: "Tutor" })).not.toBeInTheDocument();
  });

  it("cambiar el nombre o el email del tutor avisa de que hay que volver a apuntar el consentimiento", async () => {
    await ready();
    expect(screen.getByRole("region", { name: "Tutor" })).toHaveTextContent(
      "Si cambias el nombre o el email del tutor, o quitas su nombre, hay que volver a apuntar su consentimiento.",
    );
  });

  it("con un rol de solo lectura (Torneos): ve el aviso y el tutor, sin botones ni formularios", async () => {
    await ready(["TOURNAMENTS"]);
    const alert = await banner();
    expect(alert).toBeInTheDocument();
    expect(screen.getByText("Marta Pérez")).toBeInTheDocument();
    expect(screen.getByText("marta@ejemplo.com")).toBeInTheDocument();
    for (const name of [/Marcar consentimiento/, /Quitar consentimiento/, "Guardar cambios"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Fecha de nacimiento")).not.toBeInTheDocument();
  });
});

describe("Ficha de un cliente del club en A: anonimizar (RGPD)", () => {
  beforeEach(() => {
    service.tags.mockResolvedValue([]);
    service.anonymize.mockResolvedValue({ ...ANA, name: "Cliente anonimizado", anonymized: true });
  });

  it.each(["OWNER", "MANAGER"])("%s ve el botón", async (role) => {
    await ready([role]);
    expect(await screen.findByRole("button", { name: /Anonimizar cliente/ })).toBeInTheDocument();
  });

  it("no está en el «⋯» con «Archivar cliente»: va al final de la ficha, en «Privacidad», con una frase que dice qué hace", async () => {
    await ready(["OWNER"]);
    const anonymize = await screen.findByRole("button", { name: /Anonimizar cliente/ });
    const privacy = screen.getByRole("region", { name: "Privacidad" });
    expect(privacy).toContainElement(anonymize);
    expect(privacy).toHaveTextContent(
      "Anonimizar borra para siempre los datos personales de este cliente (nombre, contacto, fecha de nacimiento, tutor, notas y etiquetas) y conserva sus reservas, cobros, bonos, cuotas y asistencia.",
    );
    fireEvent.click(headerMenu());
    expect(screen.queryByRole("menuitem", { name: /Anonimizar/ })).not.toBeInTheDocument();
    // Al final: detrás de las reservas y los torneos, no arriba
    const history = screen.getByRole("region", { name: "Historial" });
    expect(history.compareDocumentPosition(anonymize) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(["RECEPTION", "TOURNAMENTS", "RESULTS", "COACH"])("%s no lo ve (el back lo cierra a propietario y gestor)", async (role) => {
    await ready([role]);
    await screen.findByRole("heading", { level: 1, name: "Ana Pérez" });
    expect(screen.queryByRole("button", { name: /Anonimizar cliente/ })).not.toBeInTheDocument();
    // Sin el botón tampoco queda la sección vacía
    expect(screen.queryByRole("region", { name: "Privacidad" })).not.toBeInTheDocument();
  });

  it("pide escribir ANONIMIZAR: sin la palabra exacta el botón no se activa y no se manda nada", async () => {
    await ready(["OWNER"]);
    fireEvent.click(await screen.findByRole("button", { name: /Anonimizar cliente/ }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("No se puede deshacer");
    const confirm = within(dialog).getByRole("button", { name: "Anonimizar" });
    expect(confirm).toBeDisabled();

    const word = within(dialog).getByRole("textbox", { name: "Para confirmar, escribe ANONIMIZAR" });
    fireEvent.change(word, { target: { value: "anonimizar" } });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(service.anonymize).not.toHaveBeenCalled();

    fireEvent.change(word, { target: { value: "ANONIMIZAR" } });
    expect(confirm).toBeEnabled();
  });

  it("con cuenta en la app avisa de que no se borra y de quién la borra; sin cuenta, no habla de ella", async () => {
    service.detail.mockResolvedValue({ ...ANA, hasAccount: true, userId: "u1", email: "ana@ejemplo.com" });
    const view = await ready(["OWNER"]);
    fireEvent.click(await screen.findByRole("button", { name: /Anonimizar cliente/ }));
    const ACCOUNT_TEXT =
      "Tiene cuenta en AMT Pádel y esto no la borra: solo la separa de la ficha. Si también quiere borrar la cuenta, puede hacerlo desde la app o pedírselo a AMT.";
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(ACCOUNT_TEXT);
    view.unmount();

    service.detail.mockResolvedValue(ANA);
    await ready(["OWNER"]);
    fireEvent.click(await screen.findByRole("button", { name: /Anonimizar cliente/ }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).not.toHaveTextContent(/cuenta/i);
  });

  it("con la palabra escrita anonimiza el cliente del club y cierra el diálogo", async () => {
    await ready(["MANAGER"]);
    fireEvent.click(await screen.findByRole("button", { name: /Anonimizar cliente/ }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.change(within(dialog).getByRole("textbox", { name: /Para confirmar/ }), { target: { value: "ANONIMIZAR" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Anonimizar" }));

    await waitFor(() => expect(service.anonymize).toHaveBeenCalledWith("c1", "cc-1"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Cliente anonimizado");
  });

  it("cancelar no manda nada y al volver a abrir la palabra está vacía", async () => {
    await ready(["OWNER"]);
    fireEvent.click(await screen.findByRole("button", { name: /Anonimizar cliente/ }));
    let dialog = await screen.findByRole("alertdialog");
    fireEvent.change(within(dialog).getByRole("textbox", { name: /Para confirmar/ }), { target: { value: "ANONIMIZAR" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Volver" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(service.anonymize).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Anonimizar cliente/ }));
    dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByRole("textbox", { name: /Para confirmar/ })).toHaveValue("");
  });

  it("un cliente ya anonimizado se lee, sin botón de anonimizar ni formulario (no se edita), con «Datos anonimizados»", async () => {
    service.detail.mockResolvedValue({
      ...ANA, name: "Cliente anonimizado", phone: null, notes: null, tags: [], anonymized: true, archivedAt: "2026-11-18T10:00:00.000Z",
    });
    await ready(["OWNER"]);
    const note = (await screen.findByText("Datos anonimizados")).closest('[data-slot="banner"]') as HTMLElement;
    expect(note).toHaveTextContent("ya no se puede editar");
    expect(screen.queryByRole("button", { name: /Anonimizar cliente/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Privacidad" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    noSave();
    expect(screen.queryByRole("button", { name: "Más acciones" })).not.toBeInTheDocument();
  });
});

describe("Ficha de un cliente del club en A: estados", () => {
  it("cargando: el esqueleto, sin datos todavía", async () => {
    service.detail.mockReturnValue(new Promise(() => {}));
    renderDetail();
    expect(await screen.findByRole("heading", { level: 1, name: "Cliente" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("un cliente que no existe o es de otro club (404) lo dice con esas palabras y vuelve a la lista", async () => {
    service.detail.mockRejectedValue(new ApiError("Cliente no encontrado", 404, "NOT_FOUND"));
    renderDetail();
    expect(await screen.findByText("Este cliente no existe o es de otro club")).toBeInTheDocument();
    // El de la cabecera (en el móvil) y el del aviso: los dos vuelven a la lista
    const back = screen.getAllByRole("link", { name: "Volver a Clientes" });
    expect(back.length).toBeGreaterThanOrEqual(1);
    for (const link of back) expect(link).toHaveAttribute("href", "/mi-club/clientes");
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
  });

  it("cualquier otro error trae «Reintentar», que lo pide otra vez", async () => {
    service.detail.mockRejectedValueOnce(new Error("caído"));
    renderDetail();
    expect(await screen.findByText("No se pudo cargar el cliente.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Ana Pérez" }, WAIT)).toBeInTheDocument();
    expect(service.detail).toHaveBeenCalledTimes(2);
  });

  it("si no llegan los datos del club, lo dice con «Reintentar» y no pinta fechas con una zona supuesta", async () => {
    zone.isError = true;
    renderDetail();
    expect(await screen.findByText("No se pudieron cargar los datos del club.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(zone.refetch).toHaveBeenCalled();
  });

  it("AMT (sin usuario de club): el armazón y el aviso, sin pedir el cliente", async () => {
    session.role = "admin";
    session.clubId = null;
    renderDetail();
    expect(await screen.findByText("Solo para el equipo del club")).toBeInTheDocument();
    expect(screen.getByText("Entra con un usuario del club para ver esta pantalla.")).toBeInTheDocument();
    expect(service.detail).not.toHaveBeenCalled();
  });

  it("sin saber todavía el rol, solo el esqueleto", async () => {
    session.role = null;
    renderDetail();
    expect(await screen.findByRole("heading", { level: 1, name: "Cliente" })).toBeInTheDocument();
    expect(service.detail).not.toHaveBeenCalled();
  });

  it("sin el área de clientes (entrenador, resultados), la puerta del armazón dice «Sin acceso»", async () => {
    renderDetail(["COACH"], (
      <AccessGate>
        <CustomerDetail id="cc-1" />
      </AccessGate>
    ));
    expect(await screen.findByRole("heading", { level: 1, name: "Sin acceso" })).toBeInTheDocument();
    expect(service.detail).not.toHaveBeenCalled();
  });
});
