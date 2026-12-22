/**
 * «Datos del club» en el diseño nuevo (R5 E1, /mi-club): el formulario del club con su único
 * «Guardar» en el pie fijo (que guarda también los datos fiscales), lo que falta dicho en su
 * campo, solo lectura para quien no escribe la configuración, y la redirección de AMT.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club",
  useRouter: () => ({ replace, push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));
vi.mock("@/components/admin/courts-manager", () => ({ CourtsManager: () => <div data-testid="courts" /> }));
vi.mock("@/components/admin/club-amt-plan-card", () => ({ ClubAmtPlanCard: () => <div data-testid="plan" /> }));
const session = vi.hoisted(() => ({ role: "club" as "club" | "admin" | null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: session.role, clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
const state = vi.hoisted(() => ({ roles: ["OWNER"] as string[] }));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({
    roles: state.roles,
    can: (area: ClubArea, level: "read" | "write" = "read") => canAccess(state.roles as ClubStaffRole[], area, level),
    known: true,
  }),
}));
const clubs = vi.hoisted(() => ({
  findOne: vi.fn(),
  update: vi.fn(),
  fiscal: vi.fn(),
  updateFiscal: vi.fn(),
  uploadLogo: vi.fn(),
}));
vi.mock("@/lib/services/admin", () => ({ adminService: { clubs } }));

import MiClubPage from "../../../app/(a)/mi-club/page";

const CLUB = {
  id: "c1", name: "Club Centro", city: "Madrid", province: "Madrid", address: "Calle Mayor 1", phone: "600111222",
  website: "", instagram: "", facebook: "", tiktok: "", contactEmail: "info@centro.es", timezone: "Europe/Madrid",
  active: true, logoUrl: null,
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MiClubPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  session.role = "club";
  state.roles = ["OWNER"];
  clubs.findOne.mockResolvedValue(CLUB);
  clubs.update.mockImplementation((_id: string, data: object) => Promise.resolve({ ...CLUB, ...data }));
  clubs.fiscal.mockResolvedValue({ legalName: "Centro SL", taxId: "B123", fiscalAddress: null });
  clubs.updateFiscal.mockImplementation((_id: string, data: object) => Promise.resolve(data));
});

describe("Datos del club", () => {
  it("enseña los datos del club, sin pie de «Guardar» mientras no se toca nada", async () => {
    renderPage();
    expect(await screen.findByDisplayValue("Club Centro")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Datos del club" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ciudad")).toHaveValue("Madrid");
    expect(screen.getByLabelText(/^Teléfono/)).toHaveValue("600111222");
    expect(screen.getByText("activo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
    expect(screen.getByTestId("courts")).toBeInTheDocument();
  });

  it("al cambiar algo sale el pie con «1 cambio sin guardar»; «Guardar» manda el club y avisa; «Descartar» lo deshace", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText("Nombre del club"), { target: { value: "  Club Sol  " } });
    expect(await screen.findByText("1 cambio sin guardar")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.getByLabelText("Nombre del club")).toHaveValue("Club Centro");
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Nombre del club"), { target: { value: "  Club Sol  " } });
    fireEvent.click(await screen.findByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(clubs.update).toHaveBeenCalledTimes(1));
    expect(clubs.update).toHaveBeenCalledWith("c1", {
      name: "Club Sol", city: "Madrid", province: "Madrid", address: "Calle Mayor 1", phone: "600111222",
      website: null, instagram: null, facebook: null, tiktok: null, contactEmail: "info@centro.es", timezone: "Europe/Madrid",
    });
    expect(clubs.updateFiscal).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Datos guardados"));
  });

  it("nombre o ciudad vacíos: no se manda nada, cada uno dice lo suyo y el foco va al primero", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText("Nombre del club"), { target: { value: " " } });
    fireEvent.change(screen.getByLabelText("Ciudad"), { target: { value: "" } });
    fireEvent.click(await screen.findByRole("button", { name: "Guardar" }));

    expect(await screen.findByText("El nombre es obligatorio")).toBeInTheDocument();
    expect(screen.getByText("La ciudad es obligatoria")).toBeInTheDocument();
    expect(clubs.update).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByLabelText("Nombre del club")).toHaveFocus());

    fireEvent.change(screen.getByLabelText("Nombre del club"), { target: { value: "Club Sol" } });
    expect(screen.queryByText("El nombre es obligatorio")).not.toBeInTheDocument();
  });

  it("un solo «Guardar» manda el club y los datos fiscales; cada cosa, con su petición", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText("Ciudad"), { target: { value: "Getafe" } });
    fireEvent.change(await screen.findByLabelText("NIF / CIF (opcional)"), { target: { value: " B999 " } });
    expect(await screen.findByText("2 cambios sin guardar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(clubs.update).toHaveBeenCalledWith("c1", expect.objectContaining({ city: "Getafe" })));
    await waitFor(() =>
      expect(clubs.updateFiscal).toHaveBeenCalledWith("c1", { legalName: "Centro SL", taxId: "B999", fiscalAddress: null }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Datos fiscales guardados"));
  });

  it("si solo se cambian los datos fiscales, solo se mandan los fiscales", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText("Dirección fiscal (opcional)"), { target: { value: "Plaza 3" } });
    fireEvent.click(await screen.findByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(clubs.updateFiscal).toHaveBeenCalledTimes(1));
    expect(clubs.update).not.toHaveBeenCalled();
  });

  it("la ayuda de «Zona horaria» dice que manda en todo el club, no solo en los torneos nuevos", async () => {
    renderPage();
    const select = await screen.findByLabelText("Zona horaria");
    expect(select).toHaveAccessibleDescription(
      "La de todo el club: reservas, caja, escuela y ligas, también lo ya creado. Los torneos nuevos la copian al crearse.",
    );
  });

  it("un club pendiente de configurar (sin ciudad) puede guardar solo el NIF: nombre y ciudad solo se exigen si se tocan los datos del club", async () => {
    clubs.findOne.mockResolvedValue({ ...CLUB, name: "Mi club", city: "", active: false });
    renderPage();
    fireEvent.change(await screen.findByLabelText("NIF / CIF (opcional)"), { target: { value: "B999" } });
    fireEvent.click(await screen.findByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(clubs.updateFiscal).toHaveBeenCalledWith("c1", { legalName: "Centro SL", taxId: "B999", fiscalAddress: null }),
    );
    expect(clubs.update).not.toHaveBeenCalled();
    expect(screen.queryByText("La ciudad es obligatoria")).not.toBeInTheDocument();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Datos fiscales guardados"));
  });

  it("tras guardar no se ve el valor viejo: el borrador se suelta cuando llega el club ya guardado", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText("Nombre del club"), { target: { value: "Club Sol" } });
    // La lectura que sigue al guardado (la del refetch) queda en vilo hasta soltarla
    let release!: (club: typeof CLUB) => void;
    clubs.findOne.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    fireEvent.click(await screen.findByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(clubs.update).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(clubs.findOne).toHaveBeenCalledTimes(2));

    // Con el refetch en camino sigue lo escrito (no «Club Centro») y aún no se da por guardado
    expect(screen.getByLabelText("Nombre del club")).toHaveValue("Club Sol");
    expect(toast.success).not.toHaveBeenCalled();

    release({ ...CLUB, name: "Club Sol" });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Datos guardados"));
    expect(screen.getByLabelText("Nombre del club")).toHaveValue("Club Sol");
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("si el refetch de después de guardar falla, el guardado no se queda colgado: se avisa y el pie se va", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText("Nombre del club"), { target: { value: "Club Sol" } });
    clubs.findOne.mockRejectedValueOnce(new Error("500"));
    fireEvent.click(await screen.findByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Datos guardados"));
    expect(clubs.update).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
  });

  it("si el back rechaza el guardado, lo dice encima del pie y no pierde lo escrito", async () => {
    clubs.update.mockRejectedValue(new Error("Ese nombre ya existe"));
    renderPage();
    fireEvent.change(await screen.findByLabelText("Nombre del club"), { target: { value: "Club Sol" } });
    fireEvent.click(await screen.findByRole("button", { name: "Guardar" }));

    expect(await screen.findByText("Ese nombre ya existe")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre del club")).toHaveValue("Club Sol");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();
  });

  it("un club que se activa al guardar lo celebra", async () => {
    clubs.findOne.mockResolvedValue({ ...CLUB, name: "Mi club", active: false });
    clubs.update.mockImplementation((_id: string, data: object) => Promise.resolve({ ...CLUB, ...data, active: true }));
    renderPage();
    expect(await screen.findByText("Tu club está pendiente de configurar")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nombre del club"), { target: { value: "Club Real" } });
    fireEvent.click(await screen.findByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("¡Tu club está activo! Ya aparece en la app."));
  });

  it("si no llegan los datos del club, lo dice y deja reintentar, en vez de enseñar un formulario vacío", async () => {
    clubs.findOne.mockRejectedValueOnce(new Error("500")).mockResolvedValue(CLUB);
    renderPage();
    expect(await screen.findByText("No se pudieron cargar los datos del club.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Nombre del club")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByDisplayValue("Club Centro")).toBeInTheDocument();
  });

  it("recepción (lee la configuración): ve los datos deshabilitados, sin «Guardar», sin logo para cambiar, sin fiscales ni plan", async () => {
    state.roles = ["RECEPTION"];
    renderPage();
    const name = await screen.findByLabelText("Nombre del club");
    expect(name).toBeDisabled();
    expect(screen.getByText(/tu rol no permite cambiarlos/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /logo/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Datos fiscales")).not.toBeInTheDocument();
    expect(screen.queryByTestId("plan")).not.toBeInTheDocument();
    expect(clubs.fiscal).not.toHaveBeenCalled();
  });

  it("propietario y gestor ven los datos fiscales y el plan con AMT", async () => {
    state.roles = ["MANAGER"];
    renderPage();
    expect(await screen.findByText("Datos fiscales")).toBeInTheDocument();
    expect(await screen.findByDisplayValue("Centro SL")).toBeInTheDocument();
    expect(screen.getByTestId("plan")).toBeInTheDocument();
  });

  describe("el logo se sube al elegirlo, sin esperar al «Guardar»", () => {
    const pick = (file: File) =>
      fireEvent.change(screen.getByLabelText("Elegir logo"), { target: { files: [file] } });

    it("un fichero válido se sube y avisa", async () => {
      clubs.uploadLogo.mockResolvedValue({});
      renderPage();
      await screen.findByDisplayValue("Club Centro");
      pick(new File(["x"], "logo.png", { type: "image/png" }));
      await waitFor(() => expect(clubs.uploadLogo).toHaveBeenCalledTimes(1));
      expect(clubs.uploadLogo.mock.calls[0][0]).toBe("c1");
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Logo actualizado"));
    });

    it("otro tipo de fichero o más de 2 MB no se sube", async () => {
      renderPage();
      await screen.findByDisplayValue("Club Centro");
      pick(new File(["x"], "logo.gif", { type: "image/gif" }));
      expect(toast.error).toHaveBeenCalledWith("El logo tiene que ser JPEG, PNG o WEBP");
      pick(new File([new Uint8Array(2 * 1024 * 1024 + 1)], "logo.png", { type: "image/png" }));
      expect(toast.error).toHaveBeenCalledWith("El logo no puede superar 2 MB");
      expect(clubs.uploadLogo).not.toHaveBeenCalled();
    });
  });

  it("AMT (rol admin) no tiene Mi club: lleva a /clubes y no pinta nada", async () => {
    session.role = "admin";
    const { container } = renderPage();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/clubes"));
    expect(container).toBeEmptyDOMElement();
    expect(clubs.findOne).not.toHaveBeenCalled();
  });

  it("no redirige mientras no se sabe el rol", () => {
    session.role = null;
    renderPage();
    expect(replace).not.toHaveBeenCalled();
  });
});
