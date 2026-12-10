/**
 * Selector de club del tema A (spec R1 §3.2, marca): con varios clubes, cambia
 * la sesión por el mismo camino que el selector del tema actual (`switchClub`);
 * si falla, lo avisa y deja elegir otra vez.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({
    data: {
      id: "u1", name: "Héctor", activeClubId: "c1",
      clubs: [
        { clubId: "c1", clubName: "Helike Padel Club", roles: ["OWNER"] },
        { clubId: "c2", clubName: "Club Pádel Ribera", roles: ["MANAGER"] },
      ],
    },
  }),
}));
const switchClub = vi.hoisted(() => vi.fn());
vi.mock("@/lib/active-club", () => ({ switchClub }));
const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));

import { ClubSwitcher } from "@/components/shell/club-switcher";

function renderSwitcher() {
  const qc = new QueryClient();
  render(
    <QueryClientProvider client={qc}>
      <ClubSwitcher />
    </QueryClientProvider>,
  );
  return qc;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ClubSwitcher (tema A)", () => {
  it("al elegir otro club, cambia la sesión con `switchClub`", async () => {
    switchClub.mockResolvedValueOnce(undefined);
    const qc = renderSwitcher();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Club" }), "c2");
    expect(switchClub).toHaveBeenCalledWith(qc, "c2");
  });

  it("el mismo club no hace nada", async () => {
    renderSwitcher();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Club" }), "c1");
    expect(switchClub).not.toHaveBeenCalled();
  });

  it("si falla, lo avisa y el selector vuelve a responder", async () => {
    switchClub.mockRejectedValueOnce(new Error("Ya no formas parte del equipo de ese club."));
    renderSwitcher();
    const select = screen.getByRole("combobox", { name: "Club" });
    await userEvent.selectOptions(select, "c2");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ya no formas parte del equipo de ese club."));
    expect(select).toBeEnabled();
  });
});
