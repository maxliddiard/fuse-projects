"use client";

import { useCallback, useEffect, useState } from "react";

interface LinkedAccount {
  id: string;
  sourceType: string;
  domain: string | null;
  phoneNumber: string | null;
  groupJid: string | null;
  displayName: string | null;
  messageCount: number;
  lastSeenAt: string | null;
  category: string | null;
}

export interface UnifiedProjectDTO {
  id: string;
  name: string;
  description: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
  accounts: LinkedAccount[];
}

export function useUnifiedProjects() {
  const [projects, setProjects] = useState<UnifiedProjectDTO[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchProjects = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const res = await fetch("/api/projects/unified");
      if (!res.ok) {
        if (!silent) setProjects([]);
        return;
      }
      setProjects(await res.json());
    } catch (err) {
      console.error("Failed to load unified projects:", err);
      if (!silent) setProjects([]);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  const create = useCallback(
    async (name: string, accountIds: string[], description?: string) => {
      const res = await fetch("/api/projects/unified", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description, accountIds }),
      });
      if (!res.ok) throw new Error("Failed to create project");
      const created = await res.json();
      await fetchProjects(true);
      return created as UnifiedProjectDTO;
    },
    [fetchProjects],
  );

  const update = useCallback(
    async (
      id: string,
      data: {
        name?: string;
        description?: string;
        addAccountIds?: string[];
        removeAccountIds?: string[];
      },
    ) => {
      const res = await fetch(`/api/projects/unified/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to update project");
      await fetchProjects(true);
    },
    [fetchProjects],
  );

  const remove = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/projects/unified/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete project");
      await fetchProjects(true);
    },
    [fetchProjects],
  );

  return { projects, loading, refetch: fetchProjects, create, update, remove };
}
