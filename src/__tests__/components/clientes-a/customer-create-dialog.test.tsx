/**
 * «Nuevo cliente» en A (R2b E5). Port de `club-customer-create-dialog.test.tsx`:
 * el aviso de duplicados antes de crear (por teléfono o email y, sin ninguno de
 * los dos, por nombre), que es la única barrera porque el back no lo comprueba
 * para los clientes sin cuenta. Se añaden el modo «Tiene la app» (el selector de
 * persona con el buscador de jugadores, sin alta), el alta sin cuenta que
 * propone el back, las validaciones y el doble toque.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const players = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({ adminService: { players } }));
const svc = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), markGuardianConsent: vi.fn() }));
vi.mock("@/lib/services/club-customers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/services/club-customers")>("@/lib/services/club-customers");
  return { ...actual, clubCustomersService: svc };
});

import { CustomerCreateDialog } from "@/components/admin/clientes-a/customer-create-dialog";
import { ApiError } from "@/lib/api";

const SARA = { id: "k1", name: "Sara Díaz", phone: "600 11 22 33", email: "sara@x.es" };
const WAIT = { timeout: 5000 };

async function renderDialog(onDone = vi.fn(), onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <CustomerCreateDialog clubId="c1" onClose={onClose} onDone={onDone} />
    </QueryClientProvider>,
  );
  await screen.findByRole("dialog", { name: "Nuevo cliente" });
  return onDone;
}

const submitButton = () => screen.getByRole("button", { name: /Añadir cliente|Crear de todos modos/ });

function fill(name: string, phone: string) {
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Teléfono (opcional)"), { target: { value: phone } });
  fireEvent.click(screen.getByRole("button", { name: "Añadir cliente" }));
}

describe("Nuevo cliente: duplicados", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    svc.create.mockResolvedValue({ id: "nuevo", name: "Sara" });
  });

  it("con el mismo teléfono avisa, no crea y deja abrir la ficha existente", async () => {
    svc.list.mockResolvedValue({ items: [SARA], total: 1, page: 1, pageSize: 20 });
    const onDone = await renderDialog();
    fill("Sara Alumna", "600112233");
    expect(await screen.findByText(/Ya hay un cliente con ese teléfono o email/)).toBeInTheDocument();
    expect(svc.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Abrir ficha" }));
    expect(onDone).toHaveBeenCalledWith(SARA);
  });

  it("avisa también de quien está de baja, marcado «De baja», y deja abrir su ficha", async () => {
    const baja = { ...SARA, archivedAt: "2026-05-01T00:00:00.000Z" };
    svc.list.mockImplementation(async (_club: string, params: { archived?: string }) => ({
      items: params.archived === "true" ? [baja] : [],
      total: params.archived === "true" ? 1 : 0,
      page: 1,
      pageSize: 20,
    }));
    const onDone = await renderDialog();
    fill("Sara Alumna", "600112233");
    expect(await screen.findByText(/Ya hay un cliente con ese teléfono o email/)).toBeInTheDocument();
    expect(screen.getByText(/Sara Díaz · 600 11 22 33 · sara@x\.es · De baja/)).toBeInTheDocument();
    expect(svc.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Abrir ficha" }));
    expect(onDone).toHaveBeenCalledWith(baja);
  });

  it("«Crear de todos modos» sí lo crea", async () => {
    svc.list.mockResolvedValue({ items: [SARA], total: 1, page: 1, pageSize: 20 });
    await renderDialog();
    fill("Sara Alumna", "600112233");
    fireEvent.click(await screen.findByRole("button", { name: "Crear de todos modos" }));
    await waitFor(() => expect(svc.create).toHaveBeenCalled());
  });

  it("sin coincidencia exacta crea sin avisar", async () => {
    svc.list.mockResolvedValue({ items: [{ ...SARA, phone: "699000000" }], total: 1, page: 1, pageSize: 20 });
    await renderDialog();
    fill("Sara Alumna", "600112233");
    await waitFor(() => expect(svc.create).toHaveBeenCalled());
  });
});

describe("Nuevo cliente sin teléfono ni email: duplicados por nombre", () => {
  const SARA_SIN_CONTACTO = { id: "k2", name: "Sara Díaz", phone: null, email: null };

  beforeEach(() => {
    vi.clearAllMocks();
    svc.create.mockResolvedValue({ id: "nuevo", name: "Sara" });
  });

  it("con el mismo nombre (sin mirar tildes, mayúsculas ni espacios) avisa, no crea y busca por ese nombre", async () => {
    svc.list.mockResolvedValue({ items: [SARA_SIN_CONTACTO], total: 1, page: 1, pageSize: 20 });
    const onDone = await renderDialog();
    fill("  sara   DIAZ ", "");
    expect(await screen.findByText("Ya hay un cliente con ese nombre:")).toBeInTheDocument();
    expect(screen.queryByText(/ese teléfono o email/)).not.toBeInTheDocument();
    expect(svc.list).toHaveBeenCalledWith("c1", { q: "sara diaz", pageSize: 20 });
    expect(svc.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Abrir ficha" }));
    expect(onDone).toHaveBeenCalledWith(SARA_SIN_CONTACTO);
  });

  it("«Crear de todos modos» sí lo crea", async () => {
    svc.list.mockResolvedValue({ items: [SARA_SIN_CONTACTO], total: 1, page: 1, pageSize: 20 });
    await renderDialog();
    fill("Sara Díaz", "");
    fireEvent.click(await screen.findByRole("button", { name: "Crear de todos modos" }));
    await waitFor(() => expect(svc.create).toHaveBeenCalledWith("c1", { name: "Sara Díaz", phone: undefined, email: undefined }));
  });

  it("un nombre solo parecido (el buscador también devuelve los que lo contienen) crea sin avisar", async () => {
    svc.list.mockResolvedValue({
      items: [{ ...SARA_SIN_CONTACTO, name: "Sara Díaz Pérez" }, { ...SARA_SIN_CONTACTO, id: "k3", name: "Rosa Sara Díaz" }],
      total: 2,
      page: 1,
      pageSize: 20,
    });
    await renderDialog();
    fill("Sara Díaz", "");
    await waitFor(() => expect(svc.create).toHaveBeenCalled());
    expect(screen.queryByText(/Ya hay un cliente/)).not.toBeInTheDocument();
  });

  it("si cambia el nombre, el aviso desaparece y se vuelve a comprobar con el nuevo", async () => {
    svc.list.mockResolvedValue({ items: [SARA_SIN_CONTACTO], total: 1, page: 1, pageSize: 20 });
    await renderDialog();
    fill("Sara Díaz", "");
    await screen.findByText("Ya hay un cliente con ese nombre:");
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Sara Díaz López" } });
    expect(screen.queryByText(/Ya hay un cliente/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Añadir cliente" }));
    await waitFor(() => expect(svc.create).toHaveBeenCalled());
    expect(svc.list).toHaveBeenCalledWith("c1", { q: "sara diaz lopez", pageSize: 20 });
    expect(svc.list).toHaveBeenLastCalledWith("c1", { q: "sara diaz lopez", pageSize: 20, archived: "true" });
  });

  it("si la comprobación falla, no bloquea el alta", async () => {
    svc.list.mockRejectedValue(new Error("sin conexión"));
    await renderDialog();
    fill("Sara Díaz", "");
    await waitFor(() => expect(svc.create).toHaveBeenCalled());
  });

  it("con teléfono sigue avisando por el teléfono, no por el nombre", async () => {
    svc.list.mockResolvedValue({ items: [SARA], total: 1, page: 1, pageSize: 20 });
    await renderDialog();
    fill("Sara Díaz", "600112233");
    expect(await screen.findByText(/Ya hay un cliente con ese teléfono o email/)).toBeInTheDocument();
    expect(screen.queryByText("Ya hay un cliente con ese nombre:")).not.toBeInTheDocument();
  });
});

describe("Nuevo cliente: cerrar con cambios sin guardar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    players.search.mockResolvedValue([]);
  });

  it("sin escribir nada, Escape cierra sin preguntar; tampoco cuenta como cambio solo pasar a «Tiene la app»", async () => {
    const onClose = vi.fn();
    await renderDialog(vi.fn(), onClose);
    fireEvent.click(screen.getByRole("radio", { name: "Tiene la app" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("¿Descartar los cambios?")).not.toBeInTheDocument();
  });

  it("con algo escrito, Escape pregunta antes de descartar y no cierra", async () => {
    const onClose = vi.fn();
    await renderDialog(vi.fn(), onClose);
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Luis" } });
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByText("¿Descartar los cambios?")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("en «Tiene la app», elegir a alguien sí es un cambio que preguntar", async () => {
    players.search.mockResolvedValue([{ id: "u9", name: "Ana Jugadora", email: "ana@x.es", phone: "611222333" }]);
    const onClose = vi.fn();
    await renderDialog(vi.fn(), onClose);
    fireEvent.click(screen.getByRole("radio", { name: "Tiene la app" }));
    await userEvent.type(screen.getByRole("combobox"), "ana");
    fireEvent.click(await screen.findByRole("option", { name: /Ana Jugadora/ }, WAIT));
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByText("¿Descartar los cambios?")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Nuevo cliente: validaciones y doble toque", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    svc.list.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
    svc.create.mockResolvedValue({ id: "nuevo", name: "Sara" });
  });

  it("un email que no lo parece no se manda, y el mensaje sale en su campo", async () => {
    await renderDialog();
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Sara Díaz" } });
    fireEvent.change(screen.getByLabelText("Email (opcional)"), { target: { value: "sara@" } });
    fireEvent.click(submitButton());
    expect(await screen.findByText("El email no es válido")).toBeInTheDocument();
    expect(screen.getByLabelText("Email (opcional)")).toBeInvalid();
    expect(svc.create).not.toHaveBeenCalled();
  });

  it("un doble toque en «Añadir cliente» da de alta una sola vez", async () => {
    await renderDialog();
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Sara Díaz" } });
    fireEvent.change(screen.getByLabelText("Teléfono (opcional)"), { target: { value: "600112233" } });
    // Dos envíos seguidos del formulario (un doble toque antes de que el botón se vea ocupado)
    const form = screen.getByRole("dialog").querySelector("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1));
    // Una sola comprobación de duplicados: activos y de baja
    expect(svc.list).toHaveBeenCalledTimes(2);
  });

  it("al dar de alta, el email del tutor de un menor se valida igual", async () => {
    await renderDialog();
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "Leo Pérez" } });
    const born = new Date();
    born.setFullYear(born.getFullYear() - 8, born.getMonth() - 6, 15);
    const pad = (n: number) => String(n).padStart(2, "0");
    fireEvent.change(screen.getByLabelText(/Fecha de nacimiento/), {
      target: { value: `${born.getFullYear()}-${pad(born.getMonth() + 1)}-${pad(born.getDate())}` },
    });
    fireEvent.change(await screen.findByLabelText(/Email del tutor/), { target: { value: "marta" } });
    fireEvent.click(submitButton());
    expect(await screen.findByText("El email del tutor no es válido")).toBeInTheDocument();
    expect(svc.create).not.toHaveBeenCalled();
  });
});

describe("Nuevo cliente: «Tiene la app»", () => {
  const ANA = { id: "u9", name: "Ana Jugadora", email: "ana@x.es", phone: "611222333" };

  beforeEach(() => {
    vi.clearAllMocks();
    svc.create.mockResolvedValue({ id: "nuevo", name: "Ana Jugadora" });
    players.search.mockResolvedValue([ANA]);
  });

  async function switchToApp() {
    fireEvent.click(screen.getByRole("radio", { name: "Tiene la app" }));
    expect(screen.queryByLabelText("Nombre")).not.toBeInTheDocument();
  }

  it("busca a la persona con el buscador de jugadores y da de alta solo con su cuenta, sin comprobar duplicados", async () => {
    await renderDialog();
    await switchToApp();
    await userEvent.type(screen.getByRole("combobox"), "ana");
    fireEvent.click(await screen.findByRole("option", { name: /Ana Jugadora/ }, WAIT));
    expect(players.search).toHaveBeenCalledWith("ana");

    fireEvent.click(submitButton());
    await waitFor(() => expect(svc.create).toHaveBeenCalledWith("c1", { userId: "u9" }), WAIT);
    expect(svc.list).not.toHaveBeenCalled();
  });

  it("sin elegir a nadie no se manda: «Elige a la persona de la lista»", async () => {
    await renderDialog();
    await switchToApp();
    fireEvent.click(submitButton());
    expect(await screen.findByText("Elige a la persona de la lista")).toBeInTheDocument();
    expect(svc.create).not.toHaveBeenCalled();
  });

  it("no ofrece dar de alta a un jugador nuevo desde el selector", async () => {
    players.search.mockResolvedValue([]);
    await renderDialog();
    await switchToApp();
    await userEvent.type(screen.getByRole("combobox"), "zzz");
    // El mensaje sale en la lista y en el anuncio para los lectores de pantalla
    expect((await screen.findAllByText('Nadie con "zzz"', {}, WAIT)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("option", { name: /Dar de alta/ })).not.toBeInTheDocument();
  });

  it("si el back no enlaza la cuenta (sin trato con el club), propone «Darlo de alta sin cuenta»", async () => {
    svc.create.mockRejectedValue(new ApiError("Esa persona no tiene trato con tu club", 409, "CLUB_CUSTOMER_NO_RELATION"));
    await renderDialog();
    await switchToApp();
    await userEvent.type(screen.getByRole("combobox"), "ana");
    fireEvent.click(await screen.findByRole("option", { name: /Ana Jugadora/ }, WAIT));
    fireEvent.click(submitButton());

    const alert = await screen.findByRole("alert", {}, WAIT);
    expect(alert).toHaveTextContent("Esa persona no tiene trato con tu club");
    fireEvent.click(within(alert).getByRole("button", { name: "Darlo de alta sin cuenta" }));
    expect(screen.getByLabelText("Nombre")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("otro error del servidor se enseña sin ofrecer el alta sin cuenta", async () => {
    svc.create.mockRejectedValue(new Error("Algo falló"));
    await renderDialog();
    fill("Sara Díaz", "600112233");
    const alert = await screen.findByRole("alert", {}, WAIT);
    expect(alert).toHaveTextContent("Algo falló");
    expect(within(alert).queryByRole("button")).not.toBeInTheDocument();
  });
});
