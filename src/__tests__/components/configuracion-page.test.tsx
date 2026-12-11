/**
 * Configuración, pestaña Temporada (revisión de C6): avanzar de temporada no
 * se deshace, así que su confirmación abre con el foco en «Cancelar» y un
 * Intro de más no la avanza.
 *
 * Hoy el botón está dentro de «Próximamente» (un fieldset apagado) y en el
 * navegador no se pulsa; jsdom sí entrega el clic, y así la confirmación queda
 * probada para cuando se encienda.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const WAIT = { timeout: 5000 };

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("tab=temporada"),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/admin/header", () => ({ Header: () => null }));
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

import ConfiguracionPage from "../../../app/(admin)/configuracion/page";

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ConfiguracionPage />
    </QueryClientProvider>,
  );
}

describe("Configuración — Temporada", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminMock.config.getSection.mockResolvedValue({
      currentSeason: 2026, startDate: "2026-01-01", endDate: "2026-12-31", status: "ACTIVE",
    });
    adminMock.stats.mockResolvedValue({ season: 2026 });
  });

  it("al abrir «¿Avanzar a temporada 2027?», el foco está en «Cancelar»", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Avanzar a 2027" }, WAIT));
    const dialog = screen.getByRole("alertdialog", { name: "¿Avanzar a temporada 2027?" });
    expect(within(dialog).getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(within(dialog).getByRole("button", { name: "Avanzar a 2027" })).not.toHaveFocus();
    expect(adminMock.config.advanceSeason).not.toHaveBeenCalled();
  });
});
