/**
 * Extras de las reservas en el diseño nuevo (R5 E1): tabla con lo que el club ofrece con cada
 * reserva; el alta y la edición, en una ventana; borrar es desactivar. Sin permiso de escritura
 * en la configuración, solo se lee.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/mi-club/reservas/extras",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const session = vi.hoisted(() => ({ role: "club" as "club" | "admin" | null }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: session.role, clubId: "c1" }),
  isClub: (r: string | null) => r === "club",
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
const accessMock = vi.hoisted(() => ({ can: vi.fn() }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: accessMock.can, known: true }) }));
const svc = vi.hoisted(() => ({
  extras: { list: vi.fn(), create: vi.fn(), update: vi.fn(), deactivate: vi.fn() },
}));
vi.mock("@/lib/services/bookings", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/bookings")>("@/lib/services/bookings");
  return { ...actual, bookingsService: svc };
});

import ExtrasPage from "../../../app/(a)/mi-club/reservas/extras/page";
import { toast } from "@/lib/toast";

const LUZ = { id: "x1", clubId: "c1", name: "Luz", description: "Iluminación", priceCents: 300, mandatory: false, autoApplyAfterSunset: true, active: true, displayOrder: 0 };
const PALAS = { id: "x2", clubId: "c1", name: "Palas", description: null, priceCents: 250, mandatory: true, autoApplyAfterSunset: false, active: false, displayOrder: 1 };

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ExtrasPage />
    </QueryClientProvider>,
  );
}

describe("Extras de las reservas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    accessMock.can.mockReturnValue(true);
    svc.extras.list.mockResolvedValue([LUZ, PALAS]);
    svc.extras.create.mockResolvedValue({});
    svc.extras.update.mockResolvedValue({});
    svc.extras.deactivate.mockResolvedValue({});
  });

  it("lista cada extra con su precio, su descripción y sus marcas (obligatorio, al anochecer, inactivo)", async () => {
    renderPage();
    const luz = within(await screen.findByRole("row", { name: /Luz/ }));
    expect(luz.getByText("3,00 €")).toBeInTheDocument();
    expect(luz.getByText("Iluminación")).toBeInTheDocument();
    expect(luz.getByText("Al anochecer")).toBeInTheDocument();
    const palas = within(screen.getByRole("row", { name: /Palas/ }));
    expect(palas.getByText("Obligatorio")).toBeInTheDocument();
    expect(palas.getByText("Inactivo")).toBeInTheDocument();
    expect(screen.getByText("2 extras configurados")).toBeInTheDocument();
    // Uno inactivo ya no se puede desactivar
    expect(screen.getByRole("button", { name: "Desactivar Luz" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desactivar Palas" })).not.toBeInTheDocument();
  });

  it("un extra nuevo: el precio en euros sale en céntimos, con la descripción vacía sin mandarla", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Nuevo extra/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Nuevo extra" }));
    fireEvent.change(dialog.getByLabelText("Nombre"), { target: { value: " Climatización " } });
    fireEvent.change(dialog.getByLabelText("Precio (€)"), { target: { value: "4.5" } });
    fireEvent.click(dialog.getByRole("checkbox", { name: "Obligatorio" }));
    // El «Activo» solo se ofrece al editar
    expect(dialog.queryByRole("checkbox", { name: "Activo" })).not.toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(svc.extras.create).toHaveBeenCalledWith("c1", {
        name: "Climatización",
        description: undefined,
        priceCents: 450,
        mandatory: true,
        autoApplyAfterSunset: false,
        displayOrder: 0,
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Extra creado");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("sin nombre no se manda y se dice en el campo", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Nuevo extra/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Nuevo extra" }));
    fireEvent.click(dialog.getByRole("button", { name: "Guardar" }));
    expect(await dialog.findByText("El nombre es obligatorio")).toBeInTheDocument();
    expect(svc.extras.create).not.toHaveBeenCalled();
    fireEvent.change(dialog.getByLabelText("Nombre"), { target: { value: "Luz" } });
    expect(dialog.queryByText("El nombre es obligatorio")).not.toBeInTheDocument();
  });

  it("sin precio no se manda (no se guarda a 0 € sin avisar): se dice en el campo, con el foco, y se quita al escribirlo", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Nuevo extra/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Nuevo extra" }));
    fireEvent.change(dialog.getByLabelText("Nombre"), { target: { value: "Luz" } });
    fireEvent.change(dialog.getByLabelText("Precio (€)"), { target: { value: "" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar" }));

    expect(await dialog.findByText("Pon el precio del extra (0 si es gratis).")).toBeInTheDocument();
    expect(svc.extras.create).not.toHaveBeenCalled();
    expect(dialog.getByLabelText("Precio (€)")).toHaveFocus();
    expect(dialog.getByLabelText("Precio (€)")).toBeInvalid();

    fireEvent.change(dialog.getByLabelText("Precio (€)"), { target: { value: "2" } });
    expect(dialog.queryByText("Pon el precio del extra (0 si es gratis).")).not.toBeInTheDocument();
  });

  it("sin nombre y sin precio dice las dos cosas y lleva el foco al nombre", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Nuevo extra/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Nuevo extra" }));
    fireEvent.change(dialog.getByLabelText("Precio (€)"), { target: { value: "" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar" }));

    expect(await dialog.findByText("El nombre es obligatorio")).toBeInTheDocument();
    expect(dialog.getByText("Pon el precio del extra (0 si es gratis).")).toBeInTheDocument();
    expect(dialog.getByLabelText("Nombre")).toHaveFocus();
    expect(svc.extras.create).not.toHaveBeenCalled();
  });

  it("el precio con decimales se manda en céntimos, y un 0 escrito a mano sigue siendo válido (gratis)", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Nuevo extra/ }));
    let dialog = within(await screen.findByRole("dialog", { name: "Nuevo extra" }));
    fireEvent.change(dialog.getByLabelText("Nombre"), { target: { value: "Palas" } });
    fireEvent.change(dialog.getByLabelText("Precio (€)"), { target: { value: "1.50" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(svc.extras.create).toHaveBeenCalledTimes(1));
    expect(svc.extras.create.mock.calls[0][1]).toMatchObject({ name: "Palas", priceCents: 150 });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /Nuevo extra/ }));
    dialog = within(await screen.findByRole("dialog", { name: "Nuevo extra" }));
    fireEvent.change(dialog.getByLabelText("Nombre"), { target: { value: "Agua" } });
    fireEvent.change(dialog.getByLabelText("Precio (€)"), { target: { value: "0" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(svc.extras.create).toHaveBeenCalledTimes(2));
    expect(svc.extras.create.mock.calls[1][1]).toMatchObject({ name: "Agua", priceCents: 0 });
  });

  it("editar carga los valores del extra y manda el cambio a ese, con su «Activo»", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Editar Palas" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Editar extra" }));
    expect(dialog.getByLabelText("Nombre")).toHaveValue("Palas");
    expect(dialog.getByLabelText("Precio (€)")).toHaveValue(2.5);
    expect(dialog.getByRole("checkbox", { name: "Activo" })).not.toBeChecked();
    fireEvent.click(dialog.getByRole("checkbox", { name: "Activo" }));
    fireEvent.click(dialog.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(svc.extras.update).toHaveBeenCalledWith("c1", "x2", {
        name: "Palas",
        description: undefined,
        priceCents: 250,
        mandatory: true,
        autoApplyAfterSunset: false,
        active: true,
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Extra actualizado");
  });

  it("si el back rechaza el guardado, lo dice y la ventana sigue abierta con lo escrito", async () => {
    svc.extras.create.mockRejectedValue({ response: { data: { message: "Ya hay un extra con ese nombre" } } });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Nuevo extra/ }));
    const dialog = within(await screen.findByRole("dialog", { name: "Nuevo extra" }));
    fireEvent.change(dialog.getByLabelText("Nombre"), { target: { value: "Luz" } });
    fireEvent.click(dialog.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ya hay un extra con ese nombre"));
    expect(dialog.getByLabelText("Nombre")).toHaveValue("Luz");
  });

  it("desactivar manda esa baja y avisa", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Desactivar Luz" }));
    await waitFor(() => expect(svc.extras.deactivate).toHaveBeenCalledWith("c1", "x1"));
    expect(toast.success).toHaveBeenCalledWith("Extra desactivado");
  });

  it("si no se puede desactivar, lo dice", async () => {
    svc.extras.deactivate.mockRejectedValue({ response: { data: { message: "No se puede" } } });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Desactivar Luz" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se puede"));
  });

  it("sin extras lo dice y ofrece el primero", async () => {
    svc.extras.list.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("Sin extras todavía")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Nuevo extra/ }));
    expect(await screen.findByRole("dialog", { name: "Nuevo extra" })).toBeInTheDocument();
  });

  it("si no llegan los extras, no enseña una lista vacía: error con «Reintentar»", async () => {
    svc.extras.list.mockRejectedValueOnce(new Error("caído"));
    renderPage();
    expect(await screen.findByText("No se pudieron cargar los extras.")).toBeInTheDocument();
    expect(screen.queryByText("Sin extras todavía")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByText("Luz")).toBeInTheDocument();
  });

  it("quien no es de un club ve el aviso, sin pedir los extras", async () => {
    session.role = "admin";
    renderPage();
    expect(await screen.findByText("Solo para el equipo del club")).toBeInTheDocument();
    expect(svc.extras.list).not.toHaveBeenCalled();
  });

  it("solo lectura: se ven los extras, con el aviso, sin crear, editar ni desactivar", async () => {
    accessMock.can.mockImplementation((_area: string, level = "read") => level === "read");
    renderPage();
    expect(await screen.findByText("Luz")).toBeInTheDocument();
    expect(screen.getByText(/tu rol no permite cambiarlos/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Nuevo extra/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Editar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Desactivar/ })).not.toBeInTheDocument();
    expect(accessMock.can).toHaveBeenCalledWith("settings", "write");
  });
});
