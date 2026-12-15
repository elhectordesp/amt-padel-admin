/**
 * El layout de app/(a) (spec R1 §2.9, pieza 4): pinta el armazón A alrededor de
 * su página. El catálogo de componentes, que ya vivía en (a), sigue
 * funcionando dentro de él, en el tema A (y en producción, 404).
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const notFound = vi.hoisted(() => vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/catalogo-ui",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  notFound,
}));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: "club", clubId: "c1" }),
  isClub: (role: string | null) => role === "club",
}));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: () => true, known: true }) }));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
vi.mock("@/lib/use-me", () => ({
  useMe: () => ({ data: undefined, isLoading: false, isError: false }),
  roleLabel: () => "",
  ME_QUERY_KEY: ["admin-me"],
}));
vi.mock("@/components/ui-copy-sync", () => ({ UiCopySync: () => null }));
vi.mock("@/components/shell/notices-bell", () => ({ NoticesBell: () => null }));

import ALayout from "../../../app/(a)/layout";
import CatalogoUiPage from "../../../app/(a)/catalogo-ui/page";

function renderInLayout(page: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ALayout>{page}</ALayout>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  // El ancho de la pantalla para `useMediaQuery` (jsdom no trae matchMedia): el PC.
  // El catálogo pinta `Segmented`, que en el móvil pasa a `Select`
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("app/(a)/layout", () => {
  it("pinta su página dentro del armazón del tema A", () => {
    renderInLayout(<p>Página A</p>);
    const page = screen.getByText("Página A");
    expect(page.closest('[data-ui="a"]')).not.toBeNull();
    expect(page.closest("main")).toHaveAttribute("id", "contenido");
  });

  it("el catálogo sigue abriéndose, ahora dentro del armazón A", () => {
    renderInLayout(<CatalogoUiPage />);
    const title = screen.getByRole("heading", { level: 1, name: "Catálogo de componentes" });
    expect(title.closest('[data-ui="a"]')).not.toBeNull();
    expect(screen.getByRole("table", { name: "Próximas reservas" })).toBeInTheDocument();
  });

  it("en producción, el catálogo da 404", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(() => renderInLayout(<CatalogoUiPage />)).toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });
});
