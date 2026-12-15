/**
 * Dorados de los estados de una inscripción en las pantallas A (R3, E1): el chip
 * de su estado y el de cobro de cada jugador, con su texto y su tono. Lo de hoy
 * (`REGISTRATION_STATUS_CONFIG`) no se toca: es de las pantallas de siempre
 * hasta R5 y esto comprueba que sigue diciendo lo de siempre.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

import { REGISTRATION_STATUS_CONFIG } from "@/lib/constants";
import { playerPaymentChip, registrationPaymentChips, registrationStatusChip } from "@/lib/utils/registration-chips";
import { PLAYER_CHIP_ROWS, STATUS_CHIP_ROWS, registrationFor } from "./registration-money-rows";

describe("el chip del estado de la inscripción", () => {
  it.each(STATUS_CHIP_ROWS.map((row) => [`${row.status}${row.waitPosition ? ` (${row.waitPosition}.ª de la cola)` : ""}`, row] as const))("%s", (_name, row) => {
    expect(registrationStatusChip(row.status, row.waitPosition)).toEqual(row.chip);
  });

  it("los cuatro estados dicen cosas distintas", () => {
    const labels = STATUS_CHIP_ROWS.map((row) => registrationStatusChip(row.status, row.waitPosition).label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe("el chip de cobro de un jugador", () => {
  it.each(PLAYER_CHIP_ROWS.map((row) => [row.name, row] as const))("%s", (_name, row) => {
    expect(playerPaymentChip({ name: row.player.name, payment: row.player.payment }, row.shareCents)).toEqual(row.chip);
  });

  it("una inscripción da un chip por jugador, con su mitad del precio", () => {
    const reg = registrationFor({ status: "CONFIRMED", paid: "titular" });
    expect(registrationPaymentChips(reg)).toEqual([
      { tone: "success", label: "Ana López · Cobrado (Efectivo)" },
      { tone: "warning", label: "Bea Ruiz · Sin cobrar" },
    ]);
  });

  it("sin compañero, un solo chip", () => {
    const reg = registrationFor({ status: "CONFIRMED", paid: "none", solo: true });
    expect(registrationPaymentChips(reg)).toEqual([{ tone: "warning", label: "Ana López · Sin cobrar" }]);
  });

  it("una inscripción de 0 € no debe nada: «Gratis» en tono apagado", () => {
    const reg = registrationFor({ status: "CONFIRMED", paid: "none", price: 0 });
    expect(registrationPaymentChips(reg).map((c) => c.label)).toEqual(["Ana López · Gratis", "Bea Ruiz · Gratis"]);
  });
});

describe("lo que no cambia: las pantallas de hoy y el visor público", () => {
  it("REGISTRATION_STATUS_CONFIG sigue con sus textos de siempre", () => {
    expect(Object.fromEntries(Object.entries(REGISTRATION_STATUS_CONFIG).map(([status, cfg]) => [status, cfg.label]))).toEqual({
      CONFIRMED: "Confirmado",
      PENDING:   "Pendiente",
      WAITLIST:  "En espera",
      CANCELLED: "Cancelado",
    });
  });

  it("el visor público solo lee de `lib/constants` los textos del estado del torneo (M4): los chips nuevos no le llegan", () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : [],
    );
    const sources = files(join(process.cwd(), "app", "torneo")).map((file) => ({ file, source: readFileSync(file, "utf8") }));
    expect(sources.length).toBeGreaterThan(0);

    const fromConstants = sources.flatMap(({ source }) =>
      [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']@\/lib\/constants["']/g)]
        .flatMap((m) => m[1].split(",").map((name) => name.trim()).filter(Boolean)),
    );
    expect(fromConstants).toEqual(["TOURNAMENT_STATUS_LABEL"]);
    for (const { file, source } of sources) {
      expect(source, file).not.toMatch(/registration-chips|REGISTRATION_STATUS_CONFIG|registrationStatusLabel/);
    }
  });
});
