/**
 * La ficha de un club en A: lo que no cubre `clubes-page.test.tsx` (alta, edición, vaciar campos):
 * geocodificar con las tres estrategias y rellenar las coordenadas, volver al paso 1 del alta sin
 * perder lo escrito, y no perder lo escrito por cerrar sin querer.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { renderA } from "../inscripciones-a/render-a";

vi.setConfig({ testTimeout: 30_000 });

const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toastMock }));
const clubs = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), inviteStaff: vi.fn() }));
vi.mock("@/lib/services/admin", () => ({ adminService: { clubs } }));

import { ClubFormModal } from "@/components/admin/amt-a/club-form-modal";

function show() {
  const onClose = vi.fn();
  const view = renderA(<ClubFormModal onClose={onClose} />);
  return { ...view, onClose };
}
const dialog = () => screen.findByRole("dialog", { name: /Nuevo club/ });

describe("ClubFormModal (alta)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("geocodificar prueba nombre+ciudad, dirección+ciudad y ciudad, hasta que uno da resultado", async () => {
    fetchMock
      .mockResolvedValueOnce({ json: async () => [] })
      .mockResolvedValueOnce({ json: async () => [{ lat: "40.30", lon: "-3.73", display_name: "Getafe, Madrid" }] });
    const { user } = show();
    const d = await dialog();
    await user.type(within(d).getByLabelText("Nombre"), "Club Nuevo");
    await user.type(within(d).getByLabelText("Ciudad"), "Getafe");
    await user.type(within(d).getByLabelText(/Dirección/), "Calle Mayor 1");
    await user.click(within(d).getByRole("button", { name: "Geocodificar" }));

    await waitFor(() => expect(within(d).getByLabelText("Latitud")).toHaveValue("40.30"));
    expect(within(d).getByLabelText("Longitud")).toHaveValue("-3.73");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(decodeURIComponent(fetchMock.mock.calls[0][0] as string)).toContain("q=Club Nuevo, Getafe");
    expect(decodeURIComponent(fetchMock.mock.calls[1][0] as string)).toContain("q=Calle Mayor 1, Getafe");
    expect(toastMock.success).toHaveBeenCalledWith("Encontrado: Getafe, Madrid");
    // Cada intento queda a la vista
    const log = within(d).getByRole("list", { name: "Intentos de geocodificación" });
    expect(within(log).getAllByRole("listitem")).toHaveLength(2);
    expect(within(log).getByText("Sin resultado")).toBeInTheDocument();
  });

  it("sin nombre, ciudad ni dirección no busca nada", async () => {
    const { user } = show();
    const d = await dialog();
    await user.click(within(d).getByRole("button", { name: "Geocodificar" }));

    expect(toastMock.error).toHaveBeenCalledWith("El club necesita al menos nombre o ciudad");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("«Atrás» vuelve al paso 1 con lo escrito, y no crea nada", async () => {
    const { user } = show();
    const d = await dialog();
    await user.type(within(d).getByLabelText("Nombre"), "Club Nuevo");
    await user.type(within(d).getByLabelText("Ciudad"), "Getafe");
    await user.click(within(d).getByRole("button", { name: "Siguiente" }));
    expect(await screen.findByRole("dialog", { name: "Nuevo club · 2 de 2" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Atrás" }));

    const back = await dialog();
    expect(within(back).getByLabelText("Nombre")).toHaveValue("Club Nuevo");
    expect(within(back).getByLabelText("Ciudad")).toHaveValue("Getafe");
    expect(clubs.create).not.toHaveBeenCalled();
  });

  it("cerrar con la X teniendo cambios pregunta antes, y «Volver» deja seguir escribiendo", async () => {
    const { user, onClose } = show();
    const d = await dialog();
    await user.type(within(d).getByLabelText("Nombre"), "Club Nuevo");
    await user.click(within(d).getByRole("button", { name: "Cerrar" }));

    expect(await screen.findByRole("alertdialog", { name: "¿Descartar los cambios?" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Volver" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(within(await dialog()).getByLabelText("Nombre")).toHaveValue("Club Nuevo");
  });

  it("cerrar con la X sin tocar nada cierra sin preguntar", async () => {
    const { user, onClose } = show();
    const d = await dialog();
    await user.click(within(d).getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalled();
  });
});
