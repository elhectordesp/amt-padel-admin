/**
 * Soporte dice quién escribe y se puede buscar por su nombre (P2-13): el
 * panel pintaba firstName/lastName y el back solo mandaba `name`.
 *
 * En A (R5 E2) la lista es una tabla con el estado de cada mensaje, el filtro, el buscador y
 * la ayuda del panel en su pestaña.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderA } from "./inscripciones-a/render-a";

vi.mock("@/components/shell/use-shell-nav", () => ({
  useShellNav: () => ({ role: "admin", groups: [], active: null }),
}));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toastMock }));
const supportMock = vi.hoisted(() => ({ list: vi.fn(), updateStatus: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({ adminService: { support: supportMock } }));

import SoportePage from "../../../app/(a)/soporte/page";

const message = (id: string, user: Record<string, unknown>, text: string, status = "READ") => ({
  id,
  subject: "OTRO",
  message: text,
  status,
  createdAt: "2026-10-20T10:00:00.000Z",
  user: { id: `u-${id}`, email: null, ...user },
});

const messages = (status = "READ") => [
  message("1", { firstName: "Íñigo", lastName: "Núñez", name: "Íñigo Núñez", email: "inigo@x.com" }, "No me deja inscribirme", status),
  // Un back anterior: solo `name`
  message("2", { name: "Bea Ruiz" }, "Cambio de pareja"),
];

describe("Soporte — quién escribe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supportMock.list.mockResolvedValue(messages());
  });

  it("pinta nombre y apellidos, o `name` si no los trae", async () => {
    renderA(<SoportePage />);
    expect(await screen.findByText("Íñigo Núñez")).toBeInTheDocument();
    expect(screen.getByText("Bea Ruiz")).toBeInTheDocument();
  });

  it("busca por el nombre, sin mirar tildes", async () => {
    renderA(<SoportePage />);
    await screen.findByText("Íñigo Núñez");
    fireEvent.change(screen.getByPlaceholderText("Buscar por nombre, email, asunto o texto..."), {
      target: { value: "inigo nunez" },
    });
    expect(screen.getByText("Íñigo Núñez")).toBeInTheDocument();
    expect(screen.queryByText("Bea Ruiz")).not.toBeInTheDocument();
  });
});

describe("Soporte — la lista de mensajes (A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supportMock.list.mockResolvedValue(messages("NEW"));
    supportMock.updateStatus.mockResolvedValue(undefined);
  });

  it("el filtro pide al back solo los mensajes de ese estado", async () => {
    const { user } = renderA(<SoportePage />);
    await screen.findByText("Íñigo Núñez");
    expect(supportMock.list).toHaveBeenLastCalledWith(undefined);

    await user.click(screen.getByRole("button", { name: "Resueltos" }));

    await waitFor(() => expect(supportMock.list).toHaveBeenLastCalledWith("RESOLVED"));
  });

  it("los mensajes nuevos suben su número a la pestaña", async () => {
    renderA(<SoportePage />);
    await screen.findByText("Íñigo Núñez");
    expect(await screen.findByRole("tab", { name: "Mensajes de jugadores · 1" })).toBeInTheDocument();
  });

  it("abrir un mensaje nuevo lo pasa a leído y enseña el texto entero", async () => {
    const { user } = renderA(<SoportePage />);
    const name = await screen.findByText("Íñigo Núñez");

    await user.click(name);

    await waitFor(() => expect(supportMock.updateStatus).toHaveBeenCalledWith("1", "READ"));
    const row = name.closest("tr") as HTMLElement;
    expect(await within(row).findByText("Leído")).toBeInTheDocument();
    expect(name.closest("button")).toHaveAttribute("aria-expanded", "true");
  });

  it("«Resolver» lo marca como resuelto y lo dice en su estado", async () => {
    const { user } = renderA(<SoportePage />);
    await screen.findByText("Íñigo Núñez");

    await user.click(screen.getByRole("button", { name: "Resolver el mensaje de Íñigo Núñez" }));

    await waitFor(() => expect(supportMock.updateStatus).toHaveBeenCalledWith("1", "RESOLVED"));
    const row = screen.getByText("Íñigo Núñez").closest("tr") as HTMLElement;
    expect(await within(row).findByText("Resuelto")).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: /Resolver el mensaje/ })).not.toBeInTheDocument();
  });

  it("si el back falla al cambiar el estado, lo dice y el mensaje queda como estaba", async () => {
    supportMock.updateStatus.mockRejectedValue(new Error("500"));
    const { user } = renderA(<SoportePage />);
    await screen.findByText("Íñigo Núñez");

    await user.click(screen.getByRole("button", { name: "Resolver el mensaje de Íñigo Núñez" }));

    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith("No se pudo cambiar el estado del mensaje"));
    const row = screen.getByText("Íñigo Núñez").closest("tr") as HTMLElement;
    expect(within(row).getByText("Nuevo")).toBeInTheDocument();
  });

  it("sin mensajes lo dice; si no carga, ofrece «Reintentar»", async () => {
    supportMock.list.mockResolvedValueOnce([]);
    const empty = renderA(<SoportePage />);
    expect(await screen.findByText("Sin mensajes")).toBeInTheDocument();
    empty.unmount();

    supportMock.list.mockRejectedValueOnce(new Error("sin conexión"));
    const { user } = renderA(<SoportePage />);
    expect(await screen.findByText("Error al cargar los mensajes")).toBeInTheDocument();
    supportMock.list.mockResolvedValueOnce(messages());
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Íñigo Núñez")).toBeInTheDocument();
  });

  it("una búsqueda sin resultados dice qué no ha coincidido y se quita", async () => {
    const { user } = renderA(<SoportePage />);
    await screen.findByText("Íñigo Núñez");
    fireEvent.change(screen.getByPlaceholderText("Buscar por nombre, email, asunto o texto..."), {
      target: { value: "zzz" },
    });
    expect(screen.getByText("Ningún mensaje coincide con «zzz».")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Quitar búsqueda" }));

    expect(await screen.findByText("Íñigo Núñez")).toBeInTheDocument();
  });
});

describe("Soporte — ayuda del panel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supportMock.list.mockResolvedValue([]);
  });

  it("las preguntas frecuentes se abren y el contacto técnico lleva su correo", async () => {
    const { user } = renderA(<SoportePage />);
    await user.click(await screen.findByRole("tab", { name: "Ayuda del panel" }));

    const question = await screen.findByRole("button", { name: "¿Cómo genero el cuadro de eliminación?" });
    expect(question).toHaveAttribute("aria-expanded", "false");
    await user.click(question);
    expect(question).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/elige la categoría y usa «Generar cuadro»/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "tech@amtpadel.com" })).toHaveAttribute("href", "mailto:tech@amtpadel.com");
    expect(screen.getByRole("link", { name: "urgente@amtpadel.com" })).toHaveAttribute("href", "mailto:urgente@amtpadel.com");
  });
});
