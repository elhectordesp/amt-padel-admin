/* eslint-disable @typescript-eslint/no-explicit-any */
import { api } from "@/lib/api";
import { DEFAULT_SCORING_FORMAT } from "@/lib/scoring-format";
import type {
  AdminStats, Tournament, AdminRegistration,
  Player, MatchResult, CreateTournamentPayload,
  FinanceStats, AdminAlert, CategoryChange, ActivityItem,
  SpaConfig, RankingType, RankingGender, GrowthStats, Sponsor, SponsorScope, Club,
  CreatePlayerPayload, UpdatePlayerPayload, GenderConflict, Gender, RegistrationStatus,
  AdminEnrollTeamPayload, AdminEnrollResult,
  AppConfigAll, AppConfigGeneral, AppConfigCircuit, AppConfigSeason,
  AppConfigEmail, AppConfigPush, AppConfigFaqs, AdminMember, ClubAdmins, ClubStaff,
  ClubTournamentConfig, UpdateClubTournamentConfigPayload, ClubFiscal, ClubAmtPlan,
  ClubAmtPlanInternal, UpdateClubAmtPlanPayload,
  SupportMessage, SupportStatus,
  Court, TournamentCourt, CourtBlock, CourtBlockKind,
  AuditLogEntry, PlayerRegistrationEntry, RegistrationAvailability,
  DeletedTournament, DeletedPlayer, CategoryGender, ScoringFormat, ScheduleDayPayload, RuedaView, RuedaRoundMatchInput,
} from "@/types";
import type {
  TournamentPreparation, PublishAndNotifyResult, AvailabilityHeatmap,
  CategoryLevelSummary, GroupsLockOptions,
} from "@/types/preparation";
import type { ClubMembership, ClubStaffRole } from "@/lib/club-permissions";
import type { AuditArea } from "@/lib/constants";
import type { QueryClient } from "@tanstack/react-query";
import type { PaymentPlayer } from "@/lib/utils/registration-pairs";
import type { AutomaticInvite } from "@/lib/player-invite";

/**
 * Claves de caché de las inscripciones de un torneo, en un solo sitio: tres
 * modales invalidaban claves que no usaba ninguna página y la lista no se
 * refrescaba (o tardaba hasta 30 s).
 */
export const registrationsQK = {
  all:  ["registrations"] as const,
  list: (tournamentId: string) => ["registrations", tournamentId] as const,
};

/**
 * La vista de una rueda (B2.1). Cuelga de la clave de las inscripciones a
 * propósito: al invalidar esas (un cobro, un alta, una pareja nueva), la vista
 * —que cuenta parejas, sueltos y lo que impide empezar— se vuelve a pedir
 * también, sin que cada modal de inscripciones tenga que saber de ruedas. Con
 * `exact` se invalida solo la lista.
 */
export const ruedaViewQK = (tournamentId: string) => [...registrationsQK.list(tournamentId), "rueda"] as const;

/** Las opciones de torneo de un club: las edita Opciones de torneo y las lee el asistente. */
export const clubTournamentConfigQK = (clubId: string) => ["club-tournament-config", clubId] as const;

/**
 * Tras dar de alta, cambiar de estado o mover inscripciones: la lista y las
 * plazas del torneo (ocupadas, confirmadas, en espera), que van en el torneo
 * y con las que se genera el cuadro.
 */
export function invalidateRegistrations(qc: QueryClient, tournamentId: string): void {
  qc.invalidateQueries({ queryKey: registrationsQK.list(tournamentId) });
  qc.invalidateQueries({ queryKey: ["tournament", tournamentId] });        // ficha del torneo
  qc.invalidateQueries({ queryKey: ["tournament-detail", tournamentId] }); // Inscripciones
  qc.invalidateQueries({ queryKey: ["admin-tournament", tournamentId] });  // Editar torneo
  qc.invalidateQueries({ queryKey: ["tournaments"] });                     // listados y alta manual
}

export type ConflictType =
  | 'MISSING_ASSIGNMENT'
  | 'COURT_OVERLAP'
  | 'PLAYER_DOUBLE_BOOKED'
  | 'AVAILABILITY_VIOLATION'
  /** No cabe en los tramos de su jornada (o ese día no hay jornada). */
  | 'OUTSIDE_SCHEDULE'
  /** Empieza antes de que acabe una ronda anterior de su categoría. */
  | 'PHASE_ORDER'
  /** Un bye (pase directo) con pista u hora: no se juega. */
  | 'BYE_SCHEDULED';
export interface ScheduleConflict {
  type:             ConflictType;
  matchId:          string;
  conflictMatchId?: string;
  description:      string;
}

/**
 * Rol de la cuenta tal como está en la BD. El del token (useRole) es 'admin'
 * tanto para ADMIN como para SUPERADMIN: para distinguirlos hay que leer este.
 */
export type AccountRole = "PLAYER" | "ADMIN" | "SUPERADMIN" | "CLUB";

/**
 * La prueba del diseño nuevo del panel (`User.panelDesign`): NEW, lo ve;
 * CURRENT, participa y lo ha apagado. null (o sin el campo, un back anterior):
 * la cuenta no participa.
 */
export type PanelDesign = "CURRENT" | "NEW";

/** La cuenta con la que se ha entrado (/auth/me). */
export interface AdminUser {
  id:     string;
  name:   string;
  // Opcionales: una versión anterior del back no los devuelve
  email?: string | null;
  role?:  AccountRole;
  // Los clubes en los que trabaja (equipo) y con cuál está trabajando ahora
  clubs?:        ClubMembership[];
  activeClubId?: string | null;
  // Club en el que AMT trabaja como soporte (null: no está en soporte)
  supportClubId?: string | null;
  // Prueba del diseño nuevo (null o sin el campo: no participa)
  panelDesign?: PanelDesign | null;
}

/**
 * Opciones avanzadas para generación/preview del cuadro (Bloque 1).
 *
 * Cuando se omiten, el backend usa el comportamiento histórico (auto-cálculo).
 * Cuando se pasan, el backend respeta los valores siempre que sean coherentes
 * entre sí (numGroups × topNPerGroup ≥ plazas de eliminationStartRound).
 */
export interface BracketGenerationOptions {
  numGroups?: number;
  /** Clasifican FIJO por grupo (base): 1-4. */
  topNPerGroup?: number;
  /** Comodines extra: nº de "mejores (base+1)os" que clasifican además de la base. */
  extraQualifiers?: number;
  eliminationStartRound?: 'R32' | 'R16' | 'QF' | 'SF' | 'F';
}

/** Tope de seguridad: 100 páginas × 200 = 20.000 filas. */
const MAX_PAGES = 100;

/**
 * Pide TODAS las páginas de un listado paginado del back ({ data, total }).
 * Pedir solo la primera dejaba los torneos grandes cortados sin avisar
 * (inscripciones a 50, partidos a 200): faltaban filas en la lista, la CSV,
 * la impresión y el editor de grupos. `pageSize` no debe pasar del máximo
 * del endpoint (el back lo recorta y las páginas se solaparían).
 */
export async function fetchAllPages<T>(
  url: string,
  params: Record<string, string | number | undefined> = {},
  pageSize = 200,
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data: body } = await api.get<any>(url, { params: { ...params, page, pageSize } });
    if (Array.isArray(body)) return body as T[]; // endpoint sin paginar
    const batch: T[] = body?.data ?? [];
    items.push(...batch);
    const total: number = body?.total ?? items.length;
    if (batch.length === 0 || items.length >= total) break;
  }
  return items;
}

/** Máximo por página de /ranking. */
const RANKING_PAGE_SIZE = 500;

/**
 * Todo el ranking: /ranking devuelve una página (una lista, sin total) de
 * hasta 500 jugadores, y con una sola petición el resto no salía. Se piden
 * páginas hasta que una viene incompleta.
 */
async function fetchAllRankingPages(params: Record<string, string | number>): Promise<any[]> {
  const rows: any[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data } = await api.get<any[]>("/ranking", {
      params: { ...params, page, limit: RANKING_PAGE_SIZE },
    });
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < RANKING_PAGE_SIZE) break;
  }
  return rows;
}

export const adminService = {
  me: () =>
    api.get<AdminUser>("/auth/me").then((r) => r.data),

  stats: () =>
    api.get<AdminStats>("/admin/stats").then((r) => r.data),

  growthStats: (season?: number) =>
    api.get<GrowthStats>("/admin/stats/growth", { params: season ? { season } : {} }).then((r) => r.data),

  alerts: () =>
    api.get<AdminAlert[]>("/admin/alerts").then((r) => r.data).catch((e) => { console.error("[admin] alerts:", e); return [] as AdminAlert[]; }),

  activity: () =>
    api.get<ActivityItem[]>("/admin/activity").then((r) => r.data).catch((e) => { console.error("[admin] activity:", e); return [] as ActivityItem[]; }),

  /** P3 — Historial de auditoría con filtros y paginación. */
  auditLogs: (filters: {
    area?: AuditArea;
    clubId?: string;  // solo AMT: un club siempre ve el suyo
    tournamentId?: string;
    action?: string;
    adminId?: string;
    from?: string;  // ISO date
    to?: string;
    search?: string;
    page?: number;
    pageSize?: number;
  } = {}) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) {
      if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    }
    const qs = params.toString();
    return api
      .get<{
        items: {
          id: string;
          adminId: string;
          adminName: string;
          action: string;
          actionLabel: string;
          resource: string;
          resourceId: string | null;
          entityName: string | null;
          href: string | null;
          details: unknown;
          createdAt: string;
        }[];
        total: number;
        page: number;
        pageSize: number;
        distinctActions: { value: string; label: string; count: number }[];
      }>(`/admin/audit-logs${qs ? `?${qs}` : ""}`)
      .then((r) => r.data);
  },

  tournaments: {
    list: () =>
      api.get<Tournament[]>("/admin/tournaments").then((r) =>
        (r.data ?? []).map((t) => ({ ...t, status: t.status?.toUpperCase() as Tournament["status"] }))
      ),
    /** Las ligas (el back, sin tipo, devuelve solo torneos: `list`). */
    listLeagues: () =>
      api.get<Tournament[]>("/admin/tournaments", { params: { kind: "LEAGUE" } }).then((r) =>
        (r.data ?? []).map((t) => ({ ...t, status: t.status?.toUpperCase() as Tournament["status"] }))
      ),
    /** Las ruedas (americana y pozo): sin `kind`, el back solo devuelve torneos. */
    listRuedas: () =>
      api.get<Tournament[]>("/admin/tournaments", { params: { kind: "RUEDA" } }).then((r) =>
        (r.data ?? []).map((t) => ({ ...t, status: t.status?.toUpperCase() as Tournament["status"] }))
      ),
    /**
     * Torneos y ligas juntos, con su `kind` (los torneos, aunque el back no lo
     * mande, `TOURNAMENT`): para los selectores de Inscripciones y Resultados,
     * que sirven para los dos tipos. Sin ruedas: sus inscripciones y sus
     * resultados se llevan en su ficha (el back rechaza los de torneo).
     */
    listAll: () =>
      Promise.all([adminService.tournaments.list(), adminService.tournaments.listLeagues()]).then(
        ([tournaments, leagues]) => [
          ...tournaments.map((t) => ({ ...t, kind: t.kind ?? ("TOURNAMENT" as const) })),
          ...leagues,
        ],
      ),
    /** Todo lo que se puede abrir: los de `listAll` y las ruedas. Para el buscador. */
    listEveryKind: () =>
      Promise.all([adminService.tournaments.listAll(), adminService.tournaments.listRuedas()]).then(
        ([tournaments, ruedas]) => [...tournaments, ...ruedas],
      ),
    detail: (id: string) =>
      api.get<Tournament>(`/tournaments/${id}`).then((r) =>
        r.data ? { ...r.data, status: r.data.status?.toUpperCase() as Tournament["status"] } : r.data
      ),
    adminDetail: (id: string) =>
      api.get<Tournament>(`/admin/tournaments/${id}`).then((r) =>
        r.data ? { ...r.data, status: r.data.status?.toUpperCase() as Tournament["status"] } : r.data
      ),
    // 30 s en vez de los 10 de siempre: con jornadas y pistas tarda más, y
    // si se corta antes el torneo se crea igual sin que el panel lo sepa
    create:          (data: CreateTournamentPayload) => api.post<Tournament>("/admin/tournaments", data, { timeout: 30_000 }).then((r) => r.data),
    update:          (id: string, data: Partial<Tournament> | Record<string, unknown>) => api.patch<Tournament>(`/admin/tournaments/${id}`, data).then((r) => r.data),
    /** Editar jornadas/tramos horarios (solo durante el montaje). Reemplaza todas las jornadas. */
    updateSchedule:  (id: string, schedule: ScheduleDayPayload[]) =>
      api.put(`/admin/tournaments/${id}/schedule`, { schedule }).then((r) => r.data),
    delete:          (id: string, force?: boolean)  => api.delete(`/admin/tournaments/${id}`, force ? { params: { force: true } } : undefined).then((r) => r.data),
    /** Los torneos borrados, los más recientes primero (solo AMT). */
    deleted:         () => api.get<DeletedTournament[]>("/admin/deleted-tournaments").then((r) => r.data ?? []),
    /** Deshace el borrado (solo AMT). genderConflicts: sus inscripciones que ya no encajan por género (vacío si todas). */
    restore:         (id: string) => api.post<{ success: true; genderConflicts: GenderConflict[] }>(`/admin/tournaments/${id}/restore`).then((r) => r.data),
    duplicate:       (id: string, body?: { name?: string; startDate?: string; endDate?: string }) => api.post<Tournament>(`/admin/tournaments/${id}/duplicate`, body ?? {}).then((r) => r.data),
    publish:         (id: string)                  => api.patch<Tournament>(`/admin/tournaments/${id}/publish`).then((r) => r.data),
    /** Pasos de la preparación del torneo, con su % y el detalle por categoría. */
    preparation:     (id: string) => api.get<TournamentPreparation>(`/admin/tournaments/${id}/preparation`).then((r) => r.data),
    /** «Publicar y avisar»: publica el cuadro y el horario de las categorías sorteadas y avisa a los inscritos. */
    publishAndNotify: (id: string, force?: boolean) =>
      api.post<PublishAndNotifyResult>(`/admin/tournaments/${id}/preparation/publish`, force ? { force: true } : {}).then((r) => r.data),
    /** Por jornada y franja, cuántas parejas no pueden jugar (del torneo o de una categoría). */
    availabilityHeatmap: (id: string, categoryId?: string) =>
      api.get<AvailabilityHeatmap>(`/admin/tournaments/${id}/availability-heatmap`, categoryId ? { params: { categoryId } } : undefined).then((r) => r.data),
    /** SPA mínimo, máximo y medio de los inscritos de cada categoría y su banda (solo informa). */
    levelBands:      (id: string) => api.get<CategoryLevelSummary[]>(`/admin/tournaments/${id}/level-bands`).then((r) => r.data ?? []),
    previewBracket: (
      id: string,
      categoryId: string,
      format?: string,
      options?: BracketGenerationOptions,
    ) =>
      api
        .get(`/admin/tournaments/${id}/bracket/preview`, {
          params: {
            categoryId,
            ...(format ? { format } : {}),
            ...(options?.numGroups !== undefined ? { numGroups: options.numGroups } : {}),
            ...(options?.topNPerGroup !== undefined ? { topNPerGroup: options.topNPerGroup } : {}),
            ...(options?.extraQualifiers !== undefined ? { extraQualifiers: options.extraQualifiers } : {}),
            ...(options?.eliminationStartRound
              ? { eliminationStartRound: options.eliminationStartRound }
              : {}),
          },
        })
        .then((r) => r.data),
    generateBracket: (
      id: string,
      categoryId: string,
      customGroups?: string[][],
      format?: string,
      options?: BracketGenerationOptions,
      lock?: GroupsLockOptions,
    ) =>
      api
        .post(`/admin/tournaments/${id}/bracket/generate`, {
          categoryId,
          customGroups,
          ...(lock?.forceLocked ? { forceLocked: true } : {}),
          ...(format !== undefined ? { format } : {}),
          ...(options?.numGroups !== undefined ? { numGroups: options.numGroups } : {}),
          ...(options?.topNPerGroup !== undefined ? { topNPerGroup: options.topNPerGroup } : {}),
          ...(options?.extraQualifiers !== undefined ? { extraQualifiers: options.extraQualifiers } : {}),
          ...(options?.eliminationStartRound
            ? { eliminationStartRound: options.eliminationStartRound }
            : {}),
        })
        .then((r) => r.data),
    registrationAvailability: (regId: string) => api.get<RegistrationAvailability>(`/admin/registrations/${regId}/availability`).then((r) => r.data),
    updateAvailability: (regId: string, availability: { dayId: string; fullAvailability: boolean; unavailableSlots?: string[] }[]) =>
      api.patch(`/admin/registrations/${regId}/availability`, { availability }).then((r) => r.data),
    /**
     * Estado del cuadro de una categoría (Bloque 2). Usado por el dialog
     * para decidir nivel de confirmación al regenerar.
     */
    getBracketStats: (
      id: string,
      categoryId: string,
    ): Promise<{
      exists: boolean;
      totalMatches: number;
      finishedMatches: number;
      hasGroupResults: boolean;
      hasElimResults: boolean;
    }> =>
      api
        .get(`/admin/tournaments/${id}/categories/${categoryId}/bracket/stats`)
        .then((r) => r.data),
    regenerateBracket: (
      id: string,
      categoryId: string,
      options?: BracketGenerationOptions,
      // El formato elegido en el diálogo: sin él, el back rehacía el cuadro
      // con el de antes
      format?: string,
      lock?: GroupsLockOptions,
    ) =>
      api
        .post(`/admin/tournaments/${id}/bracket/regenerate`, {
          categoryId,
          ...(format !== undefined ? { format } : {}),
          ...(lock?.forceLocked ? { forceLocked: true } : {}),
          ...(options?.numGroups !== undefined ? { numGroups: options.numGroups } : {}),
          ...(options?.topNPerGroup !== undefined ? { topNPerGroup: options.topNPerGroup } : {}),
          ...(options?.extraQualifiers !== undefined ? { extraQualifiers: options.extraQualifiers } : {}),
          ...(options?.eliminationStartRound
            ? { eliminationStartRound: options.eliminationStartRound }
            : {}),
        })
        .then((r) => r.data),
    regenerateElimination: (id: string, categoryId: string, opts?: { topNPerGroup?: number; extraQualifiers?: number; eliminationStartRound?: string; force?: boolean }) => api.post(`/admin/tournaments/${id}/bracket/regenerate-elimination`, { categoryId, ...(opts ?? {}) }).then((r) => r.data),
    /**
     * El cuadro final de una liga: la eliminatoria con los N primeros de cada
     * grupo de la categoría. El back da 409 mientras queden partidos de grupos
     * sin resultado.
     */
    generateLeagueFinal: (id: string, categoryId: string, topNPerGroup: number) =>
      api.post<{ generated: true; qualifiers: number }>(`/admin/tournaments/${id}/categories/${categoryId}/league-final`, { topNPerGroup }).then((r) => r.data),
    /** Cruce MANUAL de eliminatoria (Frente 3): cada cruce = un partido de 1ª ronda; lado = {groupIdx, pos} o null=bye. */
    generateEliminationManual: (id: string, catId: string, crosses: { a: { groupIdx: number; pos: number } | null; b: { groupIdx: number; pos: number } | null }[]) =>
      api.post(`/admin/tournaments/${id}/categories/${catId}/elimination/manual`, { crosses }).then((r) => r.data),
    groups:            (id: string, categoryId: string) => api.get(`/tournaments/${id}/categories/${categoryId}/groups`).then((r) => r.data ?? []),
    autoSchedule:    (id: string, force?: boolean)  => api.post<{ count: number; failures?: string[]; unscheduledPlayers?: { pair: string; phase: string; category: string }[] }>(`/admin/tournaments/${id}/auto-schedule`, { force }).then((r) => r.data),
    status:          (id: string)                   => api.get(`/admin/tournaments/${id}/status`).then((r) => r.data),
    auditLog:        (id: string, limit = 100)      => api.get<AuditLogEntry[]>(`/admin/tournaments/${id}/audit`, { params: { limit } }).then((r) => r.data),
    /**
     * Swap parejas entre 2 matches del bracket elim (Bloque 4).
     * Backend valida que sean misma cat + phase + ninguno FINISHED.
     */
    swapMatchPair: (matchAId: string, matchBId: string, force?: boolean) =>
      api
        .post(`/admin/matches/${matchAId}/swap-pair`, { withMatchId: matchBId, ...(force ? { force: true } : {}) })
        .then((r) => r.data),

    /** Añade un grupo vacío al cuadro existente (mini-Bloque 5). */
    addEmptyGroup: (id: string, catId: string, lock?: GroupsLockOptions) =>
      (lock?.forceLocked
        ? api.post<{ id: string; name: string; members: never[] }>(
            `/admin/tournaments/${id}/categories/${catId}/bracket/groups`,
            { forceLocked: true },
          )
        : api.post<{ id: string; name: string; members: never[] }>(
            `/admin/tournaments/${id}/categories/${catId}/bracket/groups`,
          )
      ).then((r) => r.data),

    /** Borra un grupo vacío (mini-Bloque 5). */
    deleteGroup: (id: string, catId: string, groupId: string, force?: boolean, lock?: GroupsLockOptions) => {
      const params = {
        ...(force ? { force: true } : {}),
        ...(lock?.forceLocked ? { forceLocked: true } : {}),
      };
      return api
        .delete(
          `/admin/tournaments/${id}/categories/${catId}/bracket/groups/${groupId}`,
          Object.keys(params).length ? { params } : undefined,
        )
        .then((r) => r.data);
    },

    /**
     * Reestructura grupos: cambia nº de grupos y redistribuye parejas (Bloque 5).
     * - assignments: opcional, mapeo "Grupo X" → registrationId[]. Si null,
     *   distribución automática (serpentine si useSeeding, random si no).
     * - force: requerido si hay partidos de grupos con resultado FINISHED.
     */
    restructureGroups: (
      id: string,
      catId: string,
      payload: {
        numGroups: number;
        assignments?: Record<string, string[]> | null;
        force?: boolean;
        /** Con el cuadro publicado (GroupsLockOptions). */
        forceLocked?: boolean;
      },
    ) =>
      api
        .post<{
          success: boolean;
          fromNumGroups: number;
          toNumGroups: number;
          matchesCreated: number;
          hadResults: boolean;
          force: boolean;
          // H3 — schedule preservation
          slotsAvailable?: number;
          slotsPreserved?: number;
          slotsNeeded?: number;
          autoScheduled?: boolean;
          scheduleWarning?: string;
        }>(
          `/admin/tournaments/${id}/categories/${catId}/bracket/restructure-groups`,
          payload,
        )
        .then((r) => r.data),

    initBracketManual: (id: string, catId: string, numGroups?: number) =>
      api.post(`/admin/tournaments/${id}/categories/${catId}/bracket/init-manual`, numGroups !== undefined ? { numGroups } : {}).then((r) => r.data),
    updateGroupMembers: (id: string, catId: string, groupId: string, members: { userId: string; partnerId?: string | null }[], force?: boolean, lock?: GroupsLockOptions) =>
      api.patch(`/admin/tournaments/${id}/categories/${catId}/groups/${groupId}/members`, {
        members,
        ...(force ? { force } : {}),
        ...(lock?.forceLocked ? { forceLocked: true } : {}),
      }).then((r) => r.data),
    /** Reparto global de grupos (modo edición, atómico): reemplaza todos los grupos de una vez. */
    updateAllGroupMembers: (id: string, catId: string, groups: { groupId: string; members: { userId: string; partnerId?: string | null }[] }[], force?: boolean, lock?: GroupsLockOptions) =>
      api.put(`/admin/tournaments/${id}/categories/${catId}/groups/members`, {
        groups,
        ...(force ? { force } : {}),
        ...(lock?.forceLocked ? { forceLocked: true } : {}),
      }).then((r) => r.data),
    renameGroup: (id: string, catId: string, groupId: string, name: string) =>
      api.patch(`/admin/tournaments/${id}/categories/${catId}/groups/${groupId}/name`, { name }).then((r) => r.data),
    /** Override manual de stats de una pareja en un grupo (sanciones/ajustes). */
    overrideGroupMemberStats: (id: string, catId: string, groupId: string, userId: string, stats: { played?: number; wins?: number; points?: number; setsWon?: number; setsLost?: number; gamesWon?: number; gamesLost?: number }) =>
      api.patch(`/admin/tournaments/${id}/categories/${catId}/groups/${groupId}/members/${userId}/stats`, stats).then((r) => r.data),
    /** Edición manual de partidos (Frente 2). */
    /** Un partido de grupos con el cuadro publicado solo con `lock.forceLocked` (GroupsLockOptions). */
    editMatchPlayers: (matchId: string, team1: { userId: string; partnerId?: string | null }, team2: { userId: string; partnerId?: string | null }, force?: boolean, lock?: GroupsLockOptions) =>
      api.patch(`/admin/matches/${matchId}/players`, {
        team1,
        team2,
        ...(force ? { force: true } : {}),
        ...(lock?.forceLocked ? { forceLocked: true } : {}),
      }).then((r) => r.data),
    createManualMatch: (
      tournamentId: string,
      payload: { categoryId: string; groupId?: string; phase?: string; team1?: { userId: string; partnerId?: string | null }; team2?: { userId: string; partnerId?: string | null }; date?: string; court?: string; /** Jornada, en un grupo de una liga */ round?: number },
      lock?: GroupsLockOptions,
    ) => api.post(`/admin/tournaments/${tournamentId}/matches`, lock?.forceLocked ? { ...payload, forceLocked: true } : payload).then((r) => r.data),
    deleteMatch: (matchId: string, force?: boolean, lock?: GroupsLockOptions) =>
      api.delete(`/admin/matches/${matchId}`, {
        params: {
          ...(force ? { force: true } : {}),
          ...(lock?.forceLocked ? { forceLocked: true } : {}),
        },
      }).then((r) => r.data),
    /**
     * Des-finalizar un partido: revierte su resultado y lo deja pendiente.
     * `spaRecalcScheduled`: el resultado ya contaba para el SPA, que se
     * recalcula esa noche.
     */
    unfinishMatch: (matchId: string, force?: boolean) =>
      api.post<{ success: boolean; spaRecalcScheduled?: boolean }>(`/admin/matches/${matchId}/unfinish`, force ? { force: true } : {}).then((r) => r.data),
  },

  registrations: {
    // Todas: el back pagina (máx. 200 por página).
    list:         (tournamentId: string)               => fetchAllPages<AdminRegistration>(`/admin/tournaments/${tournamentId}/registrations`, {}, 200),
    updateStatus: (registrationId: string, status: string) => api.patch(`/admin/registrations/${registrationId}/status`, { status }).then((r) => r.data),
    /**
     * `force`: pasar a pendiente o confirmada canceladas o en espera aunque la
     * categoría esté llena o haya cola (sin él, el back responde
     * CATEGORY_FULL o CATEGORY_WAITLIST_AHEAD; ver needsForce).
     */
    bulkStatus:   (ids: string[], status: string, force?: boolean, notify?: boolean) =>
      api.patch("/admin/registrations/bulk-status", {
        ids, status,
        ...(force ? { force: true } : {}),
        // Al cancelar, `false` no avisa a los jugadores; sin él (o con true), se avisa como siempre
        ...(notify === false ? { notify: false } : {}),
      }).then((r) => r.data),
    moveCategory: (registrationId: string, newCategoryId: string) => api.patch(`/admin/registrations/${registrationId}/category`, { newCategoryId }).then((r) => r.data),
    enroll:       (tournamentId: string, data: AdminEnrollTeamPayload) =>
      api.post<AdminEnrollResult>(`/admin/tournaments/${tournamentId}/enrollments`, data).then((r) => r.data),
    /**
     * `transferPaymentFrom`: el compañero que se va ya había pagado y su cobro
     * pasa al nuevo (sin él, el back rechaza el cambio con REGISTRATION_PAYMENT_CONFLICT).
     */
    replacePartner: (registrationId: string, newPartnerId: string, transferPaymentFrom?: string) =>
      api.patch(`/admin/registrations/${registrationId}/partner`, {
        newPartnerId,
        ...(transferPaymentFrom ? { transferPaymentFrom } : {}),
      }).then((r) => r.data),
    /**
     * El pago de un jugador: `player` dice de qué lado de la inscripción y
     * `playerId` quién cree el panel que está en él (si le cambiaron la
     * pareja entretanto, el back da 400 en vez de marcárselo a otro).
     */
    updatePayment: (
      registrationId: string,
      data: {
        paid: boolean; paymentMethod?: string; paidAmountCents?: number; paidAt?: string; paymentNote?: string;
        /** Solo con Bizum y el módulo Cuentas: el socio a cuyo móvil llegó (del jugador de `player`), o null para «Club». */
        bizumPartnerId?: string | null;
        player: PaymentPlayer; playerId: string;
        /** Cobrar aunque ese jugador ya tenga un cobro en una inscripción anulada del torneo (PAYMENT_IN_CANCELLED_REGISTRATION). */
        confirmNewPayment?: boolean;
      },
    ) =>
      api.patch(`/admin/registrations/${registrationId}/payment`, data).then((r) => r.data),
    /**
     * Pasa el cobro que un jugador tiene en una inscripción anulada del mismo
     * torneo (`fromRegistrationId`) al lado `player` de esta, sin tocar la
     * caja: lo que se cobró el día X sigue en el día X.
     */
    transferPayment: (
      registrationId: string,
      data: { fromRegistrationId: string; player: PaymentPlayer; playerId: string },
    ) =>
      api.post(`/admin/registrations/${registrationId}/payment/transfer`, data).then((r) => r.data),
    /**
     * «Cobrar pareja»: marca el pago de los jugadores indicados y, si la
     * inscripción está pendiente, la confirma, todo en una llamada.
     * `titularId`/`partnerId`: quiénes cree el panel que son (si cambió la
     * pareja entretanto, el back da 409).
     */
    payPair: (
      registrationId: string,
      data: {
        players: PaymentPlayer[]; paymentMethod: string; paidAmountCents?: number; titularId: string; partnerId?: string;
        /** El importe del compañero si es distinto del del titular (el de `paidAmountCents`); sin él, el mismo para todos los indicados. */
        partnerPaidAmountCents?: number;
        /** Solo con Bizum y el módulo Cuentas: el socio a cuyo móvil llegó el pago del titular y el del compañero (null, «Club»). */
        bizumPartnerId?: string | null;
        partnerBizumPartnerId?: string | null;
        /** Cobrar aunque algún jugador ya tenga un cobro en una inscripción anulada del torneo (PAYMENT_IN_CANCELLED_REGISTRATION). */
        confirmNewPayment?: boolean;
      },
    ) =>
      api.post<{ registrationId: string; confirmed: boolean; status: RegistrationStatus }>(
        `/admin/registrations/${registrationId}/pay-pair`, data,
      ).then((r) => r.data),
  },

  categories: {
    updateRoundFormats: (tournamentId: string, categoryId: string, roundFormats: Record<string, string> | null) =>
      api.patch<{ success: boolean }>(`/admin/tournaments/${tournamentId}/categories/${categoryId}/round-formats`, { roundFormats }).then(r => r.data),
    updatePrizes: (
      tournamentId: string,
      categoryId:   string,
      prizes: { prizeChampion?: string; prizeRunnerUp?: string; prizeConsolation?: string; hasConsolation?: boolean },
    ) =>
      api.patch(`/admin/tournaments/${tournamentId}/categories/${categoryId}/prizes`, prizes).then(r => r.data),
    add: (
      tournamentId: string,
      data: { gender: CategoryGender; level: string; totalSpots: number; price?: number; scoringFormat?: ScoringFormat },
    ) =>
      api.post(`/admin/tournaments/${tournamentId}/categories`, data).then(r => r.data),
    update: (
      tournamentId: string,
      categoryId:   string,
      data: { totalSpots?: number; price?: number; scoringFormat?: ScoringFormat; force?: boolean },
    ) =>
      api.patch(`/admin/tournaments/${tournamentId}/categories/${categoryId}`, data).then(r => r.data),
    remove: (tournamentId: string, categoryId: string, force?: boolean) =>
      api.delete(`/admin/tournaments/${tournamentId}/categories/${categoryId}`, force ? { params: { force: true } } : undefined).then(r => r.data),
  },

  /**
   * Una rueda (americana y pozo). Las rutas que escriben devuelven la vista
   * entera: con ella se repinta la ficha sin pedirla otra vez.
   */
  rueda: {
    view:      (tournamentId: string) =>
      api.get<RuedaView>(`/admin/tournaments/${tournamentId}/rueda`).then((r) => r.data),
    /** Ordena las pistas (la primera es la de arriba). Solo antes de empezar. */
    setCourts: (tournamentId: string, courtIds: string[]) =>
      api.put<RuedaView>(`/admin/tournaments/${tournamentId}/rueda/courts`, { courtIds }).then((r) => r.data),
    /** Junta parejas de sueltos, todas o ninguna (de 1 a 50). Solo antes de empezar. */
    joinPairs: (tournamentId: string, pairs: [string, string][]) =>
      api.post<RuedaView>(
        `/admin/tournaments/${tournamentId}/rueda/pairs/join`,
        { pairs: pairs.map((registrationIds) => ({ registrationIds })) },
      ).then((r) => r.data),
    /** Separa una pareja en dos sueltos. Solo antes de empezar. */
    splitPair: (registrationId: string) =>
      api.post<RuedaView>(`/admin/registrations/${registrationId}/rueda-split`).then((r) => r.data),
    /**
     * Empieza la rueda. `firstRound`: la ronda 1 puesta a mano (obligatoria con las
     * rondas a mano; opcional en el pozo automático, que si no la sortea; la
     * americana automática no la admite). Con algo que lo impide, 409 con el primer bloqueo.
     */
    start: (tournamentId: string, firstRound?: RuedaRoundMatchInput[]) =>
      api.post<RuedaView>(
        `/admin/tournaments/${tournamentId}/rueda/start`,
        firstRound ? { firstRound } : {},
      ).then((r) => r.data),
    /** Pone las parejas de cada pista en una ronda; las que no salen, descansan. */
    setRound: (tournamentId: string, round: number, matches: RuedaRoundMatchInput[]) =>
      api.put<RuedaView>(`/admin/tournaments/${tournamentId}/rueda/rounds/${round}`, { matches }).then((r) => r.data),
    /** Apunta (o corrige) el resultado de un partido. */
    setResult: (matchId: string, score1: number, score2: number) =>
      api.patch<RuedaView>(`/admin/matches/${matchId}/rueda-result`, { score1, score2 }).then((r) => r.data),
    /** Borra el resultado de un partido: vuelve a quedar por jugar. */
    clearResult: (matchId: string) =>
      api.delete<RuedaView>(`/admin/matches/${matchId}/rueda-result`).then((r) => r.data),
    /** Termina la rueda: los partidos sin resultado se cancelan. */
    finish: (tournamentId: string) =>
      api.post<RuedaView>(`/admin/tournaments/${tournamentId}/rueda/finish`).then((r) => r.data),
    /** Reabre una rueda terminada para corregirla. */
    reopen: (tournamentId: string) =>
      api.post<RuedaView>(`/admin/tournaments/${tournamentId}/rueda/reopen`).then((r) => r.data),
  },

  schedule: {
    validate:   (tournamentId: string, categoryId: string) =>
      api.get<ScheduleConflict[]>(`/admin/tournaments/${tournamentId}/categories/${categoryId}/schedule/validate`).then(r => r.data),
    publish:    (tournamentId: string, categoryId: string, force?: boolean) =>
      api.post<{ published: boolean; conflicts: ScheduleConflict[] }>(`/admin/tournaments/${tournamentId}/categories/${categoryId}/schedule/publish`, { force }).then(r => r.data),
    publishAll: (tournamentId: string, force?: boolean) =>
      api.post<{ results: { categoryId: string; gender: string; level: string; published: boolean; conflicts: ScheduleConflict[] }[]; publishedCount: number; total: number }>(`/admin/tournaments/${tournamentId}/schedule/publish-all`, { force }).then(r => r.data),
    unpublish:  (tournamentId: string, categoryId: string) =>
      api.delete<{ unpublished: boolean }>(`/admin/tournaments/${tournamentId}/categories/${categoryId}/schedule/publish`).then(r => r.data),
    patchMatch: (matchId: string, data: { date?: string; court?: string; referee?: string | null; force?: boolean }) =>
      api.patch<{ match: any; conflicts: ScheduleConflict[] }>(`/admin/matches/${matchId}/schedule`, data).then(r => r.data),
  },

  matches: {
    // Todos los partidos (el back pagina, máx. 500 por página).
    list: (tournamentId: string, params?: { categoryId?: string; phase?: string; status?: string }) => {
      return fetchAllPages<any>(
        `/admin/tournaments/${tournamentId}/matches`,
        { categoryId: params?.categoryId, phase: params?.phase, status: params?.status },
        500,
      ).then((items) => {
        return items.map((m: any): MatchResult => ({
          ...m,
          categoryId: m.categoryId ?? m.category?.id,
          group:    m.group?.name ?? m.groupName ?? null,
          team1:    m.team1  ?? m.players?.filter((p: any) => p.team === 1).map((p: any) => p.user?.name ?? p.userId) ?? [],
          team2:    m.team2  ?? m.players?.filter((p: any) => p.team === 2).map((p: any) => p.user?.name ?? p.userId) ?? [],
          sets1:    m.sets1  ?? m.sets?.map((s: any) => s.score1) ?? [],
          sets2:    m.sets2  ?? m.sets?.map((s: any) => s.score2) ?? [],
          isResult: m.isResult ?? m.status === "FINISHED",
          winner:   m.winner ?? (m.players?.find((p: any) => p.isWinner && p.team === 1) ? "team1" : m.players?.find((p: any) => p.isWinner && p.team === 2) ? "team2" : undefined),
          phase:    m.phase,
          status:   m.status,
          // Formato resuelto POR FASE por el backend (roundFormats override); cae al
          // formato base de la categoría si no viene. Así el hint de super-tiebreak
          // del modal respeta p.ej. "final a 3 sets" aunque la base sea super-tie.
          scoringFormat: m.effectiveScoringFormat ?? m.category?.scoringFormat ?? m.scoringFormat ?? DEFAULT_SCORING_FORMAT,
        }));
      });
    },
    /**
     * Fija, cambia o quita la fecha y la pista de un partido de LIGA. Lo que no
     * se manda no se toca; null lo quita (una pista necesita fecha). `date` sin
     * zona es hora de la liga. Si la pista está ocupada (bloqueo, reserva u otro
     * partido) o un jugador tiene otro partido a la vez, el back da 409 con lo
     * que lo impide: eso no se confirma. Si el día no es de juego de la liga,
     * avisa con «Confirma para…» y se repite con `force`.
     */
    scheduleLeagueMatch: (matchId: string, data: { date?: string | null; court?: string | null; force?: boolean }) =>
      api.patch<{ match: { id: string; date: string | null; court: string | null; courtId: string | null } }>(`/admin/matches/${matchId}/league-schedule`, data).then((r) => r.data),
    setResult: (matchId: string, sets1: number[], sets2: number[], walkover?: boolean, walkoverWinnerTeam?: 1 | 2, force?: boolean) =>
      // El back espera `winnerTeam`: con `walkoverWinnerTeam` lo descartaba
      // (whitelist) y todo walkover daba 400 «Debes indicar qué equipo gana»
      // `spaRecalcScheduled`: corregía un resultado ya contado para el SPA, que
      // se recalcula esa noche
      api.patch<{ success: boolean; spaRecalcScheduled?: boolean }>(`/admin/matches/${matchId}/result`, { sets1, sets2, ...(walkover ? { walkover, winnerTeam: walkoverWinnerTeam } : {}), ...(force ? { force: true } : {}) }).then((r) => r.data),
  },

  players: {
    /** Pone el género a un jugador al que le falta (el back da 409 si ya lo tiene). */
    setMissingGender: (playerId: string, gender: Gender) =>
      api.patch<{ id: string; gender: Gender }>(`/admin/players/${playerId}/gender`, { gender }).then((r) => r.data),
    list: (params?: { gender?: string; level?: string; page?: number; pageSize?: number; q?: string; sortBy?: string; sortDir?: string; activationStatus?: string }) =>
      api.get<{ data: any[]; total: number; page: number; pageSize: number }>(
        "/admin/players",
        { params: { pageSize: 50, ...params } },
      ).then((r) => {
        const raw = r.data ?? { data: [], total: 0, page: 1, pageSize: 50 };
        return {
          data: (raw.data ?? []).map((u: any): Player => ({
            ...u,
            // Sin categoría: null («Sin categoría»), nunca 4ª por defecto
            level: u.level ?? null,
            spa: u.spa ?? undefined,
          })),
          total:    raw.total,
          page:     raw.page,
          pageSize: raw.pageSize,
        };
      }),
    search:          (q: string)                   => api.get<Player[]>("/players/search", { params: { q } }).then((r) => r.data ?? []),
    detail: (id: string): Promise<Player> =>
      api.get<Player>(`/admin/players/${id}`).then((r) => {
        const d = r.data as any;
        if (!d) return d;
        return {
          ...d,
          name:  d.name ?? `${d.firstName ?? ""} ${d.lastName ?? ""}`.trim(),
          // Sin categoría: null. Ni 4ª ni el nivel SPA, que es otra cosa
          level: d.level ?? null,
          spa:   d.spa ?? (d.spaPoints != null ? {
            spaPoints:      Math.round(Number(d.spaPoints)),
            spaLevel:       d.spaLevel ?? "iniciacion",
            spaProgression: Number(d.spaProgression ?? 0),
            spaReliability: Number(d.spaReliability ?? 0),
            spaMatches:     d.spaMatches ?? 0,
            isCalibrating:  (d.spaMatches ?? 0) < 20,
          } : undefined),
        } as Player;
      }),
    changeLevel:     (id: string, level: string, reason: string) => api.patch(`/admin/players/${id}/category`, { level, reason }).then((r) => r.data),
    categoryHistory:   (id: string) => api.get<CategoryChange[]>(`/admin/players/${id}/category-history`).then((r) => r.data ?? []).catch((e) => { console.error("[admin] categoryHistory:", e); return [] as CategoryChange[]; }),
    registrations:     (id: string) => api.get<PlayerRegistrationEntry[]>(`/admin/players/${id}/registrations`).then((r) => r.data ?? []).catch(() => [] as PlayerRegistrationEntry[]),
    auditLog:          (id: string) => api.get<AuditLogEntry[]>(`/admin/players/${id}/audit`).then((r) => r.data ?? []).catch(() => [] as AuditLogEntry[]),
    // invitation: qué pasó con la invitación que sale sola (sin ella, no tocaba)
    create:       (data: CreatePlayerPayload)            => api.post<{ id: string; name: string; email: string | null; invitation?: AutomaticInvite }>("/admin/players", data).then((r) => r.data),
    // genderConflicts: dónde ya no encaja con el género nuevo (vacío si no se cambió o si encaja)
    update:       (id: string, data: UpdatePlayerPayload) => api.patch<{ invitation?: AutomaticInvite; genderConflicts: GenderConflict[] }>(`/admin/players/${id}/profile`, data).then((r) => r.data),
    // erasure: la baja la pide el propio jugador (supresión completa)
    delete:       (id: string, { erasure = false }: { erasure?: boolean } = {}) =>
      api.delete(`/admin/players/${id}`, { params: erasure ? { erasure: true } : undefined }).then((r) => r.data),
    resendInvite: (id: string)                            => api.post(`/admin/players/${id}/resend-invite`).then((r) => r.data),
    getInviteLink: (id: string)                           => api.post<{ url: string; name: string }>(`/admin/players/${id}/invite-link`).then((r) => r.data),
    bulkInvite:   ()                                       => api.post<{ sent: number; skipped: number; total: number }>("/admin/players/bulk-invite").then((r) => r.data),
    /** Las cuentas borradas que aún conservan el nombre, las últimas bajas primero (solo AMT). */
    deleted: (params: { page: number; pageSize: number; q?: string }) =>
      api.get<{ data: DeletedPlayer[]; total: number; page: number; pageSize: number }>("/admin/players/deleted", { params }).then((r) => r.data),
    /** Quita el nombre de una cuenta ya borrada, a petición de la persona (solo AMT). */
    anonymize:    (id: string)                            => api.post<{ message: string }>(`/admin/players/${id}/anonymize`).then((r) => r.data),
  },

  finance: {
    stats: (period: "month" | "year") => api.get<FinanceStats>("/admin/stats/finance", { params: { period } }).then((r) => r.data),
  },

  spa: {
    config:      ()                        => api.get<SpaConfig>("/admin/spa/config").then((r) => r.data),
    updateConfig:(data: Partial<SpaConfig>)=> api.put<SpaConfig>("/admin/spa/config", data).then((r) => r.data),
    recalculate: ()                        => api.post("/admin/spa/recalculate").then((r) => r.data),
  },

  upload: {
    tournamentImage: (file: File) => {
      const form = new FormData();
      form.append("image", file);
      return api.post<{ imageUrl: string }>("/admin/upload/tournament", form, {
        headers: { "Content-Type": "multipart/form-data" },
      }).then((r) => r.data);
    },
    sponsorImage: (file: File) => {
      const form = new FormData();
      form.append("image", file);
      return api.post<{ imageUrl: string }>("/admin/upload/sponsor-image", form, {
        headers: { "Content-Type": "multipart/form-data" },
      }).then((r) => r.data);
    },
  },

  clubs: {
    list:       (includeInactive?: boolean) =>
      api.get<Club[]>("/admin/clubs", { params: includeInactive ? { includeInactive: true } : {} }).then((r) => r.data ?? []),
    listPublic: () =>
      api.get<Club[]>("/clubs").then((r) => r.data ?? []),
    findOne:    (id: string) =>
      api.get<Club>(`/admin/clubs/${id}`).then((r) => r.data),
    create:     (data: Omit<Club, "id" | "active" | "tournamentCount"> & { active?: boolean }) =>
      api.post<Club>("/admin/clubs", data).then((r) => r.data),
    update:     (id: string, data: Partial<Omit<Club, "id" | "tournamentCount">>) =>
      api.patch<Club>(`/admin/clubs/${id}`, data).then((r) => r.data),
    deactivate:   (id: string) =>
      api.delete(`/admin/clubs/${id}`).then((r) => r.data),
    // Logo: imagen de hasta 2 MB; el back la guarda y devuelve su URL
    uploadLogo: (id: string, file: File) => {
      const form = new FormData();
      form.append("image", file);
      return api.post<{ logoUrl: string }>(`/admin/clubs/${id}/logo`, form, {
        headers: { "Content-Type": "multipart/form-data" },
      }).then((r) => r.data);
    },
    // Datos fiscales (solo propietario, gestor y AMT): no vienen en ningún otro GET del club
    fiscal: (id: string) =>
      api.get<ClubFiscal>(`/admin/clubs/${id}/fiscal`).then((r) => r.data),
    updateFiscal: (id: string, data: ClubFiscal) =>
      api.put<ClubFiscal>(`/admin/clubs/${id}/fiscal`, data).then((r) => r.data),
    // Plan con AMT (solo propietario, gestor y AMT); sin notas internas
    amtPlan: (id: string) =>
      api.get<ClubAmtPlan>(`/admin/clubs/${id}/amt-plan`).then((r) => r.data),
    // Solo AMT: el plan con las notas internas, para su formulario
    amtPlanInternal: (id: string) =>
      api.get<ClubAmtPlanInternal>(`/admin/clubs/${id}/amt-plan/internal`).then((r) => r.data),
    // Solo AMT: fija plan, cuota, comisión y notas (reemplaza los cuatro)
    updateAmtPlan: (id: string, data: UpdateClubAmtPlanPayload) =>
      api.put<UpdateClubAmtPlanPayload>(`/admin/clubs/${id}/amt-plan`, data).then((r) => r.data),
    // Solo AMT: último día con la cuota pagada (null la borra)
    setFeePaidUntil: (id: string, feePaidUntil: string | null) =>
      api.put<{ feePaidUntil: string | null }>(`/admin/clubs/${id}/amt-plan/paid-until`, { feePaidUntil }).then((r) => r.data),
    geocodeBatch: () =>
      api.post<{ updated: number; skipped: number; errors: string[] }>('/admin/clubs/geocode-batch').then((r) => r.data),
    // Crea un club stub + invita a su admin en un solo paso. El propio
    // admin del club completa los datos al entrar por primera vez.
    quickInvite: (email: string) =>
      api.post<{ clubId: string; invitationId: string; expiresAt: string }>(
        "/admin/clubs/quick-invite",
        { email },
      ).then((r) => r.data),
    // Sus admins y sus invitaciones sin aceptar (solo AMT). Invitar o
    // reenviar deja un solo enlace vivo por persona: el anterior deja de valer
    admins: (clubId: string) =>
      api.get<ClubAdmins>(`/admin/clubs/${clubId}/admins`).then((r) => r.data),
    inviteAdmin: (clubId: string, email: string) =>
      api.post<{ id: string; expiresAt: string }>(`/admin/clubs/${clubId}/admins/invite`, { email }).then((r) => r.data),
    resendInvitation: (clubId: string, invitationId: string) =>
      api.post<{ id: string; expiresAt: string }>(`/admin/clubs/${clubId}/invitations/${invitationId}/resend`).then((r) => r.data),
    revokeInvitation: (clubId: string, invitationId: string) =>
      api.delete(`/admin/clubs/${clubId}/invitations/${invitationId}`).then((r) => r.data),
    // Equipo del club: miembros con sus roles e invitaciones sin aceptar
    staff: (clubId: string) =>
      api.get<ClubStaff>(`/admin/clubs/${clubId}/staff`).then((r) => r.data),
    inviteStaff: (clubId: string, email: string, roles: ClubStaffRole[]) =>
      api.post<{ id: string; expiresAt: string }>(`/admin/clubs/${clubId}/staff/invitations`, { email, roles }).then((r) => r.data),
    resendStaffInvitation: (clubId: string, invitationId: string) =>
      api.post<{ id: string; expiresAt: string }>(`/admin/clubs/${clubId}/staff/invitations/${invitationId}/resend`).then((r) => r.data),
    revokeStaffInvitation: (clubId: string, invitationId: string) =>
      api.delete(`/admin/clubs/${clubId}/staff/invitations/${invitationId}`).then((r) => r.data),
    updateStaffRoles: (clubId: string, userId: string, roles: ClubStaffRole[]) =>
      api.patch(`/admin/clubs/${clubId}/staff/${userId}`, { roles }).then((r) => r.data),
    removeStaff: (clubId: string, userId: string) =>
      api.delete(`/admin/clubs/${clubId}/staff/${userId}`).then((r) => r.data),
  },

  courts: {
    // `range` (días AAAA-MM-DD, del club): solo los bloqueos que tocan esos días; sin él, los que acaban hoy o después
    list:   (clubId: string, range?: { from?: string; to?: string }) =>
      api.get<Court[]>(`/admin/clubs/${clubId}/courts`, range ? { params: range } : undefined).then((r) => r.data ?? []),
    create: (clubId: string, data: { name: string; isIndoor?: boolean; isCentral?: boolean }) =>
      api.post<Court>(`/admin/clubs/${clubId}/courts`, data).then((r) => r.data),
    update: (clubId: string, courtId: string, data: Partial<{
      name: string; isIndoor: boolean; isCentral: boolean; order: number;
      type: "SINGLES" | "DOUBLES"; wallType: "GLASS" | "WALL" | null;
      allowOpenMatches: boolean;
    }>) =>
      api.patch<Court>(`/admin/clubs/${clubId}/courts/${courtId}`, data).then((r) => r.data),
    remove: (clubId: string, courtId: string) =>
      api.delete(`/admin/clubs/${clubId}/courts/${courtId}`).then((r) => r.data),
    blocks: {
      // Sin `from`, solo los que acaban hoy o después; con él (YYYY-MM-DD), también los pasados desde ese día
      list:   (clubId: string, courtId: string, from?: string) =>
        api.get<CourtBlock[]>(`/admin/clubs/${clubId}/courts/${courtId}/blocks`, { params: from ? { from } : undefined })
          .then((r) => r.data ?? []),
      // `force`: bloquear aunque haya reservas o partidos en el tramo (el back, sin él, da 409 con la lista)
      create: (clubId: string, courtId: string, data: { startDate: string; endDate: string; startTime?: string; endTime?: string; reason?: string; kind?: CourtBlockKind; force?: boolean }) =>
        api.post<CourtBlock>(`/admin/clubs/${clubId}/courts/${courtId}/blocks`, data).then((r) => r.data),
      remove: (clubId: string, courtId: string, blockId: string) =>
        api.delete(`/admin/clubs/${clubId}/courts/${courtId}/blocks/${blockId}`).then((r) => r.data),
    },
  },

  // Opciones de torneo del club: los valores de partida del asistente. Sin
  // guardar, el GET da los de siempre; el PUT cambia solo lo que se manda
  clubTournamentConfig: {
    get:    (clubId: string) =>
      api.get<ClubTournamentConfig>(`/admin/clubs/${clubId}/tournament-config`).then((r) => r.data),
    update: (clubId: string, data: UpdateClubTournamentConfigPayload) =>
      api.put<ClubTournamentConfig>(`/admin/clubs/${clubId}/tournament-config`, data).then((r) => r.data),
  },

  tournamentCourts: {
    list: (tournamentId: string) =>
      api.get<TournamentCourt[]>(`/admin/tournaments/${tournamentId}/courts`).then((r) => r.data ?? []),
    sync: (tournamentId: string) =>
      api.post<TournamentCourt[]>(`/admin/tournaments/${tournamentId}/courts/sync`).then((r) => r.data ?? []),
  },

  sponsors: {
    list:    (scope?: SponsorScope, tournamentId?: string) =>
      api.get<Sponsor[]>("/admin/sponsors", { params: { ...(scope ? { scope } : {}), ...(tournamentId ? { tournamentId } : {}) } }).then((r) => r.data ?? []),
    create:  (data: Omit<Sponsor, "id" | "createdAt" | "tournament" | "clickCount">) =>
      api.post<Sponsor>("/admin/sponsors", data).then((r) => r.data),
    update:  (id: string, data: Partial<Omit<Sponsor, "id" | "createdAt" | "tournament" | "clickCount">>) =>
      api.patch<Sponsor>(`/admin/sponsors/${id}`, data).then((r) => r.data),
    delete:  (id: string) =>
      api.delete(`/admin/sponsors/${id}`).then((r) => r.data),
    reorder: (ids: string[]) =>
      api.post("/admin/sponsors/reorder", { ids }).then((r) => r.data),
  },

  rankings: {
    // gender MX: el ranking Mixto, solo con type circuit (lib/ranking-gender.ts)
    list: (gender: RankingGender, type: RankingType = "circuit", season?: number, level?: string) =>
      fetchAllRankingPages({
        gender, type,
        ...(season ? { season } : {}),
        ...(level  ? { level  } : {}),
      }).then((rows) =>
        rows.map((u: any): Player => ({
          ...u,
          level:        u.level ?? u.categoryLevel ?? null,
          points:       u.points ?? u.circuitPoints ?? u.spaPoints ?? 0,
          wins:         u.wins   ?? 0,
          played:       u.played ?? 0,
          trend:        u.trend  ?? "stable",
          globalRank:   u.globalRank,
          categoryRank: u.categoryRank,
          spa: u.spaPoints != null ? {
            spaPoints:      Math.round(Number(u.spaPoints)),
            spaLevel:       u.spa?.spaLevel ?? u.spaLevel ?? "iniciacion",
            spaProgression: Number(u.spaProgression ?? u.spa?.spaProgression ?? 0),
            spaReliability: Number(u.spaReliability ?? 0),
            spaMatches:     u.spaMatches ?? 0,
            isCalibrating:  (u.spaMatches ?? 0) < 20,
          } : undefined,
        }))
      ),
    recalculate: () => api.post("/admin/rankings/recalculate").then((r) => r.data),
  },

  config: {
    getAll:           ()                                                  => api.get<AppConfigAll>("/admin/config").then((r) => r.data),
    getSection:       (section: string)                                   => api.get(`/admin/config/${section}`).then((r) => r.data),
    updateGeneral:    (data: Partial<AppConfigGeneral>)                   => api.put("/admin/config/general", data).then((r) => r.data),
    updateCircuit:    (data: Partial<AppConfigCircuit>)                   => api.put("/admin/config/circuit", data).then((r) => r.data),
    updateSeason:     (data: Partial<AppConfigSeason>)                    => api.put("/admin/config/season", data).then((r) => r.data),
    updateEmail:      (data: Partial<AppConfigEmail>)                     => api.put("/admin/config/email", data).then((r) => r.data),
    updatePush:       (data: Partial<AppConfigPush>)                      => api.put("/admin/config/push", data).then((r) => r.data),
    updateFaqs:       (data: AppConfigFaqs)                               => api.put("/admin/config/faqs", data).then((r) => r.data),
    closeSeason:      ()                                                  => api.post<{ previousSeason: number; newSeason: number }>("/admin/config/season/close").then((r) => r.data),
    advanceSeason:    ()                                                  => api.post<{ newSeason: number }>("/admin/config/season/advance").then((r) => r.data),
    testEmail:        (to?: string)                                       => api.post<{ sent: boolean; to: string }>("/admin/config/test-email", { to }).then((r) => r.data),
    // delivery: 'confirmed' si Apple/Google ya lo recibieron; 'pending' si aún no hay recibo
    testPush:         ()                                                  => api.post<{ sent: boolean; delivery?: "confirmed" | "pending" }>("/admin/config/test-push").then((r) => r.data),
  },

  admins: {
    list:       ()                                                        => api.get<AdminMember[]>("/admin/admins").then((r) => r.data ?? []),
    invite:     (data: { email: string; firstName: string; lastName: string; role?: "ADMIN" | "SUPERADMIN" }) =>
      api.post<AdminMember>("/admin/admins/invite", data).then((r) => r.data),
    // Devuelve el rol con el que queda (el toast lo enseña)
    updateRole: (id: string, role: "ADMIN" | "SUPERADMIN")               =>
      api.patch<{ id: string; role: "ADMIN" | "SUPERADMIN" }>(`/admin/admins/${id}/role`, { role }).then((r) => r.data),
    revoke:     (id: string)                                              => api.delete(`/admin/admins/${id}`).then((r) => r.data),
  },

  support: {
    list:         (status?: SupportStatus)  => api.get<SupportMessage[]>("/admin/support", { params: status ? { status } : {} }).then((r) => r.data ?? []),
    updateStatus: (id: string, status: SupportStatus) => api.patch(`/admin/support/${id}/status`, { status }).then((r) => r.data),
  },
};
