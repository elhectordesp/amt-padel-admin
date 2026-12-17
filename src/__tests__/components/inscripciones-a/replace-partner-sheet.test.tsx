/**
 * «Cambiar pareja» / «Poner pareja» en A (R3 E2, contrato §E2): el selector de
 * persona con el mismo adaptador que «Inscribir» (así «Ya inscrito» sale antes de
 * elegir, cierra el heredado), la regla de género con el titular y «Traspasar el
 * cobro del que se va» como casilla explícita con lo que pagó.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";

const registrations = vi.hoisted(() => ({ list: vi.fn(), replacePartner: vi.fn() }));
const players = vi.hoisted(() => ({ setMissingGender: vi.fn() }));
vi.mock("@/lib/services/admin", async (orig) => ({
  ...(await orig<typeof import("@/lib/services/admin")>()),
  adminService: { registrations, players },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), undo: vi.fn() } }));
const search = vi.hoisted(() => vi.fn());
vi.mock("@/lib/person-search", async (orig) => ({ ...(await orig<typeof import("@/lib/person-search")>()), searchPeopleForEnrollment: search }));
vi.mock("@/lib/use-club-access", () => ({ useClubAccess: () => ({ roles: null, can: () => true, known: true }) }));

import { ReplacePartnerSheet } from "@/components/admin/inscripciones-a/replace-partner-sheet";
import { ApiError } from "@/lib/api";
import type { EnrollOption } from "@/lib/person-search";
import { toast } from "@/lib/toast";
import type { AdminRegistration, Player, Tournament } from "@/types";
import { PARTNER_ID, TOURNAMENT_ID, registrationFor, type PaidState } from "../../golden/registration-money-rows";
import { renderA } from "./render-a";

const TOURNAMENT = { id: TOURNAMENT_ID, kind: "TOURNAMENT", club: { id: "c1" }, timezone: "Europe/Madrid" } as unknown as Pick<Tournament, "id" | "kind" | "timezone" | "club">;

const carla = (over: Partial<EnrollOption> = {}): EnrollOption =>
  ({
    kind: "player", hasApp: true, id: "p-carla", name: "Carla Gil", phone: null, email: null,
    player: { id: "p-carla", name: "Carla Gil", gender: "F", hasGender: true } as Player, ...over,
  }) as EnrollOption;

function registration({ paid = "none", solo = false, titularGender = "F" as "F" | null }: { paid?: PaidState; solo?: boolean; titularGender?: "F" | null } = {}): AdminRegistration {
  const base = registrationFor({ status: "CONFIRMED", paid, solo });
  return { ...base, user: { ...base.user, gender: titularGender } };
}

function show(reg: AdminRegistration) {
  const onClose = vi.fn();
  return { ...renderA(<ReplacePartnerSheet registration={reg} tournament={TOURNAMENT} onClose={onClose} />), onClose };
}
const dialog = (name = "Cambiar pareja") => screen.findByRole("dialog", { name });

async function pickCarla(user: ReturnType<typeof renderA>["user"], d: HTMLElement) {
  await user.type(within(d).getByRole("combobox", { name: /Nueva pareja|Compañero/ }), "ca");
  await user.click(await screen.findByRole("option", { name: /Carla Gil/ }));
}

beforeEach(() => {
  vi.clearAllMocks();
  search.mockResolvedValue([carla()]);
  registrations.list.mockResolvedValue([{ ...registrationFor({ status: "CONFIRMED", paid: "none" }), id: "reg-ya", userId: "u-ya", partnerId: "u-ya2" }]);
  registrations.replacePartner.mockResolvedValue({});
});

describe("ReplacePartnerSheet", () => {
  it("«Cambiar pareja»: dice quién es la pareja de hoy y que su inscripción quedará cancelada", async () => {
    show(registration());
    const d = await dialog();
    expect(d).toHaveAccessibleDescription("Ana López · Pareja actual: Bea Ruiz");
    expect(within(d).getByText(/quedará cancelada/)).toHaveTextContent("La inscripción de Bea Ruiz quedará cancelada.");
  });

  it("busca con la regla de género de la categoría, sin el titular ni la pareja de hoy, y con quién ya está inscrito (para desactivarlo antes de elegir)", async () => {
    const { user } = show(registration());
    const d = await dialog();
    await waitFor(() => expect(registrations.list).toHaveBeenCalled());
    await user.type(within(d).getByRole("combobox", { name: /Nueva pareja/ }), "ca");
    await screen.findByRole("option", { name: /Carla Gil/ });

    const params = search.mock.calls[0][0];
    expect(params.genders).toEqual(["F"]);
    expect([...params.excludeIds]).toEqual(["u-ana", "u-bea"]);
    expect([...params.enrolled.ids].sort()).toEqual(["u-ya", "u-ya2"]);
    expect(params.enrolled.isRueda).toBe(false);
    expect(params.canCustomers).toBe(true);
    expect(params.clubId).toBe("c1");
  });

  it("cambia la pareja: manda la nueva y no traspasa nada si la que se va no había pagado", async () => {
    const { user, onClose, invalidate } = show(registration());
    const d = await dialog();
    await pickCarla(user, d);
    await user.click(within(d).getByRole("button", { name: "Confirmar cambio" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(registrations.replacePartner).toHaveBeenCalledWith("reg-1", "p-carla", undefined);
    expect(toast.success).toHaveBeenCalledWith("Pareja actualizada a Carla Gil");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations", TOURNAMENT_ID] });
  });

  it("sin elegir a nadie lo dice junto al campo y no llama al back", async () => {
    const { user, onClose } = show(registration());
    await user.click(within(await dialog()).getByRole("button", { name: "Confirmar cambio" }));
    expect(await screen.findByText("Elige a la nueva pareja")).toBeInTheDocument();
    expect(registrations.replacePartner).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("sin pareja se llama «Poner pareja» y el aviso lo dice así", async () => {
    const { user, onClose } = show(registration({ solo: true }));
    const d = await dialog("Poner pareja");
    expect(within(d).queryByText(/quedará cancelada/)).not.toBeInTheDocument();
    await pickCarla(user, d);
    await user.click(within(d).getByRole("button", { name: "Poner pareja" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Carla Gil es ahora la pareja de Ana López");
  });

  describe("el cobro del compañero que se va", () => {
    it("lo dice con lo que pagó y exige marcar «Traspasar» antes de cambiar: sin marcar no se llama al back", async () => {
      const { user, onClose } = show(registration({ paid: "partner" }));
      const d = await dialog();
      expect(d).toHaveTextContent("Bea Ruiz pagó 15,00 € (Bizum, 16/12/2026).");
      await pickCarla(user, d);
      await user.click(within(d).getByRole("button", { name: "Confirmar cambio" }));

      expect(await within(d).findByText(/Marca «Traspasar el cobro»/)).toBeInTheDocument();
      expect(registrations.replacePartner).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("marcado, traspasa el cobro de Bea a la nueva pareja (`transferPaymentFrom`)", async () => {
      const { user, onClose } = show(registration({ paid: "partner" }));
      const d = await dialog();
      await pickCarla(user, d);
      await user.click(within(d).getByRole("checkbox", { name: "Traspasar su cobro a Carla Gil (no se le devuelve)" }));
      await user.click(within(d).getByRole("button", { name: "Confirmar cambio" }));

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(registrations.replacePartner).toHaveBeenCalledWith("reg-1", "p-carla", PARTNER_ID);
    });

    it("si el titular sola había pagado y Bea no, no hay casilla de traspaso", async () => {
      show(registration({ paid: "titular" }));
      const d = await dialog();
      expect(within(d).queryByRole("checkbox")).not.toBeInTheDocument();
    });

    it("el 409 del cobro (otro aparato cobró o quitó el cobro de Bea entretanto) recarga la lista, lo dice con el texto del back y cierra: con la foto de antes cada reintento fallaría igual", async () => {
      registrations.replacePartner.mockRejectedValue(new ApiError("Bea Ruiz ya pagó: traspasa su cobro o quítalo antes", 409, "REGISTRATION_PAYMENT_CONFLICT"));
      // La hoja se abrió cuando Bea aún no había pagado: no ofrece la casilla de traspasar
      const { user, onClose, invalidate } = show(registration({ paid: "none" }));
      const d = await dialog();
      expect(within(d).queryByRole("checkbox")).not.toBeInTheDocument();
      await pickCarla(user, d);
      await user.click(within(d).getByRole("button", { name: "Confirmar cambio" }));

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(toast.error).toHaveBeenCalledWith("Bea Ruiz ya pagó: traspasa su cobro o quítalo antes");
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations", TOURNAMENT_ID] });
      expect(registrations.replacePartner).toHaveBeenCalledTimes(1);
    });

    it("otro error del back (sin ser que cambió lo que se veía) se queda en la hoja para reintentar", async () => {
      registrations.replacePartner.mockRejectedValue(new ApiError("Carla Gil ya está inscrita en esta categoría", 409, "ALREADY_REGISTERED"));
      const { user, onClose, invalidate } = show(registration({ paid: "none" }));
      const d = await dialog();
      await pickCarla(user, d);
      await user.click(within(d).getByRole("button", { name: "Confirmar cambio" }));

      expect(await screen.findByText("Carla Gil ya está inscrita en esta categoría")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
      expect(invalidate).not.toHaveBeenCalled();
    });
  });

  it("si la inscripción cambió entretanto, recarga la lista, lo dice y cierra", async () => {
    registrations.replacePartner.mockRejectedValue(new ApiError("Inscripción no encontrada", 404, "REGISTRATION_NOT_FOUND"));
    const { user, onClose, invalidate } = show(registration());
    const d = await dialog();
    await pickCarla(user, d);
    await user.click(within(d).getByRole("button", { name: "Confirmar cambio" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalledWith("Inscripción no encontrada");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["registrations", TOURNAMENT_ID] });
  });

  it("un cliente sin app elegido no se pone de pareja hasta darlo de alta como jugador", async () => {
    search.mockResolvedValue([
      { kind: "customer", hasApp: false, id: "cu1", name: "Marta Ruiz", phone: "600123456", email: null, minor: false, customer: { id: "cu1", name: "Marta Ruiz", phone: "600123456" } } as unknown as EnrollOption,
    ]);
    const { user } = show(registration());
    const d = await dialog();
    await user.type(within(d).getByRole("combobox", { name: /Nueva pareja/ }), "ma");
    await user.click(await screen.findByRole("option", { name: /Marta Ruiz/ }));
    await user.click(within(d).getByRole("button", { name: "Confirmar cambio" }));

    expect(await screen.findByText("Da de alta a Marta Ruiz como jugador para ponerlo de pareja")).toBeInTheDocument();
    expect(registrations.replacePartner).not.toHaveBeenCalled();
  });

  it("si el titular no tiene el género en su ficha, no se ofrece buscar: se lo pone allí mismo", async () => {
    players.setMissingGender.mockResolvedValue({ gender: "F" });
    const { user } = show(registration({ titularGender: null }));
    const d = await dialog();
    expect(within(d).queryByRole("combobox")).not.toBeInTheDocument();
    expect(d).toHaveTextContent("no tiene el género en su ficha");
    expect(within(d).getByRole("button", { name: "Confirmar cambio" })).toBeDisabled();

    await user.click(within(d).getByRole("button", { name: "Femenino" }));
    expect(await within(d).findByRole("combobox", { name: /Nueva pareja/ })).toBeInTheDocument();
    expect(players.setMissingGender).toHaveBeenCalledWith("u-ana", "F");
  });
});
