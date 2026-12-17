/**
 * Las categorías de la ficha en A (R5 E4), con los casos de `torneo-categorias-genero`
 * y de las categorías de `torneo-borrar` sobre la pantalla vieja:
 *
 * - «Añadir categoría» ofrece masculina, femenina, mixta, general y junior y manda la
 *   elegida; una categoría mixta sale como tal (antes, todo lo que no era masculina era «Fem.»);
 * - borrar una con partidos o inscripciones pregunta en el panel qué se borra con ella
 *   y se repite forzado (nunca `window.confirm`);
 * - con cobros no se borra, ni forzándola: el mensaje del back sube al aviso de la ficha
 *   (`onDeleteBlocked`) y no se ofrece «Borrar todo».
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

vi.setConfig({ testTimeout: 30_000 });
const WAIT = { timeout: 5000 };

const state = vi.hoisted(() => ({
  add: vi.fn(async () => ({})),
  remove: vi.fn(),
}));

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
vi.mock("@/lib/services/admin", async (orig) => {
  const real = await orig<typeof import("@/lib/services/admin")>();
  const handlers: Record<string, Record<string, (...args: never[]) => unknown>> = {
    categories: {
      add: (...args: never[]) => state.add(...(args as [])),
      remove: (...args: never[]) => state.remove(...(args as [])),
    },
  };
  return {
    ...real,
    adminService: new Proxy({}, {
      get: (_t, ns: string) => new Proxy({}, { get: (_s, fn: string) => handlers[ns]?.[fn] ?? (async () => []) }),
    }),
  };
});

import { TournamentCategoriesCard } from "@/components/admin/torneo-a/tournament-categories-card";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import type { Tournament } from "@/types";
import { renderA } from "../inscripciones-a/render-a";

const TOURNAMENT = {
  id: "t-1",
  name: "Open de otoño",
  kind: "TOURNAMENT",
  club: { id: "club-1", name: "Club Madrid", city: "Madrid" },
  startDate: "2026-11-20T00:00:00.000Z",
  endDate: "2026-11-22T00:00:00.000Z",
  timezone: "Europe/Madrid",
  status: "OPEN",
  tier: "BRONZE",
  categories: [
    { id: "c-1", gender: "MX", level: "3a", totalSpots: 8, occupiedCount: 2, confirmedCount: 0, waitlistCount: 0, currentPhase: "REGISTRATION", price: 20 },
  ],
  schedule: [],
  courts: [],
} as unknown as Tournament;

function renderCard(onDeleteBlocked = vi.fn()) {
  return { onDeleteBlocked, ...renderA(<TournamentCategoriesCard tournament={TOURNAMENT} canEdit onDeleteBlocked={onDeleteBlocked} />) };
}

/** «⋯ Eliminar categoría» → su pregunta → «Eliminar categoría». */
async function askDelete(user: ReturnType<typeof renderA>["user"]) {
  await user.click(await screen.findByRole("button", { name: "Más acciones de Mixta 3ª" }, WAIT));
  await user.click(await screen.findByRole("menuitem", { name: "Eliminar categoría" }, WAIT));
  const dialog = within(await screen.findByRole("alertdialog", { name: "Eliminar categoría" }, WAIT));
  await user.click(dialog.getByRole("button", { name: "Eliminar categoría" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  state.add.mockResolvedValue({});
  state.remove.mockReset().mockResolvedValue({});
});

describe("Categorías de la ficha en A", () => {
  it("la mixta sale como mixta y «Añadir categoría» crea una general", async () => {
    const { user } = renderCard();
    expect(await screen.findByText("Mixta 3ª", {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByText(/Fem\./)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Añadir categoría" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Añadir categoría" }, WAIT));
    const gender = dialog.getByLabelText("Género") as HTMLSelectElement;
    expect([...gender.options].map((o) => o.text)).toEqual(["Masculina", "Femenina", "Mixta", "General", "Junior"]);
    await user.selectOptions(gender, "G");
    await user.click(dialog.getByRole("button", { name: "Añadir categoría" }));

    await waitFor(() => expect(state.add).toHaveBeenCalledTimes(1), WAIT);
    expect(state.add).toHaveBeenCalledWith("t-1", expect.objectContaining({ gender: "G", level: "3a" }));
  });

  it("una categoría con partidos: lo que se borra con ella se confirma en el panel, no con window.confirm", async () => {
    const message = "La categoría tiene partidos generados. Confirma para borrarla igualmente (se eliminan grupos y partidos con sus resultados).";
    state.remove.mockRejectedValueOnce(new ApiError(message, 400));
    const confirmSpy = vi.spyOn(window, "confirm");
    const { user, onDeleteBlocked } = renderCard();

    await askDelete(user);

    const dialog = within(await screen.findByRole("alertdialog", { name: "La categoría tiene datos" }, WAIT));
    expect(dialog.getByText(message)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Borrar todo" }));

    await waitFor(() => expect(state.remove).toHaveBeenLastCalledWith("t-1", "c-1", true), WAIT);
    // Se cierra cuando el borrado termina (mientras, enseña la carga)
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "La categoría tiene datos" })).not.toBeInTheDocument(), WAIT);
    expect(toast.success).toHaveBeenCalledWith("Categoría eliminada");
    expect(onDeleteBlocked).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it("una categoría con cobros no se borra: el mensaje del back sube al aviso de la ficha, sin «Borrar todo»", async () => {
    const message = "La categoría tiene 1 cobro (15,00 €): no se puede eliminar. Mueve sus parejas a otra categoría («Mover de categoría» se lleva sus cobros) o, si devolviste el dinero, quita antes esos cobros.";
    state.remove.mockRejectedValueOnce(new ApiError(message, 409, "CATEGORY_HAS_PAYMENTS"));
    const { user, onDeleteBlocked } = renderCard();

    await askDelete(user);

    await waitFor(() => expect(onDeleteBlocked).toHaveBeenCalledWith(message), WAIT);
    expect(screen.queryByRole("button", { name: "Borrar todo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog", { name: "La categoría tiene datos" })).not.toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    expect(state.remove).toHaveBeenCalledTimes(1);
  });
});
