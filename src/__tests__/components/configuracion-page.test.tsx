/**
 * Configuración (A, R5 E2), sección Temporada (revisión de C6): avanzar de temporada
 * no se deshace, así que su confirmación abre con el foco en el botón que no hace
 * nada y un Intro de más no la avanza. En A ese botón se llama «Volver» (spec §5.2:
 * en las confirmaciones, «Cancelar» choca con las acciones de cancelar).
 *
 * Hoy el botón está dentro de «Próximamente» (un fieldset apagado) y en el
 * navegador no se pulsa; jsdom sí entrega el clic, y así la confirmación queda
 * probada para cuando se encienda.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, within } from "@testing-library/react";
import { renderA } from "./inscripciones-a/render-a";

const WAIT = { timeout: 5000 };

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("tab=temporada"),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
// La cabecera de página lee el menú de quien tiene la sesión: aquí no importa
vi.mock("@/components/shell/use-shell-nav", () => ({
  useShellNav: () => ({ role: "admin", groups: [], active: null }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const adminMock = vi.hoisted(() => ({
  config: {
    getSection:    vi.fn(),
    updateSeason:  vi.fn(),
    closeSeason:   vi.fn(),
    advanceSeason: vi.fn(),
  },
  stats: vi.fn(),
}));
vi.mock("@/lib/services/admin", () => ({ adminService: adminMock }));

import ConfiguracionPage from "../../../app/(a)/configuracion/page";

function renderPage() {
  renderA(<ConfiguracionPage />);
}

describe("Configuración — Temporada", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminMock.config.getSection.mockResolvedValue({
      currentSeason: 2026, startDate: "2026-01-01", endDate: "2026-12-31", status: "ACTIVE",
    });
    adminMock.stats.mockResolvedValue({ season: 2026 });
  });

  it("al abrir «¿Avanzar a temporada 2027?», el foco está en «Volver»", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Avanzar a 2027" }, WAIT));
    const dialog = screen.getByRole("alertdialog", { name: "¿Avanzar a temporada 2027?" });
    expect(within(dialog).getByRole("button", { name: "Volver" })).toHaveFocus();
    expect(within(dialog).getByRole("button", { name: "Avanzar a 2027" })).not.toHaveFocus();
    expect(adminMock.config.advanceSeason).not.toHaveBeenCalled();
  });
});
