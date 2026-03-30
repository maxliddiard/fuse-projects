"use client";

import { Smartphone } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import QRCode from "qrcode";

import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";

import {
  SessionGoneError,
  getHistoryStatus,
  startHistoryImport,
  stopHistoryImport,
} from "../services/whatsapp-settings-client-service";
import type { HistorySessionStatus } from "../types";

interface HistoryImportStepProps {
  onComplete: (accountId: string) => void;
  /** Called when the session transitions to connected/syncing. */
  onSyncStarted?: (accountId: string) => void;
  /** Label for the start button. Defaults to "Import WhatsApp History". */
  buttonLabel?: string;
  /** Whether to show stop/cancel buttons. Defaults to true. */
  showStopButton?: boolean;
}

export function HistoryImportStep({
  onComplete,
  onSyncStarted,
  buttonLabel = "Import WhatsApp History",
  showStopButton = true,
}: HistoryImportStepProps) {
  const [sessionAccountId, setSessionAccountId] = useState<string | null>(null);
  const [status, setStatus] = useState<HistorySessionStatus | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollingIdRef = useRef<string | null>(null);
  const syncStartedFired = useRef(false);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);

  useEffect(() => {
    if (
      !syncStartedFired.current &&
      onSyncStarted &&
      sessionAccountId &&
      (status?.status === "connected" || status?.status === "syncing")
    ) {
      syncStartedFired.current = true;
      onSyncStarted(status.accountId);
    }
  }, [status?.status, status?.accountId, sessionAccountId, onSyncStarted]);

  useEffect(() => {
    if (!status?.qrCode) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(status.qrCode, { width: 256, margin: 2 }).then(setQrDataUrl).catch(() => {});
  }, [status?.qrCode]);

  const handleStart = async () => {
    if (sessionAccountId || pollRef.current) return;

    setStarting(true);
    try {
      const { accountId } = await startHistoryImport();
      setSessionAccountId(accountId);
      pollingIdRef.current = accountId;

      stopPolling();
      pollRef.current = setInterval(async () => {
        try {
          const currentId = pollingIdRef.current;
          if (!currentId) return;

          const s = await getHistoryStatus(currentId);
          setStatus(s);

          if (s.accountId !== currentId) {
            pollingIdRef.current = s.accountId;
            setSessionAccountId(s.accountId);
          }

          if (s.status === "completed") {
            stopPolling();
            await stopHistoryImport(s.accountId).catch(() => {});
            toast.success(`History imported: ${s.messagesImported} messages`);
            onComplete(s.accountId);
          } else if (s.status === "failed") {
            stopPolling();
            toast.error(s.error || "History import failed");
          }
        } catch (err) {
          if (err instanceof SessionGoneError) {
            stopPolling();
            const currentId = pollingIdRef.current || accountId;
            toast.success("WhatsApp history imported — analyzing your conversations…");
            onComplete(currentId);
          }
        }
      }, 1500);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to start");
    } finally {
      setStarting(false);
    }
  };

  const handleStop = async () => {
    stopPolling();
    const currentId = pollingIdRef.current || sessionAccountId;
    if (currentId) {
      await stopHistoryImport(currentId).catch(() => {});
      onComplete(currentId);
    }
    setSessionAccountId(null);
    pollingIdRef.current = null;
    setStatus(null);
  };

  if (!sessionAccountId) {
    return (
      <Button onClick={handleStart} disabled={starting}>
        <Smartphone className="mr-2 h-4 w-4" />
        {starting ? "Starting..." : buttonLabel}
      </Button>
    );
  }

  if (status?.status === "waiting_qr" && qrDataUrl) {
    return (
      <div className="flex flex-col items-center space-y-3">
        <p className="text-sm text-muted-foreground">
          Scan this QR code with WhatsApp on your phone
          (Settings &rarr; Linked Devices &rarr; Link a Device).
        </p>
        <div className="border border-border p-2 bg-white">
          <img src={qrDataUrl} alt="WhatsApp QR Code" width={256} height={256} />
        </div>
        {showStopButton && (
          <Button variant="ghost" size="sm" onClick={handleStop}>
            Cancel
          </Button>
        )}
      </div>
    );
  }

  if (status?.status === "connected" || status?.status === "syncing") {
    return (
      <div className="space-y-3">
        <div className="border border-info/20 bg-info/10 px-4 py-3">
          <div className="flex items-center gap-3">
            <LoadingSpinner size="sm" className="border-info" />
            <p className="text-sm text-foreground">
              Syncing messages…{" "}
              {status.messagesImported > 0 && `(${status.messagesImported} imported)`}
            </p>
          </div>
        </div>
        {showStopButton && (
          <Button variant="ghost" size="sm" onClick={handleStop}>
            Stop import
          </Button>
        )}
      </div>
    );
  }

  if (status?.status === "completed") {
    return (
      <div className="space-y-2">
        <p className="text-sm text-foreground">
          History imported: {status.messagesImported} messages synced.
        </p>
      </div>
    );
  }

  if (status?.status === "failed") {
    return (
      <div className="space-y-3">
        <p className="text-sm text-destructive">
          Import failed: {status.error || "Unknown error"}
        </p>
        <Button variant="ghost" size="sm" onClick={() => { setSessionAccountId(null); setStatus(null); }}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="border border-info/20 bg-info/10 px-4 py-3">
      <div className="flex items-center gap-3">
        <LoadingSpinner size="sm" className="border-info" />
        <p className="text-sm text-foreground">Connecting…</p>
      </div>
    </div>
  );
}
