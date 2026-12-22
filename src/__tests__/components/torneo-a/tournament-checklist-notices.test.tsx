/**
 * La lista de preparación y los avisos de la ficha en A (R3 E3): los pasos con
 * su % y su acción, las preguntas con `ConfirmModal`, lo que ve quien solo mira
 * y los avisos de cancelado y de plazo de inscripción con su salida.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

const WAIT = { timeout: 5000 };

const tournaments = vi.hoisted(() => ({
  preparation: vi.fn(),
  publish: vi.fn(),
  update: vi.fn(),
  publishAndNotify: vi.fn(),
}));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { tournaments },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

import { TournamentNotices } from "@/components/admin/torneo-a/tournament-notices";
import { TournamentPreparationChecklist } from "@/components/admin/torneo-a/tournament-preparation-checklist";
import type { Tournament } from "@/types";
import type { PreparationCategory, TournamentPreparation } from "@/types/preparation";
import { renderA } from "../inscripciones-a/render-a";

const KEYS = ["CATEGORIES", "REGISTRATION_OPEN", "REGISTRATION_CLOSED", "DRAW", "SCHEDULE", "PUBLISH"] as const;

const category = (o: Partial<PreparationCategory> = {}): PreparationCategory => ({
  categoryId: "c1", gender: "M", level: "4a", confirmedPairs: 8, hasDraw: false, canDraw: true,
  unscheduled: 0, conflicts: 0, published: false, ...o,
});

function preparation(status: TournamentPreparation["status"], done: number, o: Partial<TournamentPreparation> = {}): TournamentPreparation {
  return {
    status,
    registrationDeadline: null,
    percent: Math.round((done / 6) * 100),
    steps: KEYS.map((key, i) => ({ key, done: i < done })),
    nextStep: done < 6 ? KEYS[done] : null,
    categories: [category()],
    ...o,
  };
}

function checklist(props: Partial<Parameters<typeof TournamentPreparationChecklist>[0]> = {}) {
  const onNavigate = vi.fn();
  const view = renderA(
    <TournamentPreparationChecklist tournamentId="t1" timeZone="Europe/Madrid" onNavigate={onNavigate} {...props} />,
  );
  return { ...view, onNavigate };
}

beforeEach(() => {
  for (const fn of Object.values(tournaments)) fn.mockReset();
  tournaments.publish.mockResolvedValue({});
  tournaments.update.mockResolvedValue({});
});

describe("Lista de preparación", () => {
  it("dice el % y el siguiente paso, y marca cada paso como hecho o pendiente", async () => {
    tournaments.preparation.mockResolvedValue(preparation("DRAFT", 1));
    checklist();
    expect(await screen.findByRole("img", { name: "Preparación al 17 %" }, WAIT)).toBeInTheDocument();
    expect(screen.getByText(/Siguiente paso: Inscripciones abiertas/)).toBeInTheDocument();
    const steps = screen.getAllByRole("listitem");
    expect(steps).toHaveLength(6);
    expect(steps[0]).toHaveTextContent("Categorías creadas (hecho)");
    expect(steps[1]).toHaveTextContent("Inscripciones abiertas (pendiente)");
  });

  it("abrir inscripciones se pregunta en un ConfirmModal y llama a publicar", async () => {
    tournaments.preparation.mockResolvedValue(preparation("DRAFT", 1));
    const { user } = checklist();
    await user.click(await screen.findByRole("button", { name: "Abrir inscripciones" }, WAIT));
    const ask = await screen.findByRole("alertdialog", { name: "Abrir inscripciones" });
    expect(tournaments.publish).not.toHaveBeenCalled();
    await user.click(within(ask).getByRole("button", { name: "Abrir y avisar" }));
    await waitFor(() => expect(tournaments.publish).toHaveBeenCalledWith("t1"), WAIT);
  });

  it("cerrar inscripciones pasa el torneo a «Sorteo»", async () => {
    tournaments.preparation.mockResolvedValue(preparation("OPEN", 2));
    const { user } = checklist();
    await user.click(await screen.findByRole("button", { name: "Cerrar inscripciones" }, WAIT));
    await user.click(within(await screen.findByRole("alertdialog", { name: "Cerrar inscripciones" })).getByRole("button", { name: "Cerrar inscripciones" }));
    await waitFor(() => expect(tournaments.update).toHaveBeenCalledWith("t1", { status: "DRAW" }), WAIT);
  });

  it("«Publicar y avisar» no se puede pulsar sin inscripciones cerradas y cuadro", async () => {
    tournaments.preparation.mockResolvedValue(preparation("DRAW", 3, { categories: [category({ hasDraw: false })] }));
    checklist();
    expect(await screen.findByRole("button", { name: "Publicar y avisar" }, WAIT)).toBeDisabled();
  });

  it("los pasos de otra pestaña llevan a ella", async () => {
    tournaments.preparation.mockResolvedValue(preparation("DRAW", 3));
    const { user, onNavigate } = checklist();
    await user.click(await screen.findByRole("button", { name: "Ir al cuadro" }, WAIT));
    expect(onNavigate).toHaveBeenCalledWith("cuadro");
    await user.click(screen.getByRole("button", { name: "Ir a horarios" }));
    expect(onNavigate).toHaveBeenCalledWith("horarios");
  });

  it("quien solo mira ve cómo va, sin abrir, cerrar ni publicar, y sin el enlace a «Avanzado»", async () => {
    tournaments.preparation.mockResolvedValue(preparation("DRAFT", 1));
    checklist({ readOnly: true });
    await screen.findByRole("img", { name: /Preparación al/ }, WAIT);
    expect(screen.queryByRole("button", { name: "Abrir inscripciones" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publicar y avisar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Editar → Avanzado/ })).not.toBeInTheDocument();
    // Ir a otra pestaña no cambia nada: sigue ahí
    expect(screen.getByRole("button", { name: "Ir al cuadro" })).toBeInTheDocument();
  });

  it("una liga tiene sus tres pasos con sus palabras y se publica como se abre un torneo", async () => {
    tournaments.preparation.mockResolvedValue({
      ...preparation("DRAFT", 0),
      kind: "LEAGUE",
      steps: [
        { key: "CATEGORIES", done: true }, { key: "DRAW", done: false }, { key: "PUBLISH", done: false },
      ],
      nextStep: "DRAW",
    });
    const { user } = checklist({ base: "/ligas" });
    expect(await screen.findByRole("heading", { name: "Preparación de la liga" }, WAIT)).toBeInTheDocument();
    expect(screen.getByText("Niveles creados", { exact: false })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Publicar liga" }));
    await user.click(within(await screen.findByRole("alertdialog", { name: "Publicar liga" })).getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(tournaments.publish).toHaveBeenCalledWith("t1"), WAIT);
  });

  it("si la preparación no carga, lo dice y deja reintentar", async () => {
    tournaments.preparation.mockRejectedValueOnce(new Error("boom")).mockResolvedValue(preparation("DRAFT", 1));
    const { user } = checklist();
    expect(await screen.findByText("No se pudo cargar la preparación", {}, WAIT)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("img", { name: /Preparación al/ }, WAIT)).toBeInTheDocument();
  });

  it("un torneo que ya empezó no tiene lista", async () => {
    tournaments.preparation.mockResolvedValue(preparation("ONGOING", 6));
    const { container } = checklist();
    await waitFor(() => expect(tournaments.preparation).toHaveBeenCalled(), WAIT);
    await waitFor(() => expect(container.querySelector("section")).toBeNull(), WAIT);
  });
});

describe("Avisos de la ficha", () => {
  const FUTURE = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const PAST = new Date(Date.now() - 3 * 86_400_000).toISOString();

  function notices(o: Partial<Tournament>) {
    const onGoTo = vi.fn();
    const tournament = { id: "t1", kind: "TOURNAMENT", status: "OPEN", timezone: "Europe/Madrid", categories: [], ...o } as unknown as Tournament;
    const view = renderA(<TournamentNotices tournament={tournament} onGoTo={onGoTo} />);
    return { ...view, onGoTo };
  }

  it("un torneo cancelado lo dice y cómo quitarlo del panel", () => {
    notices({ status: "CANCELLED" });
    expect(screen.getByRole("alert")).toHaveTextContent("Este torneo está cancelado");
    expect(screen.getByRole("alert")).toHaveTextContent("Para quitarlo del panel, elimínalo desde «⋯»");
  });

  it("una liga cancelada habla de la liga", () => {
    notices({ status: "CANCELLED", kind: "LEAGUE" });
    expect(screen.getByRole("alert")).toHaveTextContent("Esta liga está cancelada");
    expect(screen.getByRole("alert")).toHaveTextContent("Para quitarla del panel, elimínala desde «⋯»");
  });

  it("con el plazo por venir, dice cuándo cierran las inscripciones", () => {
    notices({ registrationDeadline: FUTURE });
    expect(screen.getByRole("status")).toHaveTextContent("Las inscripciones cierran el");
    expect(screen.queryByRole("button", { name: "Ir a la preparación" })).not.toBeInTheDocument();
  });

  it("con el plazo pasado y el torneo abierto, ofrece ir a la preparación para cerrarlas", async () => {
    const { user, onGoTo } = notices({ registrationDeadline: PAST });
    expect(screen.getByRole("status")).toHaveTextContent("Inscripciones cerradas desde el");
    expect(screen.getByRole("status")).toHaveTextContent("a mano, con «Inscribir pareja», sí");
    await user.click(screen.getByRole("button", { name: "Ir a la preparación" }));
    expect(onGoTo).toHaveBeenCalledWith("resumen");
  });

  it("sin plazo y sin cancelar, no hay aviso", () => {
    const { container } = notices({});
    expect(container.querySelector('[data-slot="banner"]')).toBeNull();
  });

  it("cuando el torneo ya no recibe inscripciones, el plazo no se avisa", () => {
    const { container } = notices({ status: "ONGOING", registrationDeadline: PAST });
    expect(container.querySelector('[data-slot="banner"]')).toBeNull();
  });
});
