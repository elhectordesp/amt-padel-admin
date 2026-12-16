/**
 * La ventana de crear y editar un patrocinador en A (R3 E4):
 * - lo que el back rechazaría (la web o la imagen sin http(s) ni dominio, el
 *   nombre vacío, un orden que no es un entero) se dice junto a su campo, con
 *   el foco ahí, y no se manda nada;
 * - un club no elige alcance: sus patrocinadores son de torneo y necesitan uno;
 * - lo que se manda al crear y al editar (las mismas peticiones que hoy);
 * - la imagen: más de 5 MB no se sube; subida, queda puesta;
 * - con cambios sin guardar, cerrar pregunta antes;
 * - la vista previa cuenta con los del mismo carrusel (activos y del mismo alcance).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { IMAGE_URL_MESSAGE, WEB_URL_MESSAGE } from "@/lib/utils/web-url";
import type { Sponsor } from "@/types";

vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
const admin = vi.hoisted(() => ({
  sponsors: { create: vi.fn(), update: vi.fn() },
  upload: { sponsorImage: vi.fn() },
}));
vi.mock("@/lib/services/admin", () => ({ adminService: admin }));

import { toast } from "@/lib/toast";
import { SponsorDialog } from "@/components/admin/torneo-a/sponsor-dialog";

const TOURNAMENTS = [
  { id: "t1", name: "Open de Primavera" },
  { id: "t2", name: "Liga de Otoño" },
];

const sponsor = (id: string, patch: Partial<Sponsor> = {}): Sponsor => ({
  id,
  name: `Patrocinador ${id}`,
  scope: "TOURNAMENT",
  displayOrder: 0,
  active: true,
  clickCount: 0,
  createdAt: "2026-10-01T00:00:00.000Z",
  ...patch,
});

function stubDesktop() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function renderDialog({
  editing,
  isClubUser = false,
  peers = [],
}: { editing?: Sponsor; isClubUser?: boolean; peers?: Sponsor[] } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  qc.setQueryData(["sponsors"], peers);
  const onClose = vi.fn();
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <SponsorDialog editing={editing} tournaments={TOURNAMENTS} isClubUser={isClubUser} onClose={onClose} />
      </div>
    </QueryClientProvider>,
  );
  return { user, onClose, qc, container: view.baseElement };
}

const nameInput = () => screen.getByRole("textbox", { name: "Nombre" });
const imageInput = () => screen.getByRole("textbox", { name: "Imagen del banner (opcional)" });
const webInput = () => screen.getByRole("textbox", { name: "Enlace al pulsar el banner (opcional)" });
const createButton = () => screen.getByRole("button", { name: "Crear patrocinador" });

/** Escribe de una vez, pegando: letra a letra el test va lento y no prueba nada más. */
async function fill(user: ReturnType<typeof userEvent.setup>, input: HTMLElement, text: string) {
  await user.click(input);
  await user.paste(text);
}

beforeEach(() => {
  vi.clearAllMocks();
  stubDesktop();
  admin.sponsors.create.mockResolvedValue({});
  admin.sponsors.update.mockResolvedValue({});
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SponsorDialog — errores junto al campo", () => {
  // Lo que el back rechazaría (http(s) y dominio con punto) se dice antes, también para la imagen
  it.each([
    ["https://raquetas.example", "javascript:alert(1)", IMAGE_URL_MESSAGE, imageInput],
    ["https://raquetas.example", "https://localhost/banner.png", IMAGE_URL_MESSAGE, imageInput],
    ["https://raquetas", "", WEB_URL_MESSAGE, webInput],
  ])("web %s e imagen «%s»: no lo manda y lo dice en su campo", async (websiteUrl, imageUrl, message, field) => {
    const { user } = renderDialog();
    await fill(user, nameInput(), "Raquetas");
    await fill(user, webInput(), websiteUrl);
    if (imageUrl) await fill(user, imageInput(), imageUrl);
    await user.click(createButton());

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(field()).toHaveAttribute("aria-invalid", "true");
    expect(field()).toHaveAccessibleDescription(expect.stringContaining(message));
    expect(field()).toHaveFocus();
    expect(admin.sponsors.create).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("sin nombre: lo pide, con el foco en el campo, y al escribir se quita el error", async () => {
    const { user } = renderDialog();
    await user.click(createButton());
    expect(await screen.findByText("Escribe el nombre del patrocinador")).toBeInTheDocument();
    expect(nameInput()).toHaveFocus();
    expect(admin.sponsors.create).not.toHaveBeenCalled();

    await user.type(nameInput(), "R");
    expect(screen.queryByText("Escribe el nombre del patrocinador")).not.toBeInTheDocument();
  });

  it("el orden tiene que ser un entero, 0 o más", async () => {
    const { user } = renderDialog();
    await fill(user, nameInput(), "Raquetas");
    const order = screen.getByRole("spinbutton", { name: "Orden de aparición" });
    await user.clear(order);
    await user.type(order, "-1");
    await user.click(createButton());
    expect(await screen.findByText("Escribe un número entero: 0 o más")).toBeInTheDocument();
    expect(admin.sponsors.create).not.toHaveBeenCalled();
  });
});

describe("SponsorDialog — club", () => {
  it("no ofrece alcance y exige el torneo; elegido, lo crea de ese torneo", async () => {
    const { user, onClose } = renderDialog({ isClubUser: true });
    expect(screen.queryByRole("radiogroup", { name: "Alcance" })).not.toBeInTheDocument();
    // Obligatorio: sin «(opcional)» ni «Sin torneo específico»
    const tournament = screen.getByRole("combobox", { name: "Torneo" });
    expect(within(tournament).queryByRole("option", { name: "Sin torneo específico" })).not.toBeInTheDocument();

    await fill(user, nameInput(), "Raquetas García");
    await user.click(createButton());
    expect(await screen.findByText("Elige el torneo al que asociar el patrocinador")).toBeInTheDocument();
    expect(tournament).toHaveFocus();
    expect(admin.sponsors.create).not.toHaveBeenCalled();

    await user.selectOptions(tournament, "t1");
    expect(screen.queryByText("Elige el torneo al que asociar el patrocinador")).not.toBeInTheDocument();
    await user.click(createButton());
    await waitFor(() =>
      expect(admin.sponsors.create).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Raquetas García", scope: "TOURNAMENT", tournamentId: "t1" }),
      ),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Patrocinador creado");
  });
});

describe("SponsorDialog — AMT", () => {
  it("de circuito: sin torneo y con lo escrito", async () => {
    const { user, onClose } = renderDialog();
    await user.click(screen.getByRole("radio", { name: "Circuito" }));
    expect(screen.queryByRole("combobox", { name: /Torneo/ })).not.toBeInTheDocument();
    await fill(user, nameInput(), "  Raquetas García  ");
    await fill(user, screen.getByRole("textbox", { name: "Lema (opcional)" }), "Tu tienda");
    await fill(user, webInput(), "https://raquetas.example");
    await user.click(screen.getByRole("checkbox", { name: "Activo" }));
    await user.click(createButton());

    await waitFor(() =>
      expect(admin.sponsors.create).toHaveBeenCalledWith({
        name: "Raquetas García",
        imageUrl: undefined,
        websiteUrl: "https://raquetas.example",
        tagline: "Tu tienda",
        scope: "CIRCUIT",
        tournamentId: undefined,
        autonomousCommunity: undefined,
        displayOrder: 0,
        active: false,
        validFrom: undefined,
        validUntil: undefined,
      }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("de torneo, el torneo es opcional («Sin torneo específico»)", async () => {
    const { user } = renderDialog();
    expect(screen.getByRole("radio", { name: "Torneo" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("combobox", { name: "Torneo (opcional)" })).toHaveValue("");
    await fill(user, nameInput(), "Raquetas");
    await user.click(createButton());
    await waitFor(() =>
      expect(admin.sponsors.create).toHaveBeenCalledWith(expect.objectContaining({ scope: "TOURNAMENT", tournamentId: undefined })),
    );
  });

  it("regional: con su comunidad y sin torneo", async () => {
    const { user } = renderDialog();
    await user.click(screen.getByRole("radio", { name: "Regional" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Comunidad autónoma (opcional)" }), "Andalucía");
    await fill(user, nameInput(), "Raquetas");
    await user.click(createButton());
    await waitFor(() =>
      expect(admin.sponsors.create).toHaveBeenCalledWith(
        expect.objectContaining({ scope: "REGIONAL", autonomousCommunity: "Andalucía", tournamentId: undefined }),
      ),
    );
  });

  it("editar: sale con sus datos y «Guardar cambios» manda la edición", async () => {
    const editing = sponsor("s1", {
      name: "Raquetas García",
      tagline: "Tu tienda",
      websiteUrl: "https://raquetas.example",
      tournamentId: "t2",
      displayOrder: 3,
      validFrom: "2026-11-01T00:00:00.000Z",
      validUntil: "2026-12-31T00:00:00.000Z",
    });
    const { user, onClose } = renderDialog({ editing, peers: [editing] });
    expect(screen.getByRole("dialog", { name: "Editar patrocinador" })).toBeInTheDocument();
    expect(nameInput()).toHaveValue("Raquetas García");
    expect(screen.getByRole("combobox", { name: "Torneo (opcional)" })).toHaveValue("t2");
    expect(screen.getByLabelText("Válido desde (opcional)")).toHaveValue("2026-11-01");

    await user.clear(nameInput());
    await fill(user, nameInput(), "Raquetas Pérez");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() =>
      expect(admin.sponsors.update).toHaveBeenCalledWith("s1", {
        name: "Raquetas Pérez",
        imageUrl: undefined,
        websiteUrl: "https://raquetas.example",
        tagline: "Tu tienda",
        scope: "TOURNAMENT",
        tournamentId: "t2",
        autonomousCommunity: undefined,
        displayOrder: 3,
        active: true,
        validFrom: "2026-11-01",
        validUntil: "2026-12-31",
      }),
    );
    expect(admin.sponsors.create).not.toHaveBeenCalled();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Patrocinador actualizado"));
    expect(onClose).toHaveBeenCalled();
  });

  it("si el back no lo guarda, lo dice y la ventana sigue abierta", async () => {
    admin.sponsors.create.mockRejectedValue(new Error("Ya hay un patrocinador con ese nombre"));
    const { user, onClose } = renderDialog();
    await fill(user, nameInput(), "Raquetas");
    await user.click(createButton());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ya hay un patrocinador con ese nombre"));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("SponsorDialog — imagen", () => {
  const fileInput = (root: HTMLElement) => root.querySelector<HTMLInputElement>('input[type="file"]')!;

  it("más de 5 MB: no la sube y lo dice en su campo", async () => {
    const { user, container } = renderDialog();
    const big = new File(["x"], "banner.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 5 * 1024 * 1024 + 1 });
    await user.upload(fileInput(container), big);
    expect(await screen.findByText("La imagen pesa más de 5 MB: elige una más ligera")).toBeInTheDocument();
    expect(admin.upload.sponsorImage).not.toHaveBeenCalled();
  });

  it("subida, su dirección queda en el campo y se ve", async () => {
    admin.upload.sponsorImage.mockResolvedValue({ imageUrl: "https://cdn.example.com/banner.png" });
    const { user, container } = renderDialog();
    const file = new File(["x"], "banner.png", { type: "image/png" });
    await user.upload(fileInput(container), file);
    await waitFor(() => expect(imageInput()).toHaveValue("https://cdn.example.com/banner.png"));
    expect(admin.upload.sponsorImage).toHaveBeenCalledWith(file);
    expect(screen.getByRole("img", { name: "La imagen del banner" })).toHaveAttribute("src", "https://cdn.example.com/banner.png");
  });

  it("si no se puede subir, lo dice en su campo", async () => {
    admin.upload.sponsorImage.mockRejectedValue(new Error("caído"));
    const { user, container } = renderDialog();
    await user.upload(fileInput(container), new File(["x"], "banner.png", { type: "image/png" }));
    expect(await screen.findByText("No se ha podido subir la imagen. Vuelve a intentarlo.")).toBeInTheDocument();
  });
});

describe("SponsorDialog — cerrar y vista previa", () => {
  it("con cambios sin guardar, «Cerrar» pregunta antes", async () => {
    const { user, onClose } = renderDialog();
    await fill(user, nameInput(), "Raquetas");
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(await screen.findByRole("alertdialog", { name: "¿Descartar los cambios?" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("la vista previa cuenta solo con los activos del mismo alcance y empieza en este banner", async () => {
    const { user } = renderDialog({
      peers: [
        sponsor("a", { name: "Bebidas Sol" }),
        sponsor("b", { name: "Apagado", active: false }),
        sponsor("c", { name: "Del circuito", scope: "CIRCUIT" }),
      ],
    });
    const preview = () => within(screen.getByRole("region", { name: "Vista previa en la app" }));
    expect(preview().getByText("Banner 2 de 2 (este)")).toBeInTheDocument();
    expect(preview().getByText("Nombre del patrocinador")).toBeInTheDocument();
    await fill(user, nameInput(), "Raquetas");
    expect(preview().getByText("Raquetas")).toBeInTheDocument();

    // Otro alcance, otro carrusel: el del circuito
    await user.click(screen.getByRole("radio", { name: "Circuito" }));
    expect(preview().getByText("Banner 2 de 2 (este)")).toBeInTheDocument();
    await user.click(preview().getByRole("button", { name: "Banner anterior" }));
    expect(preview().getByText("Del circuito")).toBeInTheDocument();
  });
});
