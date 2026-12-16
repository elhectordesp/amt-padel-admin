/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Los ajustes de la ficha de una rueda en A (R3 E5), trasladado de
 * `rueda-settings.test.tsx` con sus mismos casos (B1 del contrato): antes de empezar se
 * cambia casi todo; empezada, solo lo que admite el back, y lo demás sale
 * bloqueado. El precio es por jugador (se guarda por pareja, × 2) y las reglas
 * solo ofrecen lo que admite el formato.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";

vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: {
    tournaments: { update: vi.fn() },
    categories:  { update: vi.fn() },
  },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

import { RuedaSettings } from "@/components/admin/rueda-a/rueda-settings";
import { adminService } from "@/lib/services/admin";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";
import { renderA } from "../inscripciones-a/render-a";

const updateTournament = vi.mocked(adminService.tournaments.update);
const updateCategory = vi.mocked(adminService.categories.update);

// 18:00 a 20:00 en Madrid (invierno), rondas de 20 minutos
const tournament = (rules: Record<string, unknown> = {}): any => ({
  id: "t1",
  name: "Pozo de los viernes",
  startDate: "2026-12-04T17:00:00.000Z",
  endDate: "2026-12-04T19:00:00.000Z",
  timezone: "Europe/Madrid",
  status: "OPEN",
  kind: "RUEDA",
  club: { id: "club-1", name: "Helike" },
  description: null,
  rules: null,
  prize: null,
  ruedaConfig: {
    format: "AMERICANA", scoring: "GAMES_TO", scoringTarget: 6, allowDraw: true,
    ranking: "SCORE", roundsMode: "AUTO", courtIds: ["c1", "c2"], ...rules,
  },
  categories: [{ id: "k1", gender: "G", level: "4a", totalSpots: 16, price: 15 }],
});
const view = (over: Record<string, unknown> = {}): any => ({ phase: "REGISTRATION", roundMinutes: 20, rounds: [], ...over });

// Con la rueda empezada: tres rondas, la última a las 19:40 (acaba a las 20:00)
const STARTED = view({
  phase: "RUEDA",
  rounds: [
    { round: 1, startsAt: "2026-12-04T17:00:00.000Z" },
    { round: 2, startsAt: "2026-12-04T17:20:00.000Z" },
    { round: 3, startsAt: "2026-12-04T18:40:00.000Z" },
  ],
});

function renderSettings(v: any = view(), t: any = tournament(), canEdit = true) {
  renderA(<RuedaSettings tournament={t} view={v} canEdit={canEdit} />);
}
const field = (label: string) => screen.getByLabelText(label);
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const saveSettings = () => screen.getByRole("button", { name: "Guardar ajustes" });
const savePrice = () => screen.getByRole("button", { name: "Guardar plazas y precio" });
const roundsLine = () => screen.getByText(/^Caben/).closest("p");
const optionsOf = (label: string) => within(field(label)).getAllByRole("option").map((o) => (o as HTMLOptionElement).value);

describe("RuedaSettings — antes de empezar", () => {
  beforeEach(() => vi.clearAllMocks());

  it("enseña lo guardado y se puede cambiar todo", () => {
    renderSettings();
    expect(field("Nombre")).toHaveValue("Pozo de los viernes");
    expect(field("Día")).toHaveValue("2026-12-04");
    expect(field("Inicio")).toHaveValue("18:00");
    expect(field("Fin")).toHaveValue("20:00");
    expect(field("Minutos por ronda")).toHaveValue(20);
    expect(field("Formato")).toHaveValue("AMERICANA");
    expect(field("Objetivo del marcador")).toHaveValue(6);
    expect(roundsLine()).toHaveTextContent("Caben 6 rondas");
    for (const label of ["Nombre", "Descripción", "Normas", "Premios", "Día", "Inicio", "Fin", "Minutos por ronda", "Formato", "Marcador", "Objetivo del marcador", "Clasificación", "Rondas", "Plazas (jugadores)", "Precio por jugador (€)"]) {
      expect(field(label), label).toBeEnabled();
    }
    expect(screen.queryByText(/ya ha empezado/)).toBeNull();
  });

  it("sin cambios no hay nada que guardar", () => {
    renderSettings();
    expect(saveSettings()).toBeDisabled();
    expect(savePrice()).toBeDisabled();
  });

  it("el precio se enseña por jugador y se guarda por pareja: × 2", async () => {
    updateCategory.mockResolvedValue({});
    renderSettings();
    // 15 € la pareja, 7,50 € cada jugador
    expect(field("Precio por jugador (€)")).toHaveValue("7.5");
    type("Precio por jugador (€)", "9");
    fireEvent.click(savePrice());
    await waitFor(() => expect(updateCategory).toHaveBeenCalledWith("t1", "k1", { price: 18 }));
    expect(updateTournament).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Plazas y precio guardados"));
    // Lo guardado pasa a ser lo de partida: otra vez nada que guardar
    await waitFor(() => expect(savePrice()).toBeDisabled());
  });

  it("un precio que no es de 0,50 € en 0,50 € se rechaza antes de guardar (el doble tiene que ser entero)", () => {
    renderSettings();
    type("Precio por jugador (€)", "7,25");
    expect(screen.getByText(/de 0,50 € en 0,50 €/, { selector: "span" })).toBeInTheDocument();
    expect(savePrice()).toBeDisabled();
  });

  it("guardar manda solo lo que cambia", async () => {
    updateTournament.mockResolvedValue({} as any);
    renderSettings();
    type("Nombre", "  Pozo del sábado ");
    type("Premios", "Una pala");
    fireEvent.click(saveSettings());
    await waitFor(() => expect(updateTournament).toHaveBeenCalledWith("t1", { name: "Pozo del sábado", prize: "Una pala" }));
    expect(updateCategory).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Ajustes guardados"));
  });

  it("el horario se manda como instantes de la zona del torneo", async () => {
    updateTournament.mockResolvedValue({} as any);
    renderSettings();
    type("Día", "2026-12-11");
    type("Fin", "21:00");
    type("Minutos por ronda", "30");
    // De 18:00 a 21:00, rondas de 30 minutos
    expect(roundsLine()).toHaveTextContent("Caben 6 rondas");
    fireEvent.click(saveSettings());
    await waitFor(() => expect(updateTournament).toHaveBeenCalledWith("t1", {
      startDate: "2026-12-11T17:00:00.000Z",
      endDate:   "2026-12-11T20:00:00.000Z",
      matchDuration: 30,
    }));
  });

  describe("las reglas solo ofrecen lo que admite el formato", () => {
    it("la americana admite empates y no la clasificación por pista final", () => {
      renderSettings();
      expect(screen.getByRole("checkbox", { name: "Admitir empates" })).toBeInTheDocument();
      expect(optionsOf("Clasificación")).toEqual(["SCORE", "WINS_THEN_SCORE"]);
    });

    it("el pozo no admite empates y sí la pista final", () => {
      renderSettings(view(), tournament({ format: "POZO", allowDraw: false }));
      expect(screen.queryByRole("checkbox", { name: "Admitir empates" })).toBeNull();
      expect(optionsOf("Clasificación")).toEqual(["SCORE", "WINS_THEN_SCORE", "FINAL_COURT"]);
    });

    it("pasar de americana a pozo quita el empate y lo manda quitado", async () => {
      updateTournament.mockResolvedValue({} as any);
      renderSettings();
      fireEvent.change(field("Formato"), { target: { value: "POZO" } });
      expect(screen.queryByRole("checkbox", { name: "Admitir empates" })).toBeNull();
      expect(optionsOf("Clasificación")).toContain("FINAL_COURT");
      fireEvent.click(saveSettings());
      await waitFor(() => expect(updateTournament).toHaveBeenCalledWith("t1", { rueda: { format: "POZO", allowDraw: false } }));
    });

    it("pasar de pozo a americana quita la pista final y vuelve a clasificar por juegos o puntos", async () => {
      updateTournament.mockResolvedValue({} as any);
      renderSettings(view(), tournament({ format: "POZO", allowDraw: false, ranking: "FINAL_COURT" }));
      fireEvent.change(field("Formato"), { target: { value: "AMERICANA" } });
      expect(field("Clasificación")).toHaveValue("SCORE");
      expect(optionsOf("Clasificación")).not.toContain("FINAL_COURT");
      fireEvent.click(saveSettings());
      await waitFor(() => expect(updateTournament).toHaveBeenCalledWith("t1", { rueda: { format: "AMERICANA", ranking: "SCORE" } }));
    });

    it("con juegos por tiempo no hay objetivo, y se manda quitado", async () => {
      updateTournament.mockResolvedValue({} as any);
      renderSettings();
      fireEvent.change(field("Marcador"), { target: { value: "TIMED_GAMES" } });
      expect(screen.queryByLabelText("Objetivo del marcador")).toBeNull();
      fireEvent.click(saveSettings());
      await waitFor(() => expect(updateTournament).toHaveBeenCalledWith("t1", { rueda: { scoring: "TIMED_GAMES", scoringTarget: null } }));
    });

    it("puntos o juegos a N piden el objetivo", () => {
      renderSettings();
      type("Objetivo del marcador", "");
      expect(screen.getByText(/Pon el objetivo del marcador/)).toBeInTheDocument();
      expect(saveSettings()).toBeDisabled();
    });
  });

  it("si el back lo rechaza, enseña su mensaje y deja lo escrito", async () => {
    updateTournament.mockRejectedValue(new ApiError("Una rueda se juega en un solo día", 400, "RUEDA_CONFIG_INVALID"));
    renderSettings();
    type("Premios", "Una pala");
    fireEvent.click(saveSettings());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Una rueda se juega en un solo día"));
    expect(field("Premios")).toHaveValue("Una pala");
    expect(saveSettings()).toBeEnabled();
  });

  it("si al cambiar el horario ya hay algo en las pistas (409 con la lista), sale en un diálogo con su pista y su hora, no en un aviso", async () => {
    const message = "En el horario de la rueda hay pistas ya ocupadas (1 reserva). La rueda no anula nada: cambia la hora o las pistas de la rueda, o libera esas pistas";
    updateTournament.mockRejectedValue(new ApiError(message, 409, "COURT_BLOCK_HAS_CONFLICTS", {
      bookings: [{ id: "b1", shortCode: "AB12", courtId: "c2", startsAt: "2026-12-04T17:30:00.000Z", endsAt: "2026-12-04T19:00:00.000Z" }],
      blocks: [], matches: [],
    }));
    renderSettings(view({ courts: [{ courtId: "c1", name: "Central", position: 1, active: true }, { courtId: "c2", name: "Lateral", position: 2, active: true }] }));
    type("Fin", "21:00");
    fireEvent.click(saveSettings());

    const d = within(await screen.findByRole("dialog", { name: "Las pistas ya están ocupadas" }));
    expect(d.getByText(message)).toBeInTheDocument();
    const [item] = d.getAllByRole("listitem");
    expect(item).toHaveTextContent("Reserva AB12");
    expect(item).toHaveTextContent(/Lateral · .*4 dic.* · 18:30–20:00/);
    expect(within(item).getByRole("link")).toHaveAttribute("href", "/mi-club/reservas/calendario?fecha=2026-12-04");
    expect(toast.error).not.toHaveBeenCalled();
    // Lo escrito se queda para corregirlo
    fireEvent.click(d.getAllByRole("button", { name: "Cerrar" }).at(-1)!);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(field("Fin")).toHaveValue("21:00");
  });

  it("reducir las plazas por debajo de los inscritos pregunta antes y repite con «force»", async () => {
    updateCategory
      .mockRejectedValueOnce(new ApiError("Ya hay 8 jugadores que ocupan plaza y quieres dejar 6 plazas. Confirma para reducirlas igualmente (quedará sobrecupo).", 400))
      .mockResolvedValueOnce({});
    renderSettings();
    type("Plazas (jugadores)", "6");
    fireEvent.click(savePrice());
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(/Confirma para reducirlas igualmente/);
    expect(toast.error).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar igualmente" }));
    await waitFor(() => expect(updateCategory).toHaveBeenLastCalledWith("t1", "k1", { totalSpots: 6, force: true }));
  });

  it("las plazas y el precio se guardan aparte de lo demás: un fallo de uno no pierde lo del otro", async () => {
    updateCategory.mockRejectedValue(new ApiError("No se pudo", 500));
    updateTournament.mockResolvedValue({} as any);
    renderSettings();
    type("Nombre", "Pozo nuevo");
    type("Precio por jugador (€)", "10");
    fireEvent.click(savePrice());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se pudo"));
    fireEvent.click(saveSettings());
    await waitFor(() => expect(updateTournament).toHaveBeenCalledWith("t1", { name: "Pozo nuevo" }));
    // El precio sigue escrito, sin guardar
    expect(field("Precio por jugador (€)")).toHaveValue("10");
    expect(savePrice()).toBeEnabled();
  });
});

describe("RuedaSettings — con la rueda empezada", () => {
  beforeEach(() => vi.clearAllMocks());

  it("bloquea lo que no se puede cambiar y lo dice", () => {
    renderSettings(STARTED);
    expect(screen.getByText(/La rueda ya ha empezado: solo se pueden cambiar el nombre, la descripción, las normas, los premios, la hora de fin y pasar las rondas a manuales/)).toBeInTheDocument();
    for (const label of ["Día", "Inicio", "Minutos por ronda", "Formato", "Marcador", "Objetivo del marcador", "Clasificación", "Plazas (jugadores)", "Precio por jugador (€)"]) {
      expect(field(label), label).toBeDisabled();
    }
    expect(screen.getByRole("checkbox", { name: "Admitir empates" })).toHaveAttribute("aria-disabled", "true");
    for (const label of ["Nombre", "Descripción", "Normas", "Premios", "Fin"]) {
      expect(field(label), label).toBeEnabled();
    }
    // Las plazas y el precio no se guardan: ni el botón ofrece cambiarlos
    expect(savePrice()).toBeDisabled();
  });

  it("guardar manda el nombre, los textos y el fin; lo bloqueado nunca", async () => {
    updateTournament.mockResolvedValue({} as any);
    renderSettings(STARTED);
    type("Nombre", "Pozo (final)");
    type("Normas", "A 6 juegos");
    type("Fin", "20:30");
    fireEvent.click(saveSettings());
    await waitFor(() => expect(updateTournament).toHaveBeenCalledWith("t1", {
      name: "Pozo (final)", rules: "A 6 juegos", endDate: "2026-12-04T19:30:00.000Z",
    }));
    expect(updateCategory).not.toHaveBeenCalled();
  });

  it("las rondas automáticas se pueden pasar a manuales, y solo eso de las reglas", async () => {
    updateTournament.mockResolvedValue({} as any);
    renderSettings(STARTED);
    const toManual = screen.getByRole("checkbox", { name: "Pasar las rondas a mano" });
    expect(toManual).not.toHaveAttribute("aria-disabled", "true");
    expect(toManual).not.toBeChecked();
    expect(screen.getByText(/No se puede volver a automáticas/)).toBeInTheDocument();
    fireEvent.click(toManual);
    fireEvent.click(saveSettings());
    await waitFor(() => expect(updateTournament).toHaveBeenCalledWith("t1", { rueda: { roundsMode: "MANUAL" } }));
    // Guardado, ya no se vuelve atrás
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Las rondas se ponen a mano" })).toHaveAttribute("aria-disabled", "true"));
    expect(screen.getByRole("checkbox", { name: "Las rondas se ponen a mano" })).toBeChecked();
  });

  it("con las rondas ya a mano no se ofrece volver a automáticas", () => {
    renderSettings(STARTED, tournament({ roundsMode: "MANUAL" }));
    expect(screen.getByRole("checkbox", { name: "Las rondas se ponen a mano" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("checkbox", { name: "Las rondas se ponen a mano" })).toBeChecked();
    expect(screen.queryByText(/No se puede volver a automáticas/)).toBeNull();
  });

  it("el fin no puede quedar antes de acabar la última ronda", () => {
    renderSettings(STARTED);
    type("Fin", "19:30");
    expect(screen.getByText(/No puede acabar antes de que termine la última ronda \(20:00\)/)).toBeInTheDocument();
    expect(saveSettings()).toBeDisabled();
    type("Fin", "20:00");
    expect(screen.queryByText(/No puede acabar antes/)).toBeNull();
  });

  it("una rueda terminada se queda igual: nombre, textos y fin", () => {
    renderSettings(view({ phase: "FINISHED" }));
    expect(field("Formato")).toBeDisabled();
    expect(field("Nombre")).toBeEnabled();
  });
});

describe("RuedaSettings — sin permiso", () => {
  it("se ven los ajustes pero ninguno se cambia ni se guarda", () => {
    renderSettings(view(), tournament(), false);
    expect(screen.getByText(/No tienes permiso para cambiar la rueda/)).toBeInTheDocument();
    for (const label of ["Nombre", "Formato", "Fin", "Plazas (jugadores)"]) expect(field(label), label).toBeDisabled();
    expect(saveSettings()).toBeDisabled();
  });

  it("una rueda sin reglas guardadas no se puede editar", () => {
    renderSettings(view(), { ...tournament(), ruedaConfig: null });
    expect(screen.getByText(/no tiene sus reglas guardadas/)).toBeInTheDocument();
  });
});
