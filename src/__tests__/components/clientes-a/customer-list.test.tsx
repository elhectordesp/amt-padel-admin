/**
 * Clientes del club en A (R2b E5, T2). Port de `mi-club-clientes-page.test.tsx`:
 * el listado pide al servidor lo que se busca y filtra, «Nuevo cliente» da de alta
 * a quien no tiene la app (con el tutor y el consentimiento de un menor), quien
 * solo lee no ve los botones, y sin el área de clientes la puerta del armazón
 * dice «sin acceso». Se añaden los estados (vacío, sin resultados, error), los
 * filtros y el aviso de AMT.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/mi-club/clientes",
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
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
vi.mock("@/lib/services/admin", () => ({ adminService: { players: { search: vi.fn() } } }));
const service = vi.hoisted(() => ({
  list: vi.fn(),
  tags: vi.fn(),
  create: vi.fn(),
  markGuardianConsent: vi.fn(),
}));
vi.mock("@/lib/services/club-customers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/club-customers")>("@/lib/services/club-customers");
  return { ...actual, clubCustomersService: service };
});

import { CustomerList } from "@/components/admin/clientes-a/customer-list";
import { AccessGate } from "@/components/shell/access-gate";

const ANA = {
  id: "cc-1", clubId: "c1", userId: null, hasAccount: false, name: "Ana Pérez", phone: "600111222", email: null,
  isMember: true, memberNumber: "042", memberSince: "2026-01-10", notes: null, tags: ["profe"],
  source: "MANUAL", archivedAt: null, createdAt: "2026-01-01T00:00:00.000Z",
};

function renderList(roles: string[] = ["OWNER"]) {
  team.roles = roles;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <CustomerList />
    </QueryClientProvider>,
  );
}

const WAIT = { timeout: 5000 };

/** Abre «Nuevo cliente» y devuelve su ventana. */
async function openCreate() {
  fireEvent.click(screen.getByRole("button", { name: /Nuevo cliente/ }));
  return screen.findByRole("dialog", { name: "Nuevo cliente" });
}

/** Una fecha de nacimiento de un niño de 8 años, con margen para cualquier día del año. */
function childBirthDay() {
  const born = new Date();
  born.setFullYear(born.getFullYear() - 8, born.getMonth() - 6, 15);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${born.getFullYear()}-${pad(born.getMonth() + 1)}-${pad(born.getDate())}`;
}

describe("Clientes del club en A", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // jsdom no trae matchMedia: el PC (el filtro de socios es segmentado, no desplegable)
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    session.role = "club";
    session.clubId = "c1";
    service.list.mockResolvedValue({ items: [ANA], total: 1, page: 1, pageSize: 50 });
    service.tags.mockResolvedValue(["profe"]);
    service.create.mockResolvedValue({ ...ANA, id: "cc-2" });
  });

  it("lista los clientes con su socio y etiquetas, y la búsqueda se pide al servidor", async () => {
    renderList();
    const ana = (await screen.findByText("Ana Pérez", {}, WAIT)).closest("tr")!;
    expect(within(ana).getByText("Socio")).toBeInTheDocument();
    expect(within(ana).getByText("042")).toBeInTheDocument();
    expect(within(ana).getByText("Sin app")).toBeInTheDocument();
    expect(within(ana).getByText("profe")).toBeInTheDocument();
    expect(within(ana).getByRole("link", { name: /Ana Pérez/ })).toHaveAttribute("href", "/mi-club/clientes/cc-1");
    expect(screen.getByText("1 cliente")).toBeInTheDocument();
    expect(service.list).toHaveBeenCalledWith("c1", expect.objectContaining({ page: 1 }));

    fireEvent.change(screen.getByLabelText("Buscar clientes"), { target: { value: "ana" } });
    await waitFor(() => expect(service.list).toHaveBeenCalledWith("c1", expect.objectContaining({ q: "ana", page: 1 })), WAIT);
  });

  it("los filtros de socio, etiqueta y archivados se piden al servidor y vuelven a la primera página", async () => {
    renderList();
    await screen.findByText("Ana Pérez", {}, WAIT);

    fireEvent.click(within(screen.getByRole("group", { name: "Filtrar por socios" })).getByRole("button", { name: "Socios" }));
    await waitFor(() => expect(service.list).toHaveBeenLastCalledWith("c1", expect.objectContaining({ member: "true", page: 1 })), WAIT);
    fireEvent.click(within(screen.getByRole("group", { name: "Filtrar por socios" })).getByRole("button", { name: "No socios" }));
    await waitFor(() => expect(service.list).toHaveBeenLastCalledWith("c1", expect.objectContaining({ member: "false" })), WAIT);

    await screen.findByRole("option", { name: "profe" }, WAIT);
    fireEvent.change(screen.getByLabelText("Etiqueta"), { target: { value: "profe" } });
    await waitFor(() => expect(service.list).toHaveBeenLastCalledWith("c1", expect.objectContaining({ tag: "profe" })), WAIT);

    fireEvent.click(screen.getByRole("checkbox", { name: "Ver archivados" }));
    await waitFor(() => expect(service.list).toHaveBeenLastCalledWith("c1", expect.objectContaining({ archived: "true" })), WAIT);
  });

  it("Nuevo cliente: solo el nombre es obligatorio; sin teléfono ni email avisa, pero lo da de alta", async () => {
    renderList();
    await screen.findByText("Ana Pérez", {}, WAIT);
    const dialog = await openCreate();
    const name = within(dialog).getByLabelText("Nombre");
    const submit = () => fireEvent.click(within(dialog).getByRole("button", { name: "Añadir cliente" }));

    // Sin nombre no se manda, y el aviso de contacto aún no sale
    submit();
    expect(await within(dialog).findByText("Escribe el nombre")).toBeInTheDocument();
    expect(service.create).not.toHaveBeenCalled();
    expect(within(dialog).queryByText(/Sin teléfono ni email no podrás escribirle/)).not.toBeInTheDocument();

    // Con nombre y sin teléfono ni email: aviso bajo los campos y se da de alta igualmente
    fireEvent.change(name, { target: { value: "  Luis Gómez " } });
    expect(within(dialog).getByText("Sin teléfono ni email no podrás escribirle desde el club.")).toBeInTheDocument();
    submit();
    await waitFor(() => expect(service.create).toHaveBeenCalledWith("c1", { name: "Luis Gómez", phone: undefined, email: undefined }), WAIT);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/mi-club/clientes/cc-2"), WAIT);
  });

  it("Nuevo cliente: con un teléfono el aviso de contacto se va y el teléfono viaja limpio", async () => {
    renderList();
    await screen.findByText("Ana Pérez", {}, WAIT);
    const dialog = await openCreate();
    const submit = () => fireEvent.click(within(dialog).getByRole("button", { name: "Añadir cliente" }));

    fireEvent.change(within(dialog).getByLabelText("Nombre"), { target: { value: "  Luis Gómez " } });
    expect(within(dialog).getByText(/Sin teléfono ni email no podrás escribirle/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Teléfono (opcional)"), { target: { value: " 699000111 " } });
    expect(within(dialog).queryByText(/Sin teléfono ni email no podrás escribirle/)).not.toBeInTheDocument();
    submit();
    await waitFor(() => expect(service.create).toHaveBeenCalledWith("c1", { name: "Luis Gómez", phone: "699000111", email: undefined }), WAIT);
  });

  it("marca a los menores y avisa de los menores de 14 a los que falta el consentimiento del tutor", async () => {
    service.list.mockResolvedValue({
      items: [
        ANA,
        { ...ANA, id: "cc-3", name: "Leo Pérez", isMinor: true, guardianConsentMissing: true },
        { ...ANA, id: "cc-4", name: "Nico Gil", isMinor: true, guardianConsentMissing: false },
      ],
      total: 3, page: 1, pageSize: 50,
    });
    renderList();
    const leo = (await screen.findByText("Leo Pérez", {}, WAIT)).closest("tr")!;
    expect(within(leo).getByText("Menor de 14")).toBeInTheDocument();
    expect(within(leo).getByText("Falta el consentimiento del tutor")).toBeInTheDocument();

    const nico = screen.getByText("Nico Gil").closest("tr")!;
    expect(within(nico).getByText("Menor")).toBeInTheDocument();
    expect(within(nico).queryByText("Falta el consentimiento del tutor")).not.toBeInTheDocument();

    const ana = screen.getByText("Ana Pérez").closest("tr")!;
    expect(within(ana).queryByText("Menor")).not.toBeInTheDocument();
  });

  it("enseña «De baja» en el archivado y «Cuenta abierta» en quien la tiene", async () => {
    service.list.mockResolvedValue({
      items: [
        { ...ANA, id: "cc-5", name: "Rodri Sanz", archivedAt: "2026-03-01T00:00:00.000Z" },
        { ...ANA, id: "cc-6", name: "Club Pádel Ribera", openAccount: true },
      ],
      total: 2, page: 1, pageSize: 50,
    });
    renderList();
    const rodri = (await screen.findByText("Rodri Sanz", {}, WAIT)).closest("tr")!;
    expect(within(rodri).getByText("De baja")).toBeInTheDocument();
    expect(within(rodri).queryByText("Cuenta abierta")).not.toBeInTheDocument();
    const ribera = screen.getByText("Club Pádel Ribera").closest("tr")!;
    expect(within(ribera).getByText("Cuenta abierta")).toBeInTheDocument();
    expect(within(ribera).queryByText("De baja")).not.toBeInTheDocument();
  });

  it("Nuevo cliente con fecha de nacimiento de menor: pide el tutor y deja constancia de su consentimiento", async () => {
    renderList();
    await screen.findByText("Ana Pérez", {}, WAIT);
    const dialog = await openCreate();
    const submit = () => fireEvent.click(within(dialog).getByRole("button", { name: "Añadir cliente" }));

    // Sin fecha de nacimiento (o adulto) no hay sección de tutor
    expect(within(dialog).queryByLabelText("Nombre del padre, madre o tutor")).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Nombre"), { target: { value: "Leo Pérez" } });
    fireEvent.change(within(dialog).getByLabelText(/Fecha de nacimiento/), { target: { value: "1990-01-01" } });
    expect(within(dialog).queryByLabelText("Nombre del padre, madre o tutor")).not.toBeInTheDocument();

    // Un niño de 8 años
    const day = childBirthDay();
    fireEvent.change(within(dialog).getByLabelText(/Fecha de nacimiento/), { target: { value: day } });
    expect(await within(dialog).findByLabelText("Nombre del padre, madre o tutor")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Es obligatorio por debajo de 14 años");

    // Sin teléfono ni email suyos ni del tutor, se avisa pero no se bloquea; con el del tutor, el aviso se va
    expect(within(dialog).getByText(/Sin teléfono ni email no podrás escribirle/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/Email del tutor/), { target: { value: "marta@ejemplo.com" } });
    expect(within(dialog).queryByText(/Sin teléfono ni email no podrás escribirle/)).not.toBeInTheDocument();

    // El consentimiento sin nombre del tutor no se manda
    fireEvent.click(within(dialog).getByRole("checkbox"));
    submit();
    expect(await within(dialog).findByText(/nombre del tutor/)).toBeInTheDocument();
    expect(service.create).not.toHaveBeenCalled();

    service.markGuardianConsent.mockResolvedValue({ ...ANA, id: "cc-2" });
    fireEvent.change(within(dialog).getByLabelText("Nombre del padre, madre o tutor"), { target: { value: " Marta Pérez " } });
    submit();
    await waitFor(
      () =>
        expect(service.create).toHaveBeenCalledWith("c1", {
          name: "Leo Pérez", birthDate: day, guardianName: "Marta Pérez", guardianEmail: "marta@ejemplo.com",
        }),
      WAIT,
    );
    await waitFor(() => expect(service.markGuardianConsent).toHaveBeenCalledWith("c1", "cc-2"), WAIT);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/mi-club/clientes/cc-2"), WAIT);
  });

  it("si falla apuntar el consentimiento al dar de alta, el cliente queda creado y se avisa", async () => {
    service.markGuardianConsent.mockRejectedValue(new Error("Sin conexión"));
    renderList();
    await screen.findByText("Ana Pérez", {}, WAIT);
    const dialog = await openCreate();
    fireEvent.change(within(dialog).getByLabelText("Nombre"), { target: { value: "Leo Pérez" } });
    fireEvent.change(within(dialog).getByLabelText("Teléfono (opcional)"), { target: { value: "699000111" } });
    fireEvent.change(within(dialog).getByLabelText(/Fecha de nacimiento/), { target: { value: childBirthDay() } });
    fireEvent.change(await within(dialog).findByLabelText("Nombre del padre, madre o tutor"), { target: { value: "Marta Pérez" } });
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Añadir cliente" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("no se pudo apuntar el consentimiento")), WAIT);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/mi-club/clientes/cc-2"), WAIT);
  });

  it("con un rol de solo lectura (Torneos) se ven los clientes, sin «Nuevo cliente» ni «Importar»", async () => {
    renderList(["TOURNAMENTS"]);
    expect(await screen.findByText("Ana Pérez", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Nuevo cliente/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Importar/ })).not.toBeInTheDocument();
  });

  it("con escritura (Recepción) están «Nuevo cliente» e «Importar»", async () => {
    renderList(["RECEPTION"]);
    await screen.findByText("Ana Pérez", {}, WAIT);
    expect(screen.getByRole("button", { name: /Nuevo cliente/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Importar/ })).toBeInTheDocument();
  });

  it("«Importar» abre la ventana de la importación", async () => {
    renderList(["RECEPTION"]);
    await screen.findByText("Ana Pérez", {}, WAIT);
    fireEvent.click(screen.getByRole("button", { name: /Importar/ }));
    expect(await screen.findByRole("dialog", { name: "Importar clientes" })).toBeInTheDocument();
  });

  describe("estados", () => {
    it("sin clientes: «Aún no hay clientes», con «Nuevo cliente» para quien escribe", async () => {
      service.list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 });
      renderList();
      expect(await screen.findByText("Aún no hay clientes", {}, WAIT)).toBeInTheDocument();
      expect(screen.getByText(/o los añades tú/)).toBeInTheDocument();
      // La cabecera y el estado vacío llevan el mismo botón
      expect(screen.getAllByRole("button", { name: "Nuevo cliente" })).toHaveLength(2);
      fireEvent.click(screen.getAllByRole("button", { name: "Nuevo cliente" })[1]);
      expect(await screen.findByRole("dialog", { name: "Nuevo cliente" })).toBeInTheDocument();
    });

    it("sin clientes y solo lectura: el aviso no ofrece añadir", async () => {
      service.list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 });
      renderList(["TOURNAMENTS"]);
      expect(await screen.findByText("Aún no hay clientes", {}, WAIT)).toBeInTheDocument();
      expect(screen.queryByText(/o los añades tú/)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Nuevo cliente/ })).not.toBeInTheDocument();
    });

    it("una búsqueda sin resultados dice «Nadie con…» y «Quitar filtros» la deshace", async () => {
      renderList();
      await screen.findByText("Ana Pérez", {}, WAIT);
      service.list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 });
      fireEvent.change(screen.getByLabelText("Buscar clientes"), { target: { value: "zzz" } });
      expect(await screen.findByText('Nadie con "zzz"', {}, WAIT)).toBeInTheDocument();

      service.list.mockResolvedValue({ items: [ANA], total: 1, page: 1, pageSize: 50 });
      fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
      expect(await screen.findByText("Ana Pérez", {}, WAIT)).toBeInTheDocument();
      expect(screen.getByLabelText("Buscar clientes")).toHaveValue("");
    });

    it("si no llega la lista, lo dice y «Reintentar» la pide otra vez", async () => {
      service.list.mockRejectedValueOnce(new Error("boom"));
      renderList();
      expect(await screen.findByText("No se pudieron cargar los clientes.", {}, WAIT)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
      expect(await screen.findByText("Ana Pérez", {}, WAIT)).toBeInTheDocument();
    });

    it("quien no es de un club (AMT) ve el armazón y el aviso, y no se piden clientes", () => {
      session.role = "admin";
      session.clubId = null;
      renderList();
      expect(screen.getByText("Solo para el equipo del club")).toBeInTheDocument();
      expect(screen.getByText("Entra con un usuario del club para ver esta pantalla.")).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Clientes" })).toBeInTheDocument();
      expect(service.list).not.toHaveBeenCalled();
      expect(service.tags).not.toHaveBeenCalled();
    });

    it("mientras no se sabe el rol, un esqueleto y ninguna petición", () => {
      session.role = null;
      session.clubId = null;
      renderList();
      expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
      expect(service.list).not.toHaveBeenCalled();
    });
  });

  describe("sin el área de clientes", () => {
    it.each([["COACH"], ["RESULTS"]])("el rol %s ve «sin acceso» y la lista ni se monta", async (role) => {
      team.roles = [role];
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <AccessGate>
            <CustomerList />
          </AccessGate>
        </QueryClientProvider>,
      );
      expect(await screen.findByText("Tu rol en este club no da acceso a esta sección")).toBeInTheDocument();
      expect(screen.queryByLabelText("Buscar clientes")).not.toBeInTheDocument();
      expect(service.list).not.toHaveBeenCalled();
    });
  });
});
