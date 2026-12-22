/**
 * La fila de Clubes en A: una acción principal según el estado y el resto en «⋯». Un club por
 * configurar con sus datos se activa; si le falta propietario, se le invita; en cualquier otro
 * caso se edita. El «⋯» ofrece lo mismo que las seis acciones de la tarjeta de antes.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, within } from "@testing-library/react";
import { Table } from "@/components/ui/table";
import { ClubRow, clubPrimary, type ClubRowActions } from "@/components/admin/amt-a/club-row";
import type { Club } from "@/types";
import { renderA } from "../inscripciones-a/render-a";

vi.mock("@/components/admin/amt-a/club-accounts-toggle", () => ({
  ClubAccountsToggle: ({ clubName, enabled }: { clubName?: string; enabled: boolean }) => (
    <span>Cuentas {clubName} {String(enabled)}</span>
  ),
  ClubTreasuryToggle: ({ enabled, accountsEnabled }: { enabled: boolean; accountsEnabled: boolean }) => (
    <span>Tesorería {String(enabled)} {String(accountsEnabled)}</span>
  ),
}));

const CLUB: Club = { id: "c1", name: "Club Uno", city: "Madrid", active: true, status: "active", pendingSetup: false, tournamentCount: 3 };

function show(club: Partial<Club> = {}, { working = false } = {}) {
  const actions: ClubRowActions = {
    edit: vi.fn(), courts: vi.fn(), bookings: vi.fn(), admins: vi.fn(), askToggle: vi.fn(), activate: vi.fn(), support: vi.fn(),
  };
  const merged = { ...CLUB, ...club };
  const view = renderA(
    <Table label="Clubes">
      <Table.Head>
        <Table.Col primary>Club</Table.Col>
        <Table.Col>Módulos</Table.Col>
        <Table.Col priority={3}>Contacto</Table.Col>
        <Table.Col priority={2}>Torneos</Table.Col>
        <Table.Col actions>Acciones</Table.Col>
      </Table.Head>
      <ClubRow club={merged} actions={actions} working={working} />
    </Table>,
  );
  return { ...view, actions, club: merged };
}

async function openMenu(user: ReturnType<typeof show>["user"], name = CLUB.name) {
  await user.click(screen.getByRole("button", { name: `Más acciones de ${name}` }));
  return screen.findByRole("menu");
}
const itemNames = (menu: HTMLElement) => within(menu).getAllByRole("menuitem").map((i) => i.textContent);

beforeEach(() => vi.clearAllMocks());

describe("clubPrimary", () => {
  it("activar si está por configurar y ya tiene sus datos; invitar si además le falta propietario; si no, editar", () => {
    expect(clubPrimary({ ...CLUB, status: "pending", pendingSetup: false, hasOwner: false })).toBe("activate");
    expect(clubPrimary({ ...CLUB, status: "pending", pendingSetup: true, hasOwner: false })).toBe("invite");
    expect(clubPrimary({ ...CLUB, status: "pending", pendingSetup: true })).toBe("edit");
    expect(clubPrimary({ ...CLUB, status: "deactivated", active: false })).toBe("edit");
    expect(clubPrimary(CLUB)).toBe("edit");
  });
});

describe("ClubRow", () => {
  it("un club activo: «Editar» con su nombre, y el «⋯» con pistas, reservas, administradores, soporte y desactivar", async () => {
    const { user, actions, club } = show();
    await user.click(screen.getByRole("button", { name: "Editar Club Uno" }));
    expect(actions.edit).toHaveBeenCalledWith(club);

    const menu = await openMenu(user);
    expect(itemNames(menu)).toEqual([
      "Pistas", "Reservas del club", "Administradores del club", "Entrar como soporte", "Desactivar club",
    ]);
  });

  it("cada opción del «⋯» llama a su acción con el club", async () => {
    const { user, actions, club } = show();
    const pick = async (item: string) => {
      await user.click(await within(await openMenu(user)).findByRole("menuitem", { name: item }));
    };
    await pick("Pistas");
    await pick("Reservas del club");
    await pick("Administradores del club");
    await pick("Entrar como soporte");
    await pick("Desactivar club");

    expect(actions.courts).toHaveBeenCalledWith(club);
    expect(actions.bookings).toHaveBeenCalledWith(club);
    expect(actions.admins).toHaveBeenCalledWith(club);
    expect(actions.support).toHaveBeenCalledWith(club);
    expect(actions.askToggle).toHaveBeenCalledWith(club);
  });

  it("por configurar con sus datos y sin propietario: «Activar club» es lo principal y invitar va en el «⋯», con «Editar club»", async () => {
    const { user, actions, club } = show({ status: "pending", active: false, pendingSetup: false, hasOwner: false });
    expect(screen.getByText("Por configurar")).toBeInTheDocument();
    expect(screen.getByText("Sin propietario")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Editar/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Activar club Club Uno" }));
    expect(actions.activate).toHaveBeenCalledWith(club);

    const menu = await openMenu(user);
    expect(itemNames(menu)).toEqual([
      "Editar club", "Invitar al propietario", "Pistas", "Reservas del club", "Administradores del club",
      "Entrar como soporte", "Desactivar club",
    ]);
  });

  it("por configurar sin propietario y con datos de relleno: «Invitar al propietario» es lo principal", async () => {
    const { user, actions, club } = show({ status: "pending", active: false, pendingSetup: true, hasOwner: false });
    await user.click(screen.getByRole("button", { name: "Invitar al propietario de Club Uno" }));
    expect(actions.admins).toHaveBeenCalledWith(club);
    expect(itemNames(await openMenu(user))).not.toContain("Invitar al propietario");
  });

  it("un club desactivado ofrece reactivar, y uno de un back anterior (sin status), activar", async () => {
    const off = show({ status: "deactivated", active: false });
    expect(itemNames(await openMenu(off.user))).toContain("Reactivar club");
    off.unmount();

    const old = show({ status: undefined, active: false });
    expect(screen.getByText("Inactivo")).toBeInTheDocument();
    expect(itemNames(await openMenu(old.user))).toContain("Activar club");
  });

  it("mientras trabaja (desactivando o entrando como soporte) no deja desactivar ni entrar otra vez", async () => {
    const { user } = show({}, { working: true });
    const menu = await openMenu(user);
    expect(within(menu).getByRole("menuitem", { name: "Desactivar club" })).toHaveAttribute("aria-disabled", "true");
    expect(within(menu).getByRole("menuitem", { name: "Entrar como soporte" })).toHaveAttribute("aria-disabled", "true");
  });

  it("los interruptores de módulo llevan el nombre del club y reciben su estado", () => {
    show({ accountsEnabled: true, treasuryEnabled: false });
    expect(screen.getByText("Cuentas Club Uno true")).toBeInTheDocument();
    expect(screen.getByText("Tesorería false true")).toBeInTheDocument();
  });

  it("los torneos del club, solo si tiene", () => {
    const { unmount } = show();
    expect(screen.getAllByText("3 torneos").length).toBeGreaterThan(0);
    unmount();
    show({ tournamentCount: 1 });
    expect(screen.getAllByText("1 torneo").length).toBeGreaterThan(0);
  });
});
