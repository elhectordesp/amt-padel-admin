import { TournamentFormWizard } from "@/components/admin/torneo-a/tournament-form-wizard";

/** «Nueva liga» en el diseño nuevo (R3 E4): el mismo asistente que «Nuevo torneo», en modo liga. */
export default function NuevaLigaAPage() {
  return <TournamentFormWizard kind="LEAGUE" />;
}
