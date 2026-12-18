import { TournamentFormEdit } from "@/components/admin/torneo-a/tournament-form-edit";

/** «Editar torneo» en el diseño nuevo (R3 E4): la pantalla es `TournamentFormEdit`. */
export default async function EditarTorneoAPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TournamentFormEdit id={id} />;
}
