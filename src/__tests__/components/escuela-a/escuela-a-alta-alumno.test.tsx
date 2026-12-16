/**
 * Alta de un alumno en un grupo, en A (R4 E1, contrato §E1): el alumno es un cliente
 * del club (selector de persona, con el alta rápida de quien aún no lo es), se dice
 * cuando es menor y con quién avisar (su tutor), la lista de alumnos nombra a cada
 * uno con su «Sin app», «Menor» o «Socio» (`PersonName`) y, si el grupo tiene cuota,
 * «Cobrar primera cuota» prepara la de este mes y abre su cobro (`FeePaymentDialog`).
 * Porte de `escuela-grupo-page` (alumnos con aforo y bajas) y de
 * `school-members-section` (pago, descuento y baja temporal).
 *
 * «Ahora»: miércoles 18/11/2026.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn(), undo: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));

const school = vi.hoisted(() => ({ members: { add: vi.fn(), leave: vi.fn(), update: vi.fn() } }));
vi.mock("@/lib/services/school", async (orig) => {
  const actual = await orig<typeof import("@/lib/services/school")>();
  return { ...actual, schoolService: { ...actual.schoolService, ...school } };
});
const billing = vi.hoisted(() => ({ fees: { generate: vi.fn(), list: vi.fn() } }));
vi.mock("@/lib/services/school-billing", async (orig) => {
  const actual = await orig<typeof import("@/lib/services/school-billing")>();
  return { ...actual, schoolBillingService: { ...actual.schoolBillingService, ...billing } };
});
const customers = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/services/club-customers", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/club-customers")>()),
  clubCustomersService: customers,
}));
// El cobro de la cuota tiene sus propios tests (R4 E2): aquí, que se abre con la cuota del alumno
vi.mock("@/components/admin/escuela-a/fee-payment-dialog", () => ({
  FeePaymentDialog: ({ fee, onClose }: { fee: { feeId: string; customerName: string | null; pendingCents: number; month: string }; onClose: () => void }) => (
    <div role="dialog" aria-label="Cobrar cuota">
      cuota {fee.feeId} · {fee.customerName} · {fee.pendingCents} · {fee.month}
      <button onClick={onClose}>Cerrar el cobro</button>
    </div>
  ),
}));

import { GroupStudents } from "@/components/admin/escuela-a/group-students";
import type { SchoolGroupDetail, SchoolGroupMember } from "@/types/school";

const WAIT = { timeout: 5000 };
const TZ = "Europe/Madrid";

const member = (id: string, name: string, over: Partial<SchoolGroupMember> = {}): SchoolGroupMember => ({
  id, clubCustomerId: `cc-${id}`, name, joinedAt: "2026-09-14T08:00:00.000Z", leftAt: null,
  billing: "MONTHLY", discountCents: null, discountReason: null, pausedFrom: null, pausedUntil: null,
  pauseReason: null, voucherRemaining: null, ...over,
});

const group = (members: SchoolGroupMember[], over: Partial<SchoolGroupDetail> = {}) =>
  ({
    id: "g1", clubId: "c1", name: "Iniciación", level: null, maxStudents: 6, monthlyFeeCents: 8000,
    startDate: "2026-09-14", endDate: "2027-06-18", notes: null, activity: "ACADEMY", archivedAt: null,
    createdAt: "", coach: null, slots: [], members, activeStudents: members.filter((m) => m.leftAt === null).length,
    sessions: [], ...over,
  }) as SchoolGroupDetail;

const NURIA = {
  id: "cc-9", name: "Nuria Nueva", phone: "611222333", email: null, archivedAt: null,
  hasAccount: true, isMinor: false, isMember: false, birthDate: null, age: null, guardianName: null, guardianPhone: null,
};
const PEQUE = {
  id: "cc-10", name: "Dani Peque", phone: null, email: null, archivedAt: null, hasAccount: false, isMinor: true,
  isMember: false, birthDate: "2016-01-10", age: 10, guardianName: "Marta Tutora", guardianPhone: "600000001",
};
const ANA = { ...NURIA, id: "cc-m1", name: "Ana Prueba" };

const FEE = {
  id: "fee1", groupId: "g1", groupName: "Iniciación", clubCustomerId: "cc-9", customerName: "Nuria Nueva", month: "2026-11",
  amountCents: 8000, listCents: 8000, discountCents: null, prorationNote: null, paidCents: 0, pendingCents: 8000,
  status: "PENDING", dueDate: "2026-11-05", paymentMethod: null, paidAt: null, cancelledAt: null, cancelReason: null,
  note: null, createdAt: "2026-11-01T00:00:00.000Z", createdByName: null, payments: [],
};

function renderStudents(g: SchoolGroupDetail, canWrite = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={qc}>
      <div data-ui="a">
        <GroupStudents clubId="c1" group={g} timeZone={TZ} canWrite={canWrite} />
      </div>
    </QueryClientProvider>,
  );
  return { user };
}

/** Abre la hoja «Apuntar alumno» y elige a `name` (la lista del selector sale en un portal). */
async function openAndPick(user: ReturnType<typeof userEvent.setup>, typed: string, optionName: RegExp) {
  await user.click(screen.getAllByRole("button", { name: "Apuntar alumno" })[0]);
  const sheet = await screen.findByRole("dialog", { name: "Apuntar alumno" });
  await user.type(within(sheet).getByRole("combobox", { name: /Alumno/ }), typed);
  await user.click(await screen.findByRole("option", { name: optionName }, WAIT));
  return sheet;
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T10:00:00.000Z"));
});
afterAll(() => vi.useRealTimers());

beforeEach(() => {
  vi.clearAllMocks();
  customers.list.mockImplementation(async (_clubId: string, params: { q?: string }) => {
    const q = (params.q ?? "").toLowerCase();
    const items = [NURIA, PEQUE, ANA].filter((c) => c.name.toLowerCase().includes(q));
    return { items, total: items.length };
  });
  school.members.add.mockResolvedValue(member("m9", "Nuria Nueva"));
  school.members.leave.mockResolvedValue({ ...member("m1", "Ana Prueba"), warnings: [] });
  school.members.update.mockResolvedValue({ warnings: [] });
  billing.fees.generate.mockResolvedValue({ created: 1 });
  billing.fees.list.mockResolvedValue([FEE]);
});

describe("Escuela A: alumnos del grupo", () => {
  it("cada alumno sale con su «Sin app», «Menor» o «Socio» y, el menor, con quién avisar", () => {
    renderStudents(
      group([
        member("m1", "Ana Prueba", { hasApp: true, isMember: false, isMinor: false }),
        member("m2", "Beto Prueba", { hasApp: false, isMember: true, isMinor: true, age: 12, guardianName: "Marta Tutora", guardianPhone: "600 000 001" }),
        member("m4", "Dani Sin Tutor", { isMinor: true, guardianName: null, guardianPhone: null }),
      ]),
    );
    const rowOf = (name: string) => within(screen.getByText(name).closest("[role='row'], tr, li, article") as HTMLElement);

    expect(rowOf("Ana Prueba").queryByText("Sin app")).not.toBeInTheDocument();
    expect(rowOf("Ana Prueba").queryByText("Menor")).not.toBeInTheDocument();
    const beto = rowOf("Beto Prueba");
    expect(beto.getByText("Sin app")).toBeInTheDocument();
    expect(beto.getByText("Menor")).toBeInTheDocument();
    expect(beto.getByText("Socio")).toBeInTheDocument();
    expect(beto.getByText(/Tutor: Marta Tutora/)).toBeInTheDocument();
    expect(beto.getByRole("link", { name: "600 000 001" })).toHaveAttribute("href", "tel:600000001");
    expect(rowOf("Dani Sin Tutor").getByText(/Sin tutor apuntado/)).toBeInTheDocument();
  });

  it("quien se dio de baja y volvió tiene un periodo nuevo: sale una vez entre los activos y el anterior, con sus fechas, en las bajas", () => {
    renderStudents(
      group([member("m1", "Ana Prueba", { leftAt: "2026-10-01T08:00:00.000Z" }), member("m4", "Ana Prueba", { joinedAt: "2026-11-10T08:00:00.000Z" })], {
        maxStudents: 3,
      }),
    );
    const students = screen.getByRole("region", { name: "Alumnos" });
    expect(within(students).getByText("1 de 3 plazas")).toBeInTheDocument();
    expect(within(students).getByText("10 nov 2026")).toBeInTheDocument();
    expect(within(students).getByText("Bajas (1)")).toBeInTheDocument();
    expect(within(students).getByText(/desde 14 sept 2026 · baja el 1 oct 2026/)).toBeInTheDocument();
  });

  it("las etiquetas de pago: de baja hasta cuándo, con bono (y lo que le queda) y su descuento con motivo", () => {
    renderStudents(
      group([
        member("m1", "Ana", { pausedFrom: "2026-11-02", pausedUntil: "2026-12-15" }),
        member("m2", "Beto", { pausedFrom: "2026-11-02" }),
        member("m3", "Carla", { billing: "VOUCHER", voucherRemaining: 4 }),
        member("m4", "Dani", { discountCents: 1000, discountReason: "Hermanos" }),
        member("m5", "Eva"),
      ]),
    );
    expect(screen.getByText("De baja hasta el 15 dic")).toBeInTheDocument();
    expect(screen.getByText("De baja (sin fecha de vuelta)")).toBeInTheDocument();
    expect(screen.getByText("Paga con bono (quedan 4)")).toBeInTheDocument();
    expect(screen.getByText("− 10,00 € (Hermanos)")).toBeInTheDocument();
  });

  it("sin alumnos, lo dice y ofrece apuntar al primero", () => {
    renderStudents(group([]));
    expect(screen.getByText("Aún no hay alumnos en este grupo")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Apuntar alumno" }).length).toBeGreaterThan(0);
  });

  it("con el grupo completo no se ofrece apuntar a nadie más", () => {
    renderStudents(group([member("m1", "Ana Prueba"), member("m2", "Beto Prueba")], { maxStudents: 2 }));
    expect(screen.getByText(/El grupo está completo/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apuntar alumno" })).not.toBeInTheDocument();
  });

  it("quien solo lee (entrenador) o un grupo archivado no apuntan, no dan de baja ni cambian el pago de nadie", () => {
    const g = group([member("m1", "Ana Prueba")]);
    const { user } = renderStudents(g, false);
    expect(user).toBeDefined();
    expect(screen.queryByRole("button", { name: "Apuntar alumno" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pago y baja temporal/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Más acciones de/ })).not.toBeInTheDocument();
  });

  it("la baja pide confirmación con «Volver» y avisa de las cuotas con pagos que se quedan", async () => {
    school.members.leave.mockResolvedValue({
      ...member("m1", "Ana Prueba"),
      warnings: ["La cuota de 2026-12 ya tiene pagos: se queda como está"],
    });
    const { user } = renderStudents(group([member("m1", "Ana Prueba")]));
    await user.click(screen.getByRole("button", { name: "Más acciones de Ana Prueba" }));
    await user.click(await screen.findByRole("menuitem", { name: "Dar de baja" }));
    expect(school.members.leave).not.toHaveBeenCalled();
    const confirm = within(await screen.findByRole("alertdialog", { name: "Dar de baja a Ana Prueba" }));
    // Viene de «⋯»: el foco inicial (focusCancel) tiene que quedarse en «Volver», dentro de la ventana
    expect(confirm.getByRole("button", { name: "Volver" })).toHaveFocus();
    expect(confirm.getByRole("button", { name: "Dar de baja" })).not.toHaveFocus();
    fireEvent.click(confirm.getByRole("button", { name: "Dar de baja" }));
    await waitFor(() => expect(school.members.leave).toHaveBeenCalledWith("c1", "g1", "m1"), WAIT);
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith("La cuota de 2026-12 ya tiene pagos: se queda como está"), WAIT);
  });

  it("«Pago y baja»: pasar a bono manda solo la forma de pago y enseña los avisos de las cuotas con pagos", async () => {
    school.members.update.mockResolvedValue({ warnings: ["La cuota de 2026-12 ya tiene pagos: se queda como está"] });
    renderStudents(group([member("m1", "Ana")]));
    fireEvent.click(screen.getByRole("button", { name: "Pago y baja temporal de Ana" }));
    const dialog = await screen.findByRole("dialog", { name: "Ana: pago y baja" });
    fireEvent.change(within(dialog).getByLabelText("Forma de pago"), { target: { value: "VOUCHER" } });
    expect(within(dialog).getByText(/No se le genera cuota/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(school.members.update).toHaveBeenCalledWith("c1", "g1", "m1", { billing: "VOUCHER" }), WAIT);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Alumno guardado"), WAIT);
    expect(toast.warning).toHaveBeenCalledWith("La cuota de 2026-12 ya tiene pagos: se queda como está");
  });

  it("«Pago y baja»: un descuento en euros con su motivo; sin motivo no se manda", async () => {
    renderStudents(group([member("m1", "Ana")]));
    fireEvent.click(screen.getByRole("button", { name: "Pago y baja temporal de Ana" }));
    const dialog = await screen.findByRole("dialog", { name: "Ana: pago y baja" });
    fireEvent.change(within(dialog).getByLabelText(/Descuento en cada cuota/), { target: { value: "10" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El descuento necesita un motivo"), WAIT);
    expect(school.members.update).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText("Motivo del descuento"), { target: { value: "Hermanos" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(
      () => expect(school.members.update).toHaveBeenCalledWith("c1", "g1", "m1", { discountCents: 1000, discountReason: "Hermanos" }),
      WAIT,
    );
  });

  it("«Pago y baja»: una baja temporal con vuelta prevista y motivo; la vuelta no puede ser anterior al inicio", async () => {
    renderStudents(group([member("m1", "Ana")]));
    fireEvent.click(screen.getByRole("button", { name: "Pago y baja temporal de Ana" }));
    const dialog = await screen.findByRole("dialog", { name: "Ana: pago y baja" });
    fireEvent.click(within(dialog).getByLabelText("De baja temporalmente"));
    fireEvent.change(within(dialog).getByLabelText("Desde"), { target: { value: "2026-11-10" } });
    fireEvent.change(within(dialog).getByLabelText(/Vuelve el/), { target: { value: "2026-11-09" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La vuelta no puede ser anterior al inicio de la baja"), WAIT);
    fireEvent.change(within(dialog).getByLabelText(/Vuelve el/), { target: { value: "2026-12-01" } });
    fireEvent.change(within(dialog).getByLabelText("Motivo"), { target: { value: "Lesión" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(
      () =>
        expect(school.members.update).toHaveBeenCalledWith("c1", "g1", "m1", {
          pausedFrom: "2026-11-10", pausedUntil: "2026-12-01", pauseReason: "Lesión",
        }),
      WAIT,
    );
  });

  it("«Pago y baja»: «Vuelve el…» sobre una baja sin fecha de vuelta solo manda la vuelta, y «Reactivar hoy» pone la de hoy", async () => {
    renderStudents(group([member("m1", "Ana", { pausedFrom: "2026-11-02", pauseReason: "Lesión" })]));
    fireEvent.click(screen.getByRole("button", { name: "Pago y baja temporal de Ana" }));
    const dialog = await screen.findByRole("dialog", { name: "Ana: pago y baja" });
    fireEvent.change(within(dialog).getByLabelText(/Vuelve el/), { target: { value: "2026-12-01" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(
      () => expect(school.members.update).toHaveBeenCalledWith("c1", "g1", "m1", { pausedUntil: "2026-12-01" }),
      WAIT,
    );
    // Guardar cierra la ventana; al reabrirla, «Reactivar hoy» pone el día de hoy como vuelta
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ana: pago y baja" })).not.toBeInTheDocument(), WAIT);
    fireEvent.click(screen.getByRole("button", { name: "Pago y baja temporal de Ana" }));
    const again = await screen.findByRole("dialog", { name: "Ana: pago y baja" });
    fireEvent.click(within(again).getByRole("button", { name: "Reactivar hoy" }));
    expect(within(again).getByLabelText(/Vuelve el/)).toHaveValue("2026-11-18");
    fireEvent.click(within(again).getByRole("button", { name: "Guardar" }));
    await waitFor(
      () => expect(school.members.update).toHaveBeenLastCalledWith("c1", "g1", "m1", { pausedUntil: "2026-11-18" }),
      WAIT,
    );
  });

  it("«Pago y baja»: un grupo sin cuota no admite descuento y, sin cambios, no se llama al back", async () => {
    renderStudents(group([member("m1", "Ana")], { monthlyFeeCents: null }));
    fireEvent.click(screen.getByRole("button", { name: "Pago y baja temporal de Ana" }));
    const dialog = await screen.findByRole("dialog", { name: "Ana: pago y baja" });
    expect(within(dialog).queryByLabelText(/Descuento en cada cuota/)).not.toBeInTheDocument();
    expect(within(dialog).getByText(/no hay descuento que poner/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("No había cambios"), WAIT);
    expect(school.members.update).not.toHaveBeenCalled();
  });
});

describe("Escuela A: alta de alumno", () => {
  it("apunta a un cliente del club: el botón espera a que haya elegido a alguien y manda su ficha", async () => {
    const { user } = renderStudents(group([member("m1", "Ana Prueba")]));
    await user.click(screen.getAllByRole("button", { name: "Apuntar alumno" })[0]);
    const sheet = await screen.findByRole("dialog", { name: "Apuntar alumno" });
    const submit = within(sheet).getByRole("button", { name: "Apuntar alumno" });
    expect(submit).toBeDisabled();
    await user.type(within(sheet).getByRole("combobox", { name: /Alumno/ }), "Nuria");
    await user.click(await screen.findByRole("option", { name: /Nuria Nueva/ }, WAIT));
    expect(submit).toBeEnabled();
    await user.click(submit);
    await waitFor(() => expect(school.members.add).toHaveBeenCalledWith("c1", "g1", "cc-9"), WAIT);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Nuria Nueva se ha apuntado al grupo"), WAIT);
    // Sin pedir cobrar la primera cuota, no se toca la facturación
    expect(billing.fees.generate).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Apuntar alumno" })).not.toBeInTheDocument(), WAIT);
  });

  it("quien ya está en el grupo no se puede elegir, y lo dice", async () => {
    const { user } = renderStudents(group([member("m-ana", "Ana Prueba", { clubCustomerId: "cc-m1" })]));
    await user.click(screen.getAllByRole("button", { name: "Apuntar alumno" })[0]);
    const sheet = await screen.findByRole("dialog", { name: "Apuntar alumno" });
    await user.type(within(sheet).getByRole("combobox", { name: /Alumno/ }), "Ana");
    const option = await screen.findByRole("option", { name: /Ana Prueba/ }, WAIT);
    expect(option).toHaveAttribute("aria-disabled", "true");
    expect(option).toHaveTextContent("Ya está en el grupo");
  });

  it("si el alumno es menor, lo dice y enseña a quién avisar", async () => {
    const { user } = renderStudents(group([]));
    const sheet = await openAndPick(user, "Dani", /Dani Peque/);
    expect(within(sheet).getByText(/Es menor de edad. Avisa a su tutor/)).toBeInTheDocument();
    expect(within(sheet).getByText(/Tutor: Marta Tutora/)).toBeInTheDocument();
    expect(within(sheet).getByRole("link", { name: "600000001" })).toHaveAttribute("href", "tel:600000001");
  });

  it("un menor sin tutor apuntado lo dice, para que se rellene en su ficha", async () => {
    customers.list.mockResolvedValue({ items: [{ ...PEQUE, guardianName: null, guardianPhone: null }], total: 1 });
    const { user } = renderStudents(group([]));
    const sheet = await openAndPick(user, "Dani", /Dani Peque/);
    expect(within(sheet).getByText(/Sin tutor apuntado/)).toBeInTheDocument();
  });

  it("un adulto no lleva aviso de menor", async () => {
    const { user } = renderStudents(group([]));
    const sheet = await openAndPick(user, "Nuria", /Nuria Nueva/);
    expect(within(sheet).queryByText(/Es menor de edad/)).not.toBeInTheDocument();
  });

  it("quien no es cliente aún se da de alta ahí mismo con su teléfono y su fecha de nacimiento, y queda elegido", async () => {
    customers.create.mockResolvedValue({
      id: "cc-new", name: "Zoe Nueva", phone: "699111222", email: null, archivedAt: null, hasAccount: false,
      isMinor: true, isMember: false, birthDate: "2015-03-04", age: 11, guardianName: null, guardianPhone: null,
    });
    const { user } = renderStudents(group([]));
    await user.click(screen.getAllByRole("button", { name: "Apuntar alumno" })[0]);
    const sheet = await screen.findByRole("dialog", { name: "Apuntar alumno" });
    await user.type(within(sheet).getByRole("combobox", { name: /Alumno/ }), "Zoe Nueva");
    await user.click(await screen.findByRole("option", { name: 'Dar de alta a "Zoe Nueva"' }, WAIT));
    const panel = await screen.findByRole("group", { name: /Dar de alta/ });
    await user.type(within(panel).getByLabelText(/Teléfono/), "699111222");
    fireEvent.change(within(panel).getByLabelText(/Fecha de nacimiento/), { target: { value: "2015-03-04" } });
    await user.click(within(panel).getByRole("button", { name: "Dar de alta" }));
    await waitFor(
      () => expect(customers.create).toHaveBeenCalledWith("c1", { name: "Zoe Nueva", phone: "699111222", birthDate: "2015-03-04" }),
      WAIT,
    );
    // Queda elegida: menor sin tutor, y ya se puede apuntar
    expect(await within(sheet).findByText(/Es menor de edad/, {}, WAIT)).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: "Apuntar alumno" }));
    await waitFor(() => expect(school.members.add).toHaveBeenCalledWith("c1", "g1", "cc-new"), WAIT);
  });

  it("si el back no deja apuntarlo (grupo lleno), enseña su motivo y la hoja sigue abierta", async () => {
    school.members.add.mockRejectedValue({ response: { data: { message: "El grupo está completo (6 plazas)" } } });
    const { user } = renderStudents(group([]));
    const sheet = await openAndPick(user, "Nuria", /Nuria Nueva/);
    await user.click(within(sheet).getByRole("button", { name: "Apuntar alumno" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("El grupo está completo (6 plazas)"), WAIT);
    expect(screen.getByRole("dialog", { name: "Apuntar alumno" })).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("Escuela A: «Cobrar primera cuota»", () => {
  it("solo se ofrece si el grupo tiene cuota mensual", async () => {
    const { user } = renderStudents(group([], { monthlyFeeCents: null }));
    await user.click(screen.getAllByRole("button", { name: "Apuntar alumno" })[0]);
    const sheet = await screen.findByRole("dialog", { name: "Apuntar alumno" });
    expect(within(sheet).queryByRole("checkbox", { name: "Cobrar primera cuota" })).not.toBeInTheDocument();
  });

  it("con la casilla, apunta al alumno, prepara la cuota de este mes de su grupo y abre su cobro", async () => {
    const { user } = renderStudents(group([]));
    const sheet = await openAndPick(user, "Nuria", /Nuria Nueva/);
    expect(within(sheet).getByText(/La cuota de este mes \(80,00 € al mes/)).toBeInTheDocument();
    await user.click(within(sheet).getByRole("checkbox", { name: "Cobrar primera cuota" }));
    await user.click(within(sheet).getByRole("button", { name: "Apuntar alumno" }));

    await waitFor(() => expect(school.members.add).toHaveBeenCalledWith("c1", "g1", "cc-9"), WAIT);
    // La generación es del mes en curso (noviembre de 2026), de este grupo y solo de este alumno, no de todo el grupo; la búsqueda, también de este alumno
    await waitFor(() => expect(billing.fees.generate).toHaveBeenCalledWith("c1", "2026-11", "g1", "cc-9"), WAIT);
    expect(billing.fees.list).toHaveBeenCalledWith("c1", { month: "2026-11", groupId: "g1", clubCustomerId: "cc-9" });
    const pay = await screen.findByRole("dialog", { name: "Cobrar cuota" }, WAIT);
    expect(pay).toHaveTextContent("cuota fee1 · Nuria Nueva · 8000 · 2026-11");
    expect(toast.success).toHaveBeenCalledWith("Nuria Nueva se ha apuntado al grupo");
    // Al cerrar el cobro, la hoja ya no está
    fireEvent.click(within(pay).getByRole("button", { name: "Cerrar el cobro" }));
    expect(screen.queryByRole("dialog", { name: "Apuntar alumno" })).not.toBeInTheDocument();
  });

  it("si a ese alumno no le toca cuota este mes (paga con bono), lo dice y queda apuntado sin cobro", async () => {
    billing.fees.list.mockResolvedValue([]);
    const { user } = renderStudents(group([]));
    const sheet = await openAndPick(user, "Nuria", /Nuria Nueva/);
    await user.click(within(sheet).getByRole("checkbox", { name: "Cobrar primera cuota" }));
    await user.click(within(sheet).getByRole("button", { name: "Apuntar alumno" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("No hay primera cuota que cobrar: este mes no le toca cuota."), WAIT);
    expect(screen.queryByRole("dialog", { name: "Cobrar cuota" })).not.toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("Nuria Nueva se ha apuntado al grupo");
  });

  it("una cuota ya cobrada o anulada no se vuelve a cobrar", async () => {
    billing.fees.list.mockResolvedValue([
      { ...FEE, id: "f-old", status: "CANCELLED", pendingCents: 8000 },
      { ...FEE, id: "f-paid", status: "PAID", pendingCents: 0, paidCents: 8000 },
    ]);
    const { user } = renderStudents(group([]));
    const sheet = await openAndPick(user, "Nuria", /Nuria Nueva/);
    await user.click(within(sheet).getByRole("checkbox", { name: "Cobrar primera cuota" }));
    await user.click(within(sheet).getByRole("button", { name: "Apuntar alumno" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalled(), WAIT);
    expect(screen.queryByRole("dialog", { name: "Cobrar cuota" })).not.toBeInTheDocument();
  });

  it("si falla preparar la cuota, el alumno ya está apuntado: lo dice con el motivo del back y no abre el cobro", async () => {
    billing.fees.generate.mockRejectedValue({ response: { data: { message: "El mes ya está cerrado" } } });
    const { user } = renderStudents(group([]));
    const sheet = await openAndPick(user, "Nuria", /Nuria Nueva/);
    await user.click(within(sheet).getByRole("checkbox", { name: "Cobrar primera cuota" }));
    await user.click(within(sheet).getByRole("button", { name: "Apuntar alumno" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("No se ha podido preparar su primera cuota: El mes ya está cerrado"), WAIT);
    expect(toast.success).toHaveBeenCalledWith("Nuria Nueva se ha apuntado al grupo");
    expect(screen.queryByRole("dialog", { name: "Cobrar cuota" })).not.toBeInTheDocument();
    expect(billing.fees.list).not.toHaveBeenCalled();
  });
});
