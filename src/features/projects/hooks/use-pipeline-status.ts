"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

export interface PipelineRunDTO {
  id: string;
  emailAccountId: string;
  status: string;
  stage: string;
  accountsFound: number;
  accountsCategorized: number;
  salesExplored: number;
  error: string | null;
  startedAt: string;
  completedAt: string | null;
}

export function usePipelineStatus(
  accountId: string | null,
  onComplete?: () => void,
  suppressCompletionToast = false,
) {
  const [run, setRun] = useState<PipelineRunDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const suppressRef = useRef(suppressCompletionToast);
  suppressRef.current = suppressCompletionToast;

  const fetchStatus = useCallback(async () => {
    if (!accountId) return null;
    try {
      setLoading(true);
      const response = await fetch(`/api/pipeline/status?accountId=${accountId}`);
      if (!response.ok) return null;
      const data = await response.json();
      setRun(data.run);
      return data.run as PipelineRunDTO | null;
    } catch (err) {
      console.error("Failed to fetch pipeline status:", err);
      return null;
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  const startPolling = useCallback(() => {
    if (intervalRef.current) return;

    intervalRef.current = setInterval(async () => {
      const current = await fetchStatus();
      if (!current || current.status !== "RUNNING") {
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }

        if (suppressRef.current) {
          onComplete?.();
        } else if (current?.status === "COMPLETED") {
          toast.success(
            `Analysis complete — ${current.accountsFound} accounts found, ${current.accountsCategorized} categorized, ${current.salesExplored} sales analyzed`,
          );
          onComplete?.();
        } else if (current?.status === "FAILED") {
          toast.error(current.error || "Pipeline failed");
          onComplete?.();
        }
      }
    }, 3000);
  }, [fetchStatus, onComplete]);

  const retryRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    let cancelled = false;
    let retries = 0;
    const maxRetries = 8;

    const tryFetch = async () => {
      const current = await fetchStatus();
      if (cancelled) return;
      if (current?.status === "RUNNING") {
        startPolling();
      } else if (retries < maxRetries) {
        retries++;
        retryRef.current = setTimeout(tryFetch, 3000);
      }
    };

    tryFetch();

    return () => {
      cancelled = true;
      if (retryRef.current) clearTimeout(retryRef.current);
      if (intervalRef.current) clearInterval(intervalRef.current);
      intervalRef.current = null;
    };
  }, [fetchStatus, startPolling]);

  return { run, loading, refetch: fetchStatus, startPolling };
}
