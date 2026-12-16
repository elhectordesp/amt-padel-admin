/**
 * Los huecos de la rejilla de horarios (R3 E3b, contrato §6-10): crear un
 * partido ya no es una acción que solo aparece al pasar el ratón por encima. El
 * hueco es un botón con nombre, se alcanza con el teclado y se ve al enfocarlo
 * y en una pantalla táctil. Lo que no cambia (el título, el rayado, arrastrar)
 * lo cubre `schedule-grid.test.tsx`, sin tocar.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ScheduleGrid } from "../../../components/admin/schedule-grid";
import type { MatchResult } from "../../../types";

const MATCH: MatchResult = {
  id: "m-1",
  tournament: "t-1",
  categoryId: "c-1",
  phase: "QF",
  // 18:00 de Canarias (+0 en invierno)
  date: "2026-11-20T18:00:00.000Z",
  court: "Pista 1",
  team1: ["Ana", "Bea"],
  team2: ["Eva", "Fe"],
  isResult: false,
  status: "SCHEDULED",
};

function renderGrid(options: { withCreate?: boolean; schedule?: unknown[] } = {}) {
  const onCreateAt = vi.fn();
  render(
    <ScheduleGrid
      matches={[MATCH]}
      duration={60}
      tournament={{ categories: [], courts: ["Pista 1", "Pista 2"], timezone: "Atlantic/Canary", schedule: options.schedule ?? [] }}
      onMatchClick={vi.fn()}
      onCreateAt={options.withCreate === false ? undefined : onCreateAt}
    />,
  );
  return { onCreateAt };
}

describe("Huecos de la rejilla", () => {
  it("cada hueco libre es un botón que dice la hora y la pista", () => {
    renderGrid();
    // Rango visible 18:00-19:00 (el del partido): dos medias horas por pista
    expect(screen.getByRole("button", { name: "Crear partido a las 18:00 en Pista 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear partido a las 18:30 en Pista 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear partido a las 18:00 en Pista 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear partido a las 18:30 en Pista 2" })).toBeInTheDocument();
  });

  it("se pulsa y se activa con el teclado, una sola vez cada vez", async () => {
    const user = userEvent.setup();
    const { onCreateAt } = renderGrid();
    const hueco = screen.getByRole("button", { name: "Crear partido a las 18:30 en Pista 2" });

    await user.click(hueco);
    expect(onCreateAt).toHaveBeenCalledTimes(1);
    expect(onCreateAt).toHaveBeenLastCalledWith({ date: "2026-11-20T18:30", court: "Pista 2" });

    hueco.focus();
    await user.keyboard("{Enter}");
    expect(onCreateAt).toHaveBeenCalledTimes(2);
    await user.keyboard(" ");
    expect(onCreateAt).toHaveBeenCalledTimes(3);
  });

  it("el teclado llega a los huecos con el tabulador", async () => {
    const user = userEvent.setup();
    renderGrid();
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      await user.tab();
      const label = document.activeElement?.getAttribute("aria-label");
      if (label) seen.push(label);
    }
    expect(seen).toContain("Crear partido a las 18:00 en Pista 2");
  });

  it("se ve con el foco y en táctil, no solo al pasar el ratón", () => {
    renderGrid();
    const hueco = screen.getByRole("button", { name: "Crear partido a las 18:00 en Pista 2" });
    // jsdom no calcula los estilos: se comprueba que las reglas estén en el botón
    const classes = hueco.className.split(/\s+/);
    expect(classes).toContain("opacity-0");
    expect(classes).toContain("group-hover:opacity-100");
    expect(classes).toContain("focus-visible:opacity-100");
    expect(classes).toContain("pointer-coarse:opacity-100");
    // El «+» es decoración: el nombre lo da el botón
    expect(hueco.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("el botón llena la celda para que el dedo no falle", () => {
    renderGrid();
    const classes = screen.getByRole("button", { name: "Crear partido a las 18:00 en Pista 2" }).className.split(/\s+/);
    expect(classes).toContain("h-full");
    expect(classes).toContain("w-full");
  });

  it("un hueco fuera de los tramos de la jornada lo dice en su nombre", () => {
    // Jornada de 16:00 a 18:30: la media hora de las 18:30 queda fuera
    const slots = ["16:00", "16:30", "17:00", "17:30", "18:00"];
    renderGrid({ schedule: [{ date: "2026-11-20T00:00:00.000Z", slots }] });
    expect(screen.getByRole("button", { name: "Crear partido a las 18:30 en Pista 2 (fuera de los tramos de la jornada)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear partido a las 18:00 en Pista 2" })).toBeInTheDocument();
  });

  it("el título de siempre sigue, solo en el botón (no se lee dos veces)", () => {
    renderGrid();
    const titled = screen.getAllByTitle("Crear partido aquí");
    expect(titled.length).toBeGreaterThan(0);
    expect(titled.every((el) => el.tagName === "BUTTON")).toBe(true);
  });

  it("sin permiso para crear, los huecos no son botones", () => {
    renderGrid({ withCreate: false });
    expect(screen.queryByRole("button", { name: /^Crear partido a las/ })).not.toBeInTheDocument();
  });

  it("la columna «Sin pista» no ofrece crear", () => {
    render(
      <ScheduleGrid
        matches={[{ ...MATCH, id: "m-2", court: null }]}
        duration={60}
        tournament={{ categories: [], courts: ["Pista 1"], timezone: "Atlantic/Canary" }}
        onMatchClick={vi.fn()}
        onCreateAt={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: /en Sin pista/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear partido a las 18:00 en Pista 1" })).toBeInTheDocument();
  });
});
