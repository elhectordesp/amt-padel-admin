/**
 * Mi perfil (/perfil) en el diseño nuevo (R5 E1): sirve igual al equipo de un club y a AMT. Los
 * datos de la cuenta son un borrador con un solo «Guardar» en el pie fijo (solo si hay cambios) y
 * aviso al salir; cambiar la contraseña es una acción aparte (sus tests, en account-forms.test.tsx).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/perfil",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const session = vi.hoisted(() => ({ role: "club" as "club" | "admin" | null, meRole: "CLUB" }));
vi.mock("@/lib/use-role", () => ({
  useRole: () => ({ role: session.role, clubId: session.role === "club" ? "c1" : null }),
  isClub: (r: string | null) => r === "club",
}));
vi.mock("@/lib/use-club-access", () => ({
  useClubAccess: () => ({ roles: null, can: () => true, known: true }),
}));
vi.mock("@/lib/use-accounts-enabled", () => ({ useAccountsEnabled: () => false }));
vi.mock("@/lib/account", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/account")>()),
  getMyProfile: vi.fn(),
  updateMyProfile: vi.fn(),
  changePassword: vi.fn(),
}));
vi.mock("@/lib/use-me", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/use-me")>()),
  useMe: () => ({ data: { id: "u1", name: "Ana López", role: session.meRole } }),
}));

import PerfilPage from "../../../app/(a)/perfil/page";
import { getMyProfile, updateMyProfile } from "@/lib/account";
import { ApiError } from "@/lib/api";
import { toast } from "@/lib/toast";

const PROFILE = { id: "u1", name: "Ana López", firstName: "Ana", lastName: "López", email: "ana@club.es", phone: "600111222" };

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PerfilPage />
    </QueryClientProvider>,
  );
}

const saveButton = () => screen.queryByRole("button", { name: "Guardar" });

describe("Mi perfil", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "club";
    session.meRole = "CLUB";
    vi.mocked(getMyProfile).mockResolvedValue(PROFILE);
  });

  it("equipo de un club: enseña el email y el rol sin dejar cambiarlos, y no hay navegación de sección", async () => {
    renderPage();
    expect(await screen.findByLabelText("Email")).toHaveValue("ana@club.es");
    expect(screen.getByLabelText("Email")).toBeDisabled();
    expect(screen.getByText("Admin de club")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mi perfil" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: /Secciones de/ })).not.toBeInTheDocument();
    // Sin cambios no hay «Guardar»: el pie no se ve
    expect(saveButton()).not.toBeInTheDocument();
  });

  it("AMT: la misma pantalla con su rol", async () => {
    session.role = "admin";
    session.meRole = "SUPERADMIN";
    renderPage();
    expect(await screen.findByLabelText("Email")).toHaveValue("ana@club.es");
    expect(screen.getByText("Super Admin")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cambiar contraseña" })).toBeInTheDocument();
    expect(saveButton()).not.toBeInTheDocument();
  });

  it("guarda nombre, apellidos y teléfono; vaciar el teléfono lo borra", async () => {
    vi.mocked(updateMyProfile).mockResolvedValueOnce(undefined);
    renderPage();
    fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: " Ana María " } });
    fireEvent.change(screen.getByLabelText(/Teléfono/), { target: { value: "" } });
    expect(screen.getByText("Hay cambios sin guardar en tus datos")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(updateMyProfile).toHaveBeenCalledWith({ firstName: "Ana María", lastName: "López", phone: null }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Datos guardados"));
  });

  it("un admin de club sin nombre ni apellidos (solo `name`) ve el nombre partido y guarda el teléfono sin apellidos", async () => {
    vi.mocked(getMyProfile).mockResolvedValue({ id: "u1", name: "Indoor", firstName: null, lastName: null, email: "club@x.es", phone: null });
    vi.mocked(updateMyProfile).mockResolvedValueOnce(undefined);
    renderPage();
    expect(await screen.findByLabelText("Nombre")).toHaveValue("Indoor");
    expect(screen.getByLabelText(/Apellidos/)).toHaveValue("");

    fireEvent.change(screen.getByLabelText(/Teléfono/), { target: { value: "600111222" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(updateMyProfile).toHaveBeenCalledWith({ firstName: "Indoor", lastName: "", phone: "600111222" }),
    );
  });

  it("con el nombre vacío no llama al servidor y lo dice", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("Escribe tu nombre.")).toBeInTheDocument();
    expect(updateMyProfile).not.toHaveBeenCalled();
  });

  it("un teléfono que no lo parece no se manda", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText(/Teléfono/), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("No parece un teléfono.")).toBeInTheDocument();
    expect(updateMyProfile).not.toHaveBeenCalled();
  });

  it("«Descartar» vuelve a lo guardado y esconde el pie", async () => {
    renderPage();
    const name = await screen.findByLabelText("Nombre");
    fireEvent.change(name, { target: { value: "Otra" } });
    expect(screen.getByRole("button", { name: "Guardar" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(name).toHaveValue("Ana");
    expect(saveButton()).not.toBeInTheDocument();
    expect(updateMyProfile).not.toHaveBeenCalled();
  });

  it("tras guardar, vuelve a pedir la cuenta y el pie desaparece con los datos nuevos", async () => {
    vi.mocked(updateMyProfile).mockResolvedValueOnce(undefined);
    vi.mocked(getMyProfile)
      .mockResolvedValueOnce(PROFILE)
      .mockResolvedValue({ ...PROFILE, firstName: "Ana María", name: "Ana María López" });
    renderPage();
    fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: "Ana María" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(saveButton()).not.toBeInTheDocument());
    expect(screen.getByLabelText("Nombre")).toHaveValue("Ana María");
    expect(getMyProfile).toHaveBeenCalledTimes(2);
  });

  it("si el back no lo guarda, enseña su mensaje y se queda lo escrito", async () => {
    vi.mocked(updateMyProfile).mockRejectedValueOnce(new ApiError("Teléfono duplicado", 409, "PHONE_TAKEN"));
    renderPage();
    fireEvent.change(await screen.findByLabelText("Nombre"), { target: { value: "Otra" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Teléfono duplicado"));
    expect(screen.getByLabelText("Nombre")).toHaveValue("Otra");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });

  it("si la cuenta no carga, lo dice y se puede reintentar; cambiar la contraseña sigue a mano", async () => {
    vi.mocked(getMyProfile).mockRejectedValueOnce(new Error("500")).mockResolvedValue(PROFILE);
    renderPage();
    expect(await screen.findByText("No se pudieron cargar tus datos.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Cambiar contraseña" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Nombre")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(await screen.findByLabelText("Nombre")).toHaveValue("Ana");
  });
});
