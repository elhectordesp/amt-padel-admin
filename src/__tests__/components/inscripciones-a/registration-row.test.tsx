/**
 * La fila de inscripciones de A (R3 E2, contrato §E2): qué se pinta (pareja,
 * categoría, estado, un chip de cobro por jugador), una acción principal según
 * el estado y el resto en «⋯», y qué ve cada rol. Cada acción llama a su
 * manejador con lo que toca; la fila no abre nada por su cuenta.
 */
import { describe, it, expect, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { Table } from "@/components/ui/table";
import { RegistrationRow } from "@/components/admin/inscripciones-a/registration-row";
import { canAccess, type ClubStaffRole } from "@/lib/club-permissions";
import type { PairRegistration } from "@/lib/utils/registration-pairs";
import type { AdminRegistration, RegistrationStatus } from "@/types";
import {
  PAID_YESTERDAY, REGISTRATION_CLOCK, registrationFor, type PaidState, type RegistrationContext,
} from "../../golden/registration-money-rows";
import { renderA } from "./render-a";

const can = (role: ClubStaffRole) => (area: Parameters<typeof canAccess>[1], level: Parameters<typeof canAccess>[2] = "read") =>
  canAccess([role], area, level);

function pairOf(reg: AdminRegistration): PairRegistration {
  return { pairKey: "k", ids: [reg.id, "reg-espejo"], primary: reg, status: reg.status };
}

interface Options {
  role?: ClubStaffRole;
  status?: RegistrationStatus;
  paid?: PaidState;
  price?: number;
  solo?: boolean;
  perPlayer?: boolean;
  showPayment?: boolean;
  severalCategories?: boolean;
  selectable?: boolean;
  selected?: boolean;
  busy?: boolean;
  waitPosition?: number;
  invited?: boolean;
  /** Cuándo cobró cada uno (de hoy, si no se dice). */
  paidAt?: RegistrationContext["paidAt"];
  partnerPaidAt?: RegistrationContext["partnerPaidAt"];
}

function show({
  role = "OWNER", status = "PENDING", paid = "none", price, solo, perPlayer = false, showPayment = true, severalCategories = true,
  selectable = false, selected = false, busy = false, waitPosition, invited = false, paidAt, partnerPaidAt,
}: Options = {}) {
  const base = registrationFor({ status, paid, price, solo, paidAt, partnerPaidAt });
  const reg: AdminRegistration = invited
    ? ({ ...base, partnerId: null, partner: null, partnerPayment: null, invitedPartner: { id: "u-inv", name: "Carla Gil" } } as unknown as AdminRegistration)
    : base;
  const handlers = {
    onCollect: vi.fn(), onCorrect: vi.fn(), onStatus: vi.fn(), onReplacePartner: vi.fn(),
    onMoveCategory: vi.fn(), onAvailability: vi.fn(), onCancel: vi.fn(), onToggle: vi.fn(),
  };
  const pair = pairOf(reg);
  const view = renderA(
    <Table label="Inscripciones">
      <RegistrationRow
        pair={pair}
        waitPosition={waitPosition}
        can={can(role)}
        clock={REGISTRATION_CLOCK}
        perPlayer={perPlayer}
        showPayment={showPayment}
        severalCategories={severalCategories}
        selectable={selectable}
        selected={selected}
        busy={busy}
        extraItems={[{ label: "Separar pareja", onSelect: vi.fn() }]}
        {...handlers}
      />
    </Table>,
  );
  return { ...view, ...handlers, reg, pair };
}

type Handlers = ReturnType<typeof show>;

const NAMES = "Ana López y Bea Ruiz";
const menuButton = (names = NAMES) => screen.getByRole("button", { name: `Más acciones de ${names}` });
async function openMenu(user: ReturnType<typeof renderA>["user"], names = NAMES) {
  await user.click(menuButton(names));
  const menu = await screen.findByRole("menu");
  return within(menu).getAllByRole("menuitem").map((i) => i.textContent);
}

describe("lo que se pinta", () => {
  it("los dos nombres, la categoría, el estado y un chip de cobro por jugador con su nombre", () => {
    show({ status: "CONFIRMED", paid: "titular" });
    expect(screen.getByText("Ana López")).toBeInTheDocument();
    expect(screen.getByText("Bea Ruiz")).toBeInTheDocument();
    expect(screen.getByText("Confirmada")).toBeInTheDocument();
    const chips = within(screen.getByRole("list", { name: `Cobro de ${NAMES}` })).getAllByRole("listitem").map((li) => li.textContent);
    expect(chips).toEqual(["Ana López · Cobrado (Efectivo)", "Bea Ruiz · Sin cobrar"]);
  });

  it("sin ver los cobros (`showPayment` apagado) no hay lista de cobro: ni «Sin cobrar» ni «Cobrado»", () => {
    show({ status: "CONFIRMED", paid: "titular", showPayment: false });
    expect(screen.getByText("Ana López")).toBeInTheDocument();
    expect(screen.getByText("Confirmada")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: `Cobro de ${NAMES}` })).toBeNull();
    expect(screen.queryByText(/Sin cobrar|Cobrado/)).toBeNull();
  });

  it("los dos jugadores van uno debajo del otro, no en línea (si caben, saldrían pegados: «Ana LópezBea Ruiz»)", () => {
    show({ status: "CONFIRMED" });
    for (const name of ["Ana López", "Bea Ruiz"]) {
      const person = screen.getByText(name).closest('[data-slot="person-name"]');
      expect(person).toHaveClass("flex");
      expect(person).not.toHaveClass("inline-flex");
    }
  });

  it("en espera dice su puesto en la cola; por confirmar, «Por confirmar»", () => {
    show({ status: "WAITLIST", waitPosition: 2 });
    expect(screen.getByText("En espera · 2.ª")).toBeInTheDocument();
  });

  it("sin compañero: «Sin pareja» en un torneo y «Suelto» en una rueda", () => {
    const first = show({ solo: true });
    expect(screen.getByText("Sin pareja")).toBeInTheDocument();
    first.unmount();
    show({ solo: true, perPlayer: true });
    expect(screen.getByText("Suelto")).toBeInTheDocument();
  });

  it("con la invitación pendiente, lo dice bajo los nombres", () => {
    show({ invited: true });
    expect(screen.getByText("invitada: Carla Gil (pendiente)")).toBeInTheDocument();
  });

  it("la casilla de elegir solo sale si la tabla deja elegir, y avisa de quién es", async () => {
    const off = show();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    off.unmount();

    const on = show({ selectable: true, selected: true });
    const box = screen.getByRole("checkbox", { name: `Elegir a ${NAMES}` });
    expect(box).toBeChecked();
    await on.user.click(box);
    expect(on.onToggle).toHaveBeenCalledTimes(1);
  });
});

describe("la acción principal", () => {
  it("con las dos por cobrar: «Cobrar pareja», con el nombre de la pareja para el lector de pantalla", async () => {
    const { user, onCollect, reg } = show({ paid: "none" });
    const primary = screen.getByRole("button", { name: `Cobrar pareja de ${NAMES}` });
    expect(primary).toHaveTextContent("Cobrar pareja");
    await user.click(primary);
    expect(onCollect).toHaveBeenCalledWith(reg);
  });

  it("con una sola por cobrar: «Cobrar a {nombre}»", () => {
    show({ paid: "titular" });
    expect(screen.getByRole("button", { name: "Cobrar a Bea Ruiz" })).toBeInTheDocument();
  });

  it("por confirmar y ya cobrada: «Confirmar» pide CONFIRMED para la pareja", async () => {
    const { user, onStatus, pair } = show({ status: "PENDING", paid: "both" });
    await user.click(screen.getByRole("button", { name: `Confirmar la inscripción de ${NAMES}` }));
    expect(onStatus).toHaveBeenCalledWith(pair, "CONFIRMED");
  });

  it("confirmada y cobrada: no hay principal", () => {
    show({ status: "CONFIRMED", paid: "both" });
    expect(screen.queryByRole("button", { name: /^(Cobrar|Confirmar)/ })).not.toBeInTheDocument();
  });

  it("cambiando de estado, la principal y «⋯» no repiten nada", async () => {
    const { user } = show({ busy: true });
    expect(screen.getByRole("button", { name: `Cobrar pareja de ${NAMES}` })).toBeDisabled();
    await user.click(menuButton());
    const cancel = await screen.findByRole("menuitem", { name: "Cancelar inscripción" });
    expect(cancel).toHaveAttribute("aria-disabled", "true");
  });
});

describe("el menú «⋯»", () => {
  it("un gestor ve todo en su orden, con lo añadido por la tabla antes de lo destructivo, que va el último", async () => {
    const { user } = show({ status: "PENDING", paid: "titular" });
    expect(await openMenu(user)).toEqual([
      "Confirmar",
      "Mover a espera",
      "Cambiar pareja",
      "Cambiar categoría",
      "Disponibilidad",
      "Corregir cobro de Ana López",
      "Separar pareja",
      "Cancelar inscripción",
    ]);
  });

  it.each([
    ["Confirmar", (h: Handlers) => expect(h.onStatus).toHaveBeenCalledWith(h.pair, "CONFIRMED")],
    ["Mover a espera", (h: Handlers) => expect(h.onStatus).toHaveBeenCalledWith(h.pair, "WAITLIST")],
    ["Cambiar pareja", (h: Handlers) => expect(h.onReplacePartner).toHaveBeenCalledWith(h.reg)],
    ["Cambiar categoría", (h: Handlers) => expect(h.onMoveCategory).toHaveBeenCalledWith(h.pair)],
    ["Disponibilidad", (h: Handlers) => expect(h.onAvailability).toHaveBeenCalledWith(h.reg.id)],
    ["Corregir cobro de Ana López", (h: Handlers) => expect(h.onCorrect).toHaveBeenCalledWith(h.reg, "titular")],
    ["Cancelar inscripción", (h: Handlers) => expect(h.onCancel).toHaveBeenCalledWith(h.pair)],
  ])("«%s» llama a su manejador con lo que toca", async (name, check) => {
    const view = show({ status: "PENDING", paid: "titular" });
    await view.user.click(menuButton());
    await view.user.click(await screen.findByRole("menuitem", { name }));
    check(view);
  });

  it("una cancelada se reactiva confirmada o en espera, no se cobra ni se cancela, y su cobro se corrige", async () => {
    const { user, onStatus, onCorrect, pair, reg } = show({ status: "CANCELLED", paid: "both" });
    expect(await openMenu(user)).toEqual([
      "Reactivar como confirmada", "Reactivar en espera", "Disponibilidad",
      "Corregir cobro de Ana López", "Corregir cobro de Bea Ruiz", "Separar pareja",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Reactivar en espera" }));
    expect(onStatus).toHaveBeenCalledWith(pair, "WAITLIST");
    await user.click(menuButton());
    await user.click(await screen.findByRole("menuitem", { name: "Corregir cobro de Bea Ruiz" }));
    expect(onCorrect).toHaveBeenCalledWith(reg, "partner");
  });

  it("una cancelada sin cobros no ofrece corregir nada", async () => {
    const { user } = show({ status: "CANCELLED", paid: "none" });
    const items = await openMenu(user);
    expect(items.some((t) => /^Corregir cobro/.test(t ?? ""))).toBe(false);
  });

  it("con una sola categoría no se ofrece «Cambiar categoría»; en una rueda tampoco cambiar pareja ni disponibilidad", async () => {
    const first = show({ severalCategories: false });
    expect(await openMenu(first.user)).not.toContain("Cambiar categoría");
    first.unmount();

    const rueda = show({ perPlayer: true });
    const items = await openMenu(rueda.user);
    expect(items).not.toContain("Cambiar pareja");
    expect(items).not.toContain("Disponibilidad");
  });

  it("un suelto ofrece «Poner pareja» en vez de «Cambiar pareja»", async () => {
    const { user } = show({ solo: true });
    const items = await openMenu(user, "Ana López");
    expect(items).toContain("Poner pareja");
    expect(items).not.toContain("Cambiar pareja");
  });
});

describe("por rol (contrato §E2)", () => {
  const MANAGE = ["Confirmar", "Mover a espera", "Cambiar pareja", "Cambiar categoría", "Cancelar inscripción"];

  it.each(["OWNER", "MANAGER", "TOURNAMENTS"] as const)("%s gestiona y cobra", async (role) => {
    const { user } = show({ role, status: "PENDING", paid: "titular", selectable: true });
    expect(screen.getByRole("button", { name: "Cobrar a Bea Ruiz" })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: `Elegir a ${NAMES}` })).toBeInTheDocument();
    const items = await openMenu(user);
    for (const label of MANAGE) expect(items).toContain(label);
    expect(items).toContain("Corregir cobro de Ana López");
  });

  it("RECEPTION cobra y corrige el cobro, pero no pinta ninguna acción de gestionar", async () => {
    const { user } = show({ role: "RECEPTION", status: "PENDING", paid: "titular" });
    expect(screen.getByRole("button", { name: "Cobrar a Bea Ruiz" })).toBeEnabled();
    const items = await openMenu(user);
    expect(items).toContain("Corregir cobro de Ana López");
    for (const label of MANAGE) expect(items).not.toContain(label);
  });

  it.each(["RESULTS", "COACH"] as const)("%s solo mira: ni cobrar ni gestionar", async (role) => {
    const { user } = show({ role, status: "PENDING", paid: "titular" });
    expect(screen.queryByRole("button", { name: /^Cobrar/ })).not.toBeInTheDocument();
    expect(await openMenu(user)).toEqual(["Disponibilidad", "Separar pareja"]);
  });
});

describe("el cobro de otro día (sin las cuentas, no se corrige)", () => {
  const LOCKED = (names: string) => `Se cobró otro día: corregir el cobro de ${names} es del propietario o el gestor.`;

  it("Recepción: sin «Corregir cobro» del de ayer y la fila dice que es del propietario o el gestor", async () => {
    const { user } = show({ role: "RECEPTION", status: "CONFIRMED", paid: "both", paidAt: PAID_YESTERDAY, partnerPaidAt: PAID_YESTERDAY });
    expect(screen.getByText(LOCKED("Ana López y Bea Ruiz"))).toBeInTheDocument();
    const items = await openMenu(user);
    expect(items.some((t) => /^Corregir cobro/.test(t ?? ""))).toBe(false);
  });

  it("Torneos: por jugador, corrige el de hoy y dice solo de quién es el de otro día", async () => {
    const { user, onCorrect, reg } = show({ role: "TOURNAMENTS", status: "CONFIRMED", paid: "both", partnerPaidAt: PAID_YESTERDAY });
    expect(screen.getByText(LOCKED("Bea Ruiz"))).toBeInTheDocument();
    const items = await openMenu(user);
    expect(items).toContain("Corregir cobro de Ana López");
    expect(items).not.toContain("Corregir cobro de Bea Ruiz");
    await user.click(screen.getByRole("menuitem", { name: "Corregir cobro de Ana López" }));
    expect(onCorrect).toHaveBeenCalledWith(reg, "titular");
  });

  it("sin fecha del cobro tampoco se corrige", () => {
    show({ role: "RECEPTION", status: "CONFIRMED", paid: "titular", paidAt: null });
    expect(screen.getByText(LOCKED("Ana López"))).toBeInTheDocument();
  });

  it.each(["OWNER", "MANAGER"] as const)("%s lo corrige y la fila no dice nada de otro día", async (role) => {
    const { user } = show({ role, status: "CONFIRMED", paid: "both", paidAt: PAID_YESTERDAY, partnerPaidAt: null });
    expect(screen.queryByText(/Se cobró otro día/)).not.toBeInTheDocument();
    const items = await openMenu(user);
    expect(items).toEqual(expect.arrayContaining(["Corregir cobro de Ana López", "Corregir cobro de Bea Ruiz"]));
  });

  it("el cobro de hoy no dice nada de otro día", () => {
    show({ role: "RECEPTION", status: "CONFIRMED", paid: "both" });
    expect(screen.queryByText(/Se cobró otro día/)).not.toBeInTheDocument();
  });
});
