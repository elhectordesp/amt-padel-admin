/**
 * El menú del panel en el diseño nuevo (tema A, spec R1 §3.1): grupos, entradas,
 * pestañas de sección y qué entrada se marca activa. Puro, sin dependencias de
 * navegador: lo usan el armazón (menú lateral, cajón, barra inferior y
 * `PageHeader`) y los tests.
 *
 * El menú del tema actual (`components/admin/sidebar.tsx`) no cambia y se borra
 * con él en R5.
 */
import {
  BarChart3, Building2, Calendar, CalendarDays, Contact, DollarSign, GraduationCap,
  History, Landmark, LayoutDashboard, LineChart, MessageSquare, Scale, Settings, Trophy, Users, Wallet,
  type LucideIcon,
} from "lucide-react";
import { areaForPath, type ClubArea } from "@/lib/club-permissions";
import type { ClubAccess } from "@/lib/use-club-access";
import type { Role } from "@/lib/use-role";

export interface NavLink {
  label: string;
  href:  string;
}

export interface NavEntry {
  href:  string;
  label: string;
  icon:  LucideIcon;
  /** El área que hay que poder leer para verla; sin ella, la ve todo el equipo (Hoy). */
  area?: ClubArea;
  /** Solo con el módulo «Cuentas» encendido en el club. */
  needsAccounts?: true;
  /** La marcan activa: la ruta o lo que cuelga de ella. Gana el prefijo más largo. */
  match: readonly string[];
  /** La marcan activa solo si coinciden exactamente (`/mi-club`, para no tapar a Clientes o Escuela). */
  matchExact?: readonly string[];
  /** Pestañas de sección: enlaces a rutas que ya existen (las pinta `PageHeader`). */
  sections?: readonly NavLink[];
  /** Navegación de sección a la izquierda (plantilla T4, Mi club): no lleva pestañas. */
  sideNav?: readonly NavLink[];
}

export interface NavGroup {
  label:   string;
  entries: readonly NavEntry[];
}

/** Propietario, gestor y el resto del equipo de un club: cada rol ve lo que puede leer. */
const CLUB_GROUPS: readonly NavGroup[] = [
  {
    label: "Día a día",
    entries: [
      { href: "/dashboard", label: "Hoy", icon: LayoutDashboard, match: ["/dashboard"] },
      // Reservas es un solo sitio (R2a, decisión del 11/12): abre el calendario,
      // con la lista y las fijas en pestañas. Las URLs no cambian.
      {
        href: "/mi-club/reservas/calendario", label: "Reservas", icon: CalendarDays, area: "bookings",
        match: ["/mi-club/reservas/calendario", "/mi-club/reservas/bookings", "/mi-club/reservas/fijas"],
        sections: [
          { label: "Calendario", href: "/mi-club/reservas/calendario" },
          { label: "Lista", href: "/mi-club/reservas/bookings" },
          { label: "Fijas", href: "/mi-club/reservas/fijas" },
        ],
      },
      { href: "/caja", label: "Caja", icon: Wallet, area: "cash", match: ["/caja"] },
      {
        href: "/mi-club/clientes", label: "Clientes", icon: Contact, area: "customers",
        match: ["/mi-club/clientes", "/mi-club/mensajes"],
        sections: [
          { label: "Clientes", href: "/mi-club/clientes" },
          { label: "Mensajes", href: "/mi-club/mensajes" },
        ],
      },
    ],
  },
  {
    label: "Actividades",
    entries: [
      { href: "/mi-club/escuela", label: "Escuela", icon: GraduationCap, area: "school", match: ["/mi-club/escuela"] },
      {
        // Patrocinadores y las opciones de torneo van aquí: su área es la de torneos
        // (club-permissions.ts), y el rol Torneos no tiene la de ajustes
        href: "/torneos", label: "Torneos", icon: Trophy, area: "tournaments",
        match: ["/torneos", "/ligas", "/ruedas", "/patrocinadores", "/mi-club/torneos", "/inscripciones", "/resultados"],
        sections: [
          { label: "Torneos", href: "/torneos" },
          { label: "Ligas", href: "/ligas" },
          { label: "Ruedas", href: "/ruedas" },
          { label: "Patrocinadores", href: "/patrocinadores" },
          { label: "Opciones", href: "/mi-club/torneos" },
        ],
      },
    ],
  },
  {
    label: "Gestión",
    entries: [
      {
        href: "/mi-club/cuentas", label: "Cuentas", icon: Scale, area: "accounts", needsAccounts: true,
        match: ["/mi-club/cuentas"],
      },
      {
        href: "/mi-club", label: "Mi club", icon: Landmark, area: "settings",
        matchExact: ["/mi-club"],
        match: ["/mi-club/reservas", "/mi-club/equipo", "/historial"],
        sideNav: [
          { label: "Datos", href: "/mi-club" },
          { label: "Pistas", href: "/mi-club/reservas/pistas" },
          { label: "Horarios", href: "/mi-club/reservas/horarios" },
          { label: "Precios", href: "/mi-club/reservas/precios" },
          { label: "Extras", href: "/mi-club/reservas/extras" },
          { label: "Reglas de reserva", href: "/mi-club/reservas/configuracion" },
          { label: "Normas", href: "/mi-club/reservas/normas" },
          { label: "Reservas en la app", href: "/mi-club/reservas/activacion" },
          { label: "Equipo", href: "/mi-club/equipo" },
          { label: "Historial", href: "/historial" },
        ],
      },
    ],
  },
];

/** AMT (SUPERADMIN y admins). Sus pantallas pasan a A en R5; en R1 solo se definen. */
const ADMIN_GROUPS: readonly NavGroup[] = [
  {
    label: "Operación",
    entries: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, match: ["/dashboard"] },
      {
        href: "/torneos", label: "Torneos", icon: Trophy,
        match: ["/torneos", "/ligas", "/ruedas", "/patrocinadores"],
        sections: [
          { label: "Torneos", href: "/torneos" },
          { label: "Ligas", href: "/ligas" },
          { label: "Ruedas", href: "/ruedas" },
          { label: "Patrocinadores", href: "/patrocinadores" },
        ],
      },
      { href: "/inscripciones", label: "Inscripciones", icon: Building2, match: ["/inscripciones"] },
      { href: "/resultados", label: "Resultados", icon: Calendar, match: ["/resultados"] },
    ],
  },
  {
    label: "Personas",
    entries: [
      { href: "/jugadores", label: "Jugadores", icon: Users, match: ["/jugadores"] },
      { href: "/rankings", label: "Rankings", icon: BarChart3, match: ["/rankings"] },
      { href: "/estadisticas", label: "Estadísticas", icon: LineChart, match: ["/estadisticas"] },
    ],
  },
  {
    label: "Plataforma",
    entries: [
      { href: "/clubes", label: "Clubes", icon: Landmark, match: ["/clubes"] },
      { href: "/finanzas", label: "Finanzas", icon: DollarSign, match: ["/finanzas"] },
      { href: "/soporte", label: "Soporte", icon: MessageSquare, match: ["/soporte"] },
      { href: "/historial", label: "Historial", icon: History, match: ["/historial"] },
      { href: "/configuracion", label: "Configuración", icon: Settings, match: ["/configuracion"] },
    ],
  },
];

type Access = Pick<ClubAccess, "can">;

/** Los enlaces cuya área (la de su página) puede leer el rol. */
function readableLinks(links: readonly NavLink[] | undefined, access: Access | undefined): NavLink[] | undefined {
  if (!links || !access) return links ? [...links] : undefined;
  return links.filter((link) => {
    const area = areaForPath(link.href);
    return !area || access.can(area, "read");
  });
}

/**
 * El menú que ve cada rol, por grupos. Al equipo de un club, solo lo que su rol
 * puede leer (como hoy, `sidebar.tsx`), y un grupo sin entradas no sale.
 * «Cuentas», solo con el módulo encendido. Mientras no se sabe el rol (primer
 * pintado), nada: así el servidor y el navegador pintan lo mismo.
 */
export function navForRole(role: Role, access?: Access, accountsEnabled = false): NavGroup[] {
  if (role === "admin") return ADMIN_GROUPS.map((group) => ({ ...group, entries: [...group.entries] }));
  if (role !== "club") return [];
  return CLUB_GROUPS.map((group) => ({
    label: group.label,
    entries: group.entries
      .filter((entry) => !entry.needsAccounts || accountsEnabled)
      .filter((entry) => !entry.area || !access || access.can(entry.area, "read"))
      .map((entry) => ({
        ...entry,
        sections: readableLinks(entry.sections, access),
        sideNav: readableLinks(entry.sideNav, access),
      })),
  })).filter((group) => group.entries.length > 0);
}

/** Si la ruta es `base` o cuelga de ella. */
export function isUnder(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/** Cuánto encaja la ruta en la entrada: la longitud de su regla más larga que la cubre (0 si ninguna). */
function matchLength(entry: NavEntry, pathname: string): number {
  let best = 0;
  for (const base of entry.match) if (isUnder(pathname, base)) best = Math.max(best, base.length);
  for (const exact of entry.matchExact ?? []) if (pathname === exact) best = Math.max(best, exact.length);
  return best;
}

/**
 * La entrada activa: la del prefijo más largo de su lista `match`, no la del
 * `href`. Así `/mi-club/torneos` marca Torneos y `/mi-club/reservas/pistas`,
 * Mi club. Null si la ruta no es de ninguna (Mi perfil).
 */
export function activeNavEntry(groups: readonly NavGroup[], pathname: string): NavEntry | null {
  let active: NavEntry | null = null;
  let bestLength = 0;
  for (const group of groups) {
    for (const entry of group.entries) {
      const length = matchLength(entry, pathname);
      if (length > bestLength) {
        active = entry;
        bestLength = length;
      }
    }
  }
  return active;
}

/** La pestaña activa de una lista de enlaces: la del `href` más largo que cubre la ruta. */
export function activeLink(links: readonly NavLink[], pathname: string): NavLink | null {
  return links.reduce<NavLink | null>(
    (best, link) => (isUnder(pathname, link.href) && (!best || link.href.length > best.href.length) ? link : best),
    null,
  );
}

/** Cuántas entradas lleva la barra inferior del móvil, además de «Menú». */
export const BOTTOM_NAV_SIZE = 4;

/** Las de la barra inferior del móvil: las primeras visibles del rol, en su orden (§3.2). */
export function bottomNavEntries(groups: readonly NavGroup[]): NavEntry[] {
  return groups.flatMap((group) => group.entries).slice(0, BOTTOM_NAV_SIZE);
}
