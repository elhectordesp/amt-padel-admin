"use client";

import { PageContainer } from "@/components/shell/page-container";
import { Skeleton } from "@/components/ui/skeleton";
import { useRole } from "@/lib/use-role";
import { AmtPortada } from "./amt-portada";
import { TodayPage } from "./today-page";

/**
 * Lo que se ve mientras no se sabe quién es. Sin título ni cifras: no es ni la
 * de un club ni la de AMT, para que ninguna de las dos parpadee en la otra.
 */
function PortadaSkeleton() {
  return (
    <PageContainer width="full">
      <Skeleton variant="table" rows={5} />
    </PageContainer>
  );
}

/**
 * `/dashboard` en el diseño nuevo: la única URL con dos pantallas, la de «Hoy»
 * (el equipo de un club) y la portada de AMT. Las separa el rol del token
 * (`useRole`), que en el servidor y al hidratar es `null`: hasta saberlo, un
 * esqueleto. Así no hay reescritura por rol en el middleware ni la una se cuela
 * en la otra.
 */
export default function DashboardPage() {
  const { role } = useRole();
  if (role === "club") return <TodayPage />;
  if (role === "admin") return <AmtPortada />;
  return <PortadaSkeleton />;
}
