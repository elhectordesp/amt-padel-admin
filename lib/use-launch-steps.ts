"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminService } from "@/lib/services/admin";
import { bookingsService, bookingsQK } from "@/lib/services/bookings";
import { launchPending, launchSteps } from "@/lib/utils/club-today";

/** Los pasos para arrancar las reservas de un club a medio configurar (null: aún sin datos). */
export function useLaunchSteps(clubId: string | null) {
  const enabled = !!clubId;
  const activation = useQuery({
    queryKey: bookingsQK.activation(clubId ?? ""),
    queryFn: () => bookingsService.activation.state(clubId!),
    enabled,
  });
  const rules = useQuery({
    queryKey: bookingsQK.rules(clubId ?? ""),
    queryFn: () => bookingsService.rules.get(clubId!),
    enabled,
  });
  const club = useQuery({
    queryKey: ["my-club", clubId],
    queryFn: () => adminService.clubs.findOne(clubId!),
    enabled,
  });
  const loaded = activation.isSuccess && rules.isSuccess && club.isSuccess;
  const steps = useMemo(
    () =>
      loaded
        ? launchSteps({
            activation: activation.data,
            rulesMarkdown: rules.data.rulesMarkdown,
            clubPendingSetup: club.data.pendingSetup,
          })
        : null,
    [loaded, activation.data, rules.data, club.data],
  );
  return { steps, pending: launchPending(steps) };
}
