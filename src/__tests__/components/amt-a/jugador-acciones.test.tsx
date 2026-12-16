/**
 * Ficha del jugador en A (R5 E2): las acciones que antes no tenían test y que ahora cuelgan de la
 * cabecera: «Cambiar categoría» (validación y envío), «Eliminar jugador» (con o sin «La baja la pide
 * el propio jugador»), «Compartir invitación» (el aviso del enlace nuevo y WhatsApp) y las pestañas
 * con su cuenta.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { stubWidth } from "../inscripciones-a/render-a";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "p-1" }),
  useRouter: () => ({ push }),
}));
const toastMock = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toastMock }));
vi.mock("@/components/shell/use-shell-nav", () => ({
  useShellNav: () => ({ role: "admin", groups: [], active: null }),
}));
// jsdom no pinta canvas: basta con saber qué enlace lleva el código
vi.mock("qrcode.react", () => ({
  QRCodeCanvas: ({ value }: { value: string }) => <div data-testid="qr" data-value={value} />,
}));
const playersMock = vi.hoisted(() => ({
  detail: vi.fn(), categoryHistory: vi.fn(), registrations: vi.fn(), auditLog: vi.fn(),
  changeLevel: vi.fn(), delete: vi.fn(), resendInvite: vi.fn(), getInviteLink: vi.fn(),
}));
vi.mock("@/lib/services/admin", () => ({ adminService: { players: playersMock } }));

import JugadorDetailPage from "../../../../app/(a)/jugadores/[id]/page";

const player = {
  id: "p-1", name: "Ana López", email: "ana@x.com", gender: "F", level: "3a",
  played: 4, wins: 3, points: 100, trend: "up", managedByAdmin: true, activationStatus: "invited",
};

function renderPage() {
  stubWidth(1280);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <JugadorDetailPage />
    </QueryClientProvider>,
  );
  return { user };
}

/** Abre el «⋯» de la cabecera y devuelve la opción. */
async function menuItem(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click((await screen.findAllByRole("button", { name: "Más acciones" }))[0]);
  return screen.findByRole("menuitem", { name });
}

beforeEach(() => {
  vi.clearAllMocks();
  playersMock.detail.mockResolvedValue(player);
  playersMock.categoryHistory.mockResolvedValue([]);
  playersMock.registrations.mockResolvedValue([]);
  playersMock.auditLog.mockResolvedValue([]);
});

describe("JugadorDetailPage en A — cabecera y pestañas", () => {
  it("dice quién es con su categoría, el acceso a la app y la tendencia, y cuenta cada pestaña", async () => {
    playersMock.registrations.mockResolvedValue([
      { id: "r-1", tournamentId: "t-1", tournament: "Open Ribera", startDate: "2026-11-20T00:00:00.000Z", categoryId: "c-1", gender: "F", level: "3a", status: "WAITLIST", paid: false },
    ]);
    renderPage();

    expect(await screen.findByRole("heading", { level: 1, name: "Ana López" })).toBeInTheDocument();
    // La categoría con su género: en la cabecera y en la fila de la inscripción
    expect(screen.getAllByText("Fem. 3ª")).toHaveLength(2);
    expect(screen.getByText("Invitado — pendiente")).toBeInTheDocument();
    expect(screen.getByText("Subiendo")).toBeInTheDocument();
    expect(await screen.findByRole("tab", { name: "Torneos · 1" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Partidos · 0" })).toBeInTheDocument();
    // La inscripción en espera sale con los textos de A y sin cobrar
    expect(screen.getByText("En espera")).toBeInTheDocument();
    expect(screen.getByText("Sin cobrar")).toBeInTheDocument();
  });

  it("un jugador que ya activó su cuenta no ofrece invitarlo, pero sí eliminarlo", async () => {
    playersMock.detail.mockResolvedValue({ ...player, activationStatus: "active" });
    const { user } = renderPage();

    expect(await menuItem(user, "Eliminar jugador")).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Compartir invitación" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /invitación$/ })).not.toBeInTheDocument();
  });
});

describe("JugadorDetailPage en A — «Cambiar categoría»", () => {
  it("sin elegir categoría ni motivo, lo dice y no manda nada; con los dos, cambia y avisa", async () => {
    playersMock.changeLevel.mockResolvedValue({});
    const { user } = renderPage();

    await user.click(await screen.findByRole("button", { name: "Cambiar categoría" }));
    const dialog = await screen.findByRole("dialog", { name: "Cambiar categoría" });
    await user.click(within(dialog).getByRole("button", { name: "Confirmar cambio" }));

    expect(await within(dialog).findByText("Selecciona una categoría")).toBeInTheDocument();
    expect(within(dialog).getByText("Añade una razón (mínimo 5 caracteres)")).toBeInTheDocument();
    expect(playersMock.changeLevel).not.toHaveBeenCalled();
    // La actual no se ofrece
    expect(within(dialog).queryByRole("option", { name: "3ª" })).not.toBeInTheDocument();

    await user.selectOptions(within(dialog).getByLabelText("Nueva categoría"), "2a");
    await user.type(within(dialog).getByLabelText("Motivo del cambio"), "Resultados consistentes");
    await user.click(within(dialog).getByRole("button", { name: "Confirmar cambio" }));

    await waitFor(() => expect(playersMock.changeLevel).toHaveBeenCalledWith("p-1", "2a", "Resultados consistentes"));
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledWith("Categoría actualizada"));
  });
});

describe("JugadorDetailPage en A — «Eliminar jugador»", () => {
  it("pide confirmación y, sin marcar la petición del jugador, elimina conservando el nombre", async () => {
    playersMock.delete.mockResolvedValue({});
    const { user } = renderPage();

    await user.click(await menuItem(user, "Eliminar jugador"));
    const dialog = await screen.findByRole("alertdialog", { name: "Eliminar jugador" });
    expect(dialog).toHaveTextContent("Su nombre se mantiene en los cuadros y resultados en los que jugó.");
    expect(playersMock.delete).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Eliminar jugador" }));

    await waitFor(() => expect(playersMock.delete).toHaveBeenCalledWith("p-1", { erasure: false }));
    expect(toastMock.success).toHaveBeenCalledWith("Jugador eliminado");
    expect(push).toHaveBeenCalledWith("/jugadores");
  });

  it("con «La baja la pide el propio jugador» manda la supresión y avisa si el servidor no la hizo", async () => {
    playersMock.delete.mockResolvedValue({});
    const { user } = renderPage();

    await user.click(await menuItem(user, "Eliminar jugador"));
    const dialog = await screen.findByRole("alertdialog", { name: "Eliminar jugador" });
    await user.click(within(dialog).getByRole("checkbox", { name: "La baja la pide el propio jugador" }));
    expect(dialog).toHaveTextContent("aparecerá como «Usuario eliminado»");
    await user.click(within(dialog).getByRole("button", { name: "Eliminar jugador" }));

    await waitFor(() => expect(playersMock.delete).toHaveBeenCalledWith("p-1", { erasure: true }));
    expect(toastMock.error).toHaveBeenCalledWith("Se ha eliminado, pero sin anonimizar su nombre. Avisa al equipo técnico.");
  });
});

describe("JugadorDetailPage en A — invitar", () => {
  let open: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    open = vi.spyOn(window, "open").mockReturnValue(null);
  });
  afterEach(() => open.mockRestore());

  it("«Reenviar invitación» la manda y lo dice", async () => {
    playersMock.resendInvite.mockResolvedValue({});
    const { user } = renderPage();

    await user.click(await menuItem(user, "Reenviar invitación"));

    await waitFor(() => expect(playersMock.resendInvite).toHaveBeenCalledWith("p-1"));
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledWith("Invitación reenviada"));
  });

  it("a quien aún no se ha invitado se le ofrece «Enviar invitación»", async () => {
    playersMock.detail.mockResolvedValue({ ...player, activationStatus: "pending_invite" });
    const { user } = renderPage();

    expect(await menuItem(user, "Enviar invitación")).toBeInTheDocument();
  });

  it("«Compartir invitación» avisa de que el enlace anterior deja de valer y abre WhatsApp con el nuevo", async () => {
    playersMock.getInviteLink.mockResolvedValue({ url: "https://amt.test/activar/abc", name: "Ana" });
    const { user } = renderPage();

    await user.click(await menuItem(user, "Compartir invitación"));
    const dialog = await screen.findByRole("dialog", { name: "Compartir invitación" });
    expect(dialog).toHaveTextContent("Se crea un enlace nuevo: el de la invitación que se le envió por email deja de valer.");
    await user.click(within(dialog).getByRole("button", { name: "Enviar por WhatsApp" }));

    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    const [url] = open.mock.calls[0] as [string];
    expect(url).toContain("https://wa.me/?text=");
    expect(decodeURIComponent(url)).toContain("https://amt.test/activar/abc");
  });

  it("«Mostrar código QR» abre el código con el aviso de los siete días", async () => {
    playersMock.getInviteLink.mockResolvedValue({ url: "https://amt.test/activar/abc", name: "Ana" });
    const { user } = renderPage();

    await user.click(await menuItem(user, "Compartir invitación"));
    await user.click(within(await screen.findByRole("dialog", { name: "Compartir invitación" })).getByRole("button", { name: "Mostrar código QR" }));

    const qr = await screen.findByRole("dialog", { name: "Código QR de activación" });
    expect(within(qr).getByTestId("qr")).toHaveAttribute("data-value", "https://amt.test/activar/abc");
    expect(qr).toHaveTextContent("Válido 7 días");
    expect(within(qr).getByRole("button", { name: "Descargar PNG" })).toBeInTheDocument();
  });
});
