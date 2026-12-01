import { describe, it, expect } from "vitest";
import { navForRole } from "@/components/admin/sidebar";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

describe("navForRole", () => {
  it("el gestor del club: lo diario arriba, sin Inscripciones ni Resultados", () => {
    expect(navForRole("club").map((i) => i.label)).toEqual([
      "Hoy", "Calendario", "Reservas", "Reservas fijas", "Caja", "Clientes", "Mensajes", "Escuela", "Torneos", "Ligas", "Ruedas", "Mi club", "Equipo", "Historial", "Patrocinadores",
    ]);
    expect(navForRole("club").find((i) => i.label === "Escuela")?.href).toBe("/mi-club/escuela");
    expect(navForRole("club").find((i) => i.label === "Reservas fijas")?.href).toBe("/mi-club/reservas/fijas");
    const hrefs = navForRole("club").map((i) => i.href);
    expect(hrefs).toContain("/caja");
    expect(hrefs).not.toContain("/inscripciones");
    expect(hrefs).not.toContain("/resultados");
  });

  it("el equipo solo ve lo que su rol puede leer", () => {
    const can = (roles: ClubStaffRole[]) => ({ can: (a: ClubArea, l: "read" | "write" = "read") => canAccess(roles, a, l) });
    expect(navForRole("club", can(["COACH"])).map((i) => i.label)).toEqual(["Hoy", "Calendario", "Reservas", "Reservas fijas", "Escuela"]);
    // Las reservas fijas son del área «bookings»: las ven quienes leen reservas (Recepción, Torneos y el entrenador), no Resultados
    expect(navForRole("club", can(["RECEPTION"])).map((i) => i.label)).toContain("Reservas fijas");
    expect(navForRole("club", can(["RESULTS"])).map((i) => i.label)).not.toContain("Reservas fijas");
    // Patrocinadores sigue al área de torneos (la que pide el back), no a la de ajustes:
    // Resultados, que lee los torneos pero no los ajustes, los ve
    expect(navForRole("club", can(["RESULTS"])).map((i) => i.label)).toEqual(["Hoy", "Torneos", "Ligas", "Ruedas", "Patrocinadores"]);
    expect(navForRole("club", can(["TOURNAMENTS"])).map((i) => i.label)).toContain("Patrocinadores");
    // Ruedas, con el mismo permiso que Torneos y Ligas: el área «tournaments»
    expect(navForRole("club", can(["TOURNAMENTS"])).map((i) => i.label)).toContain("Ruedas");
    expect(navForRole("club", can(["COACH"])).map((i) => i.label)).not.toContain("Ruedas");
    expect(navForRole("club").find((i) => i.label === "Ruedas")?.href).toBe("/ruedas");
    expect(navForRole("club", can(["COACH"])).map((i) => i.label)).not.toContain("Patrocinadores");
    // La escuela la ven recepción y el entrenador; torneos no
    expect(navForRole("club", can(["RECEPTION"])).map((i) => i.label)).toContain("Escuela");
    expect(navForRole("club", can(["TOURNAMENTS"])).map((i) => i.label)).not.toContain("Escuela");
    expect(navForRole("club", can(["MANAGER"])).map((i) => i.label)).toContain("Equipo");
    // El historial del club lo lee quien lee el equipo: propietario y gestor
    expect(navForRole("club", can(["OWNER"])).map((i) => i.label)).toContain("Historial");
    expect(navForRole("club", can(["MANAGER"])).map((i) => i.label)).toContain("Historial");
    for (const role of ["TOURNAMENTS", "RESULTS", "RECEPTION", "COACH"] as ClubStaffRole[]) {
      expect(navForRole("club", can([role])).map((i) => i.label)).not.toContain("Historial");
    }
    expect(navForRole("club", can(["OWNER"])).length).toBe(navForRole("club").length);
  });

  it("AMT conserva el menú completo", () => {
    const labels = navForRole("admin").map((i) => i.label);
    expect(labels[0]).toBe("Dashboard");
    expect(labels).toEqual(expect.arrayContaining(["Ligas", "Ruedas", "Inscripciones", "Resultados", "Clubes", "Finanzas"]));
  });
});
