"use client";

import { useCallback, useEffect, useState } from "react";

import type { DiscoveredAccountDTO } from "./use-projects";

export function useDismissedProjects(
  accountId: string | null,
  sourceType = "EMAIL",
) {
  const [dismissed, setDismissed] = useState<DiscoveredAccountDTO[]>([]);
  const [loading, setLoading] = useState(false);

  const fetch_ = useCallback(
    async (silent = false) => {
      if (!accountId) return;
      try {
        if (!silent) setLoading(true);
        const res = await fetch(
          `/api/projects?accountId=${accountId}&sourceType=${sourceType}&dismissed=true`,
        );
        if (!res.ok) {
          if (!silent) setDismissed([]);
          return;
        }
        setDismissed(await res.json());
      } catch (err) {
        console.error("Failed to load dismissed projects:", err);
        if (!silent) setDismissed([]);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [accountId, sourceType],
  );

  useEffect(() => {
    fetch_();
  }, [fetch_]);

  return { dismissed, loading, refetch: fetch_ };
}
