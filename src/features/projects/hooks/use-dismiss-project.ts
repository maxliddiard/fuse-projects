"use client";

import { useCallback, useState } from "react";

export function useDismissProject(onMutate?: () => void) {
  const [pending, setPending] = useState(false);

  const dismiss = useCallback(
    async (id: string) => {
      setPending(true);
      try {
        const res = await fetch(`/api/projects/${id}/dismiss`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dismiss: true }),
        });
        if (!res.ok) throw new Error("Failed to dismiss");
        onMutate?.();
        return true;
      } catch (err) {
        console.error("Dismiss failed:", err);
        return false;
      } finally {
        setPending(false);
      }
    },
    [onMutate],
  );

  const restore = useCallback(
    async (id: string) => {
      setPending(true);
      try {
        const res = await fetch(`/api/projects/${id}/dismiss`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dismiss: false }),
        });
        if (!res.ok) throw new Error("Failed to restore");
        onMutate?.();
        return true;
      } catch (err) {
        console.error("Restore failed:", err);
        return false;
      } finally {
        setPending(false);
      }
    },
    [onMutate],
  );

  const bulkDismiss = useCallback(
    async (ids: string[]) => {
      setPending(true);
      try {
        const res = await fetch("/api/projects/bulk-dismiss", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids, dismiss: true }),
        });
        if (!res.ok) throw new Error("Failed to bulk dismiss");
        onMutate?.();
        return true;
      } catch (err) {
        console.error("Bulk dismiss failed:", err);
        return false;
      } finally {
        setPending(false);
      }
    },
    [onMutate],
  );

  const bulkRestore = useCallback(
    async (ids: string[]) => {
      setPending(true);
      try {
        const res = await fetch("/api/projects/bulk-dismiss", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids, dismiss: false }),
        });
        if (!res.ok) throw new Error("Failed to bulk restore");
        onMutate?.();
        return true;
      } catch (err) {
        console.error("Bulk restore failed:", err);
        return false;
      } finally {
        setPending(false);
      }
    },
    [onMutate],
  );

  return { dismiss, restore, bulkDismiss, bulkRestore, pending };
}
