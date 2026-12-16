/**
 * El menú del diseño nuevo (spec R1 §3.1 y §7-9): lo que ve cada rol, qué
 * entrada se marca activa y que todo lo del menú de hoy siga a dos clics.
 */
import { describe, it, expect } from "vitest";
import {
  activeLink,
  activeNavEntry,
  bottomNavEntries,
  navForRole,
  type NavGroup,
} from "@/lib/nav-config";
import { navForRole as currentNavForRole } from "@/components/admin/sidebar";
import { canAccess, type ClubArea, type ClubStaffRole } from "@/lib/club-permissions";

const accessOf = (roles: ClubStaffRole[]) => ({
  can: (area: ClubArea, level: "read" | "write" = "read") => canAccess(roles, area, level),
});

/** «Grupo: entrada, entrada» de cada grupo, para comparar con la tabla de §3.1. */
const shape = (groups: NavGroup[]) =>
  groups.map((g) => `${g.label}: ${g.entries.map((e) => e.label).join(", ")}`);

describe("navForRole — resultado por rol (§3.1)", () => {
  it("propietario y gestor: Cuentas solo con el módulo encendido", () => {
    for (const role of ["OWNER", "MANAGER"] as ClubStaffRole[]) {
      expect(shape(navForRole("club", accessOf([role]), true))).toEqual([
        "Día a día: Hoy, Reservas, Caja, Clientes",
        "Actividades: Escuela, Torneos",
        "Gestión: Cuentas, Mi club",
      ]);
      expect(shape(navForRole("club", accessOf([role]), false))[2]).toBe("Gestión: Mi club");
    }
  });

  it("recepción: Mi club sin Equipo ni Historial, que piden «staff»", () => {
    const groups = navForRole("club", accessOf(["RECEPTION"]), true);
    expect(shape(groups)).toEqual([
      "Día a día: Hoy, Reservas, Caja, Clientes",
      "Actividades: Escuela, Torneos",
      "Gestión: Mi club",
    ]);
    const miClub = groups[2].entries[0];
    expect(miClub.sideNav?.map((l) => l.label)).not.toContain("Equipo");
    expect(miClub.sideNav?.map((l) => l.label)).not.toContain("Historial");
    expect(miClub.sideNav?.map((l) => l.label)).toContain("Pistas");
  });

  it("entrenador, torneos y resultados: un grupo sin entradas no sale", () => {
    expect(shape(navForRole("club", accessOf(["COACH"]), true))).toEqual([
      "Día a día: Hoy, Reservas",
      "Actividades: Escuela",
    ]);
    expect(shape(navForRole("club", accessOf(["TOURNAMENTS"]), true))).toEqual([
      "Día a día: Hoy, Reservas, Clientes",
      "Actividades: Torneos",
    ]);
    expect(shape(navForRole("club", accessOf(["RESULTS"]), true))).toEqual([
      "Día a día: Hoy",
      "Actividades: Torneos",
    ]);
  });

  it("Torneos para el equipo que solo lee (Recepción y Resultados): entrada y las cinco pestañas, que no dependen de escribir", () => {
    for (const role of ["RECEPTION", "RESULTS"] as ClubStaffRole[]) {
      const torneos = navForRole("club", accessOf([role]), true)
        .flatMap((g) => g.entries)
        .find((e) => e.label === "Torneos");
      expect(torneos?.sections?.map((s) => s.label)).toEqual(["Torneos", "Ligas", "Ruedas", "Patrocinadores", "Opciones"]);
    }
  });

  it("las pestañas se filtran con el área de su página: Resultados ve las de Torneos", () => {
    const torneos = navForRole("club", accessOf(["RESULTS"]))[1].entries[0];
    expect(torneos.sections?.map((s) => s.label)).toEqual(["Torneos", "Ligas", "Ruedas", "Patrocinadores", "Opciones"]);
    const reservas = navForRole("club", accessOf(["COACH"]))[0].entries[1];
    expect(reservas.label).toBe("Reservas");
    expect(reservas.sections?.map((s) => s.href)).toEqual([
      "/mi-club/reservas/calendario",
      "/mi-club/reservas/bookings",
      "/mi-club/reservas/fijas",
    ]);
  });

  it("SUPERADMIN: Operación, Personas y Plataforma", () => {
    expect(shape(navForRole("admin"))).toEqual([
      "Operación: Dashboard, Torneos, Inscripciones, Resultados",
      "Personas: Jugadores, Rankings, Estadísticas",
      "Plataforma: Clubes, Finanzas, Soporte, Historial, Configuración",
    ]);
  });

  it("sin rol todavía (primer pintado), o con el de un jugador, nada", () => {
    expect(navForRole(null)).toEqual([]);
    expect(navForRole("user")).toEqual([]);
  });
});

describe("todo el menú de hoy, a dos clics como mucho (§7-9)", () => {
  /** Lo que se alcanza con un clic (la entrada) o con dos (pestaña o navegación de sección). */
  const reachable = (groups: NavGroup[]) =>
    new Set(
      groups.flatMap((g) =>
        g.entries.flatMap((e) => [e.href, ...[...(e.sections ?? []), ...(e.sideNav ?? [])].map((link) => link.href)]),
      ),
    );

  it("para cada rol del club, cada ruta del menú antiguo que puede ver", () => {
    for (const role of ["OWNER", "MANAGER", "RECEPTION", "COACH", "TOURNAMENTS", "RESULTS"] as ClubStaffRole[]) {
      const access = accessOf([role]);
      const inA = reachable(navForRole("club", access, true));
      for (const old of currentNavForRole("club", access, true)) {
        expect(inA, `${role}: ${old.href}`).toContain(old.href);
      }
    }
  });

  it("para AMT, cada ruta de su menú de hoy", () => {
    const inA = reachable(navForRole("admin"));
    for (const old of currentNavForRole("admin")) expect(inA).toContain(old.href);
  });
});

describe("activeNavEntry — por el prefijo más largo (§3.1)", () => {
  const club = navForRole("club", accessOf(["OWNER"]), true);
  const active = (pathname: string) => activeNavEntry(club, pathname)?.label ?? null;

  it("/mi-club/torneos marca Torneos y /mi-club/reservas/pistas, Mi club", () => {
    expect(active("/mi-club/torneos")).toBe("Torneos");
    expect(active("/mi-club/reservas/pistas")).toBe("Mi club");
  });

  it("cada sección, en su entrada", () => {
    expect(active("/dashboard")).toBe("Hoy");
    expect(active("/mi-club/reservas/calendario")).toBe("Reservas");
    expect(active("/mi-club/reservas/bookings/b1")).toBe("Reservas");
    expect(active("/mi-club/reservas/fijas")).toBe("Reservas");
    expect(active("/mi-club/mensajes")).toBe("Clientes");
    expect(active("/mi-club/clientes/c1")).toBe("Clientes");
    expect(active("/mi-club/escuela")).toBe("Escuela");
    expect(active("/ligas/l1")).toBe("Torneos");
    expect(active("/inscripciones")).toBe("Torneos");
    expect(active("/mi-club/cuentas")).toBe("Cuentas");
    expect(active("/mi-club")).toBe("Mi club");
    expect(active("/mi-club/reservas")).toBe("Mi club");
    expect(active("/mi-club/equipo")).toBe("Mi club");
    expect(active("/historial")).toBe("Mi club");
  });

  it("crear, editar y duplicar (R3 E4) cuelgan de Torneos: nuevo, nueva, editar y patrocinadores", () => {
    for (const path of [
      "/torneos/nuevo",
      "/ligas/nuevo",
      "/ruedas/nueva",
      "/torneos/t1/editar",
      "/ligas/l1/editar",
      "/patrocinadores",
    ]) {
      expect(active(path)).toBe("Torneos");
    }
  });

  it("/mi-club solo marca Mi club exacta: no tapa lo que cuelga de ella", () => {
    expect(active("/mi-club/otra")).toBeNull();
  });

  it("una ruta fuera del menú no marca ninguna; un prefijo a medias, tampoco", () => {
    expect(active("/perfil")).toBeNull();
    expect(active("/cajas")).toBeNull();
  });

  it("para AMT, /historial es su entrada", () => {
    expect(activeNavEntry(navForRole("admin"), "/historial")?.label).toBe("Historial");
  });
});

describe("activeLink", () => {
  it("la pestaña del href más largo que cubre la ruta", () => {
    const tabs = [
      { label: "Torneos", href: "/torneos" },
      { label: "Opciones", href: "/mi-club/torneos" },
    ];
    expect(activeLink(tabs, "/torneos/t1")?.label).toBe("Torneos");
    expect(activeLink(tabs, "/mi-club/torneos")?.label).toBe("Opciones");
    expect(activeLink(tabs, "/ligas")).toBeNull();
  });

  it("las pestañas de Torneos (R3 E4): cada ruta de crear o editar marca la suya", () => {
    const tabs =
      navForRole("club", accessOf(["OWNER"]))
        .flatMap((g) => g.entries)
        .find((e) => e.label === "Torneos")?.sections ?? [];
    expect(tabs).toHaveLength(5);
    const tab = (pathname: string) => activeLink(tabs, pathname)?.label ?? null;
    expect(tab("/torneos/nuevo")).toBe("Torneos");
    expect(tab("/torneos/t1/editar")).toBe("Torneos");
    expect(tab("/ligas/nuevo")).toBe("Ligas");
    expect(tab("/ligas/l1/editar")).toBe("Ligas");
    expect(tab("/ruedas/nueva")).toBe("Ruedas");
    expect(tab("/patrocinadores")).toBe("Patrocinadores");
    expect(tab("/mi-club/torneos")).toBe("Opciones");
  });
});

describe("bottomNavEntries — la barra inferior del móvil (§3.2)", () => {
  const labels = (roles: ClubStaffRole[]) => bottomNavEntries(navForRole("club", accessOf(roles), true)).map((e) => e.label);

  it("las cuatro primeras visibles del rol, en su orden", () => {
    for (const role of ["OWNER", "MANAGER", "RECEPTION"] as ClubStaffRole[]) {
      expect(labels([role])).toEqual(["Hoy", "Reservas", "Caja", "Clientes"]);
    }
    expect(labels(["COACH"])).toEqual(["Hoy", "Reservas", "Escuela"]);
    expect(labels(["RESULTS"])).toEqual(["Hoy", "Torneos"]);
  });
});
