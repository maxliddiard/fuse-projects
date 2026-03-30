"use client";

import { ChevronDown, Mail, MessageCircle, Wand2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ActivityStatusBanner } from "@/components/ui/activity-status-banner";
import { useAccounts } from "@/features/email/hooks/use-accounts";
import { updateEmailAccountPrompt } from "@/features/email/services/email-settings-client-service";
import {
  DEFAULT_EMAIL_CATEGORIZATION_PROMPT,
  DEFAULT_WHATSAPP_CATEGORIZATION_PROMPT,
} from "@/features/pipeline/constants";
import { HistoryImportStep } from "@/features/whatsapp/components/history-import-step";
import { useWhatsAppAccounts } from "@/features/whatsapp/hooks/use-whatsapp-accounts";
import { updateWhatsAppAccountPrompt } from "@/features/whatsapp/services/whatsapp-settings-client-service";
import { useSyncStatus } from "@/features/email/hooks/use-sync-status";
import { cn } from "@/lib/utils";

import { usePipelineStatus } from "../hooks/use-pipeline-status";
import { useProjects } from "../hooks/use-projects";
import { useTriggerPipeline } from "../hooks/use-trigger-pipeline";

import { ProjectCard } from "./project-card";

type SourceTab = "EMAIL" | "WHATSAPP";

function useWhatsAppImportStatus(accountId: string | null, sourceType: SourceTab) {
  const [importing, setImporting] = useState(false);
  const [messagesImported, setMessagesImported] = useState(0);

  const poll = useCallback(async () => {
    if (!accountId || sourceType !== "WHATSAPP") return false;
    try {
      const res = await fetch(`/api/whatsapp/history/status?accountId=${accountId}`);
      if (!res.ok) { setImporting(false); return false; }
      const data = await res.json();
      const active = data.status === "connected" || data.status === "syncing" || data.status === "waiting_qr";
      setImporting(active);
      if (active) setMessagesImported(data.messagesImported ?? 0);
      return active;
    } catch {
      setImporting(false);
      return false;
    }
  }, [accountId, sourceType]);

  useEffect(() => {
    if (!accountId || sourceType !== "WHATSAPP") return;

    let cancelled = false;
    let intervalId: NodeJS.Timeout | null = null;

    poll().then((active) => {
      if (cancelled || !active) return;
      intervalId = setInterval(async () => {
        const stillActive = await poll();
        if (!stillActive && intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
      }, 2000);
    });

    return () => {
      cancelled = true;
      if (intervalId) clearInterval(intervalId);
    };
  }, [accountId, sourceType, poll]);

  return { importing, messagesImported };
}

function AccountProjectsPanel({
  accountId,
  sourceType,
  currentPrompt,
  defaultPrompt,
}: {
  accountId: string;
  sourceType: SourceTab;
  currentPrompt: string | null;
  defaultPrompt: string;
}) {
  const { trigger, triggering } = useTriggerPipeline();
  const { importing: waImporting, messagesImported } = useWhatsAppImportStatus(accountId, sourceType);
  const { run, startPolling: startPipelinePolling, refetch: refetchPipeline } = usePipelineStatus(accountId, undefined, waImporting);
  const { status: syncStatus, startPolling: startSyncPolling } = useSyncStatus(
    sourceType === "EMAIL" ? accountId : null,
  );

  const isRunning = run?.status === "RUNNING";
  const isSyncing = syncStatus?.syncStatus === "SYNCING";
  const isBusy = isRunning || isSyncing || waImporting;
  const isActive = isRunning || isSyncing || waImporting;

  const { projects, loading: projectsLoading, refetch: refetchProjects, updateProject } = useProjects(accountId, isActive, sourceType);

  const [promptOpen, setPromptOpen] = useState(false);
  const [prompt, setPrompt] = useState(currentPrompt || defaultPrompt);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPrompt(currentPrompt || defaultPrompt);
  }, [currentPrompt, defaultPrompt]);

  const isEdited = prompt.trim() !== (currentPrompt || defaultPrompt).trim();

  const handleSavePrompt = async () => {
    setSaving(true);
    try {
      const value = prompt.trim() === defaultPrompt.trim() ? null : prompt;
      if (sourceType === "EMAIL") {
        await updateEmailAccountPrompt(accountId, value);
      } else {
        await updateWhatsAppAccountPrompt(accountId, value);
      }
    } catch {
      // silently fail
    } finally {
      setSaving(false);
    }
  };

  const handleDisplayNameUpdate = useCallback(async (id: string, newName: string) => {
    updateProject(id, { displayName: newName });
    try {
      await fetch(`/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: newName }),
      });
    } catch {
      // silently fail
    }
  }, [updateProject]);

  const prevRunStatusRef = useRef<string | undefined>();
  useEffect(() => {
    const current = run?.status;
    if (prevRunStatusRef.current === "RUNNING" && current && current !== "RUNNING") {
      refetchProjects(true);
    }
    prevRunStatusRef.current = current;
  }, [run?.status, refetchProjects]);

  const prevWaImportingRef = useRef(false);
  useEffect(() => {
    if (prevWaImportingRef.current && !waImporting) {
      let retries = 0;
      let cancelled = false;
      const tryFetch = async () => {
        const current = await refetchPipeline();
        if (cancelled) return;
        if (current?.status === "RUNNING") {
          startPipelinePolling();
        } else if (retries < 8) {
          retries++;
          setTimeout(tryFetch, 3000);
        }
      };
      tryFetch();
      prevWaImportingRef.current = waImporting;
      return () => { cancelled = true; };
    }
    prevWaImportingRef.current = waImporting;
  }, [waImporting, refetchPipeline, startPipelinePolling]);

  const handleRunAnalysis = async () => {
    await trigger(accountId);
    startPipelinePolling();
    if (sourceType === "EMAIL") startSyncPolling();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setPromptOpen((v) => !v)}
          className="flex items-center gap-2 text-sm transition-colors duration-200 hover:opacity-80"
        >
          <Wand2 className="h-4 w-4 text-info" />
          <span className="text-info">Edit categorization prompt</span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 text-info transition-transform duration-200",
              promptOpen && "rotate-180",
            )}
          />
        </button>
        <Button
          onClick={handleRunAnalysis}
          disabled={triggering || isBusy}
          className="bg-info text-info-foreground hover:bg-info/90"
        >
          {waImporting ? "Syncing..." : isSyncing ? "Syncing..." : isRunning ? "Running..." : "Run Analysis"}
        </Button>
      </div>

      {promptOpen && (
        <div className="space-y-2">
          <Textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={12}
            className="text-xs leading-relaxed"
          />
          <div className="flex items-center gap-3">
            <Button
              onClick={handleSavePrompt}
              disabled={!isEdited || saving}
              size="sm"
              variant="outline"
            >
              {saving ? "Saving..." : "Save prompt"}
            </Button>
            {prompt.trim() !== defaultPrompt.trim() && (
              <button
                type="button"
                onClick={() => setPrompt(defaultPrompt)}
                className="text-xs text-muted-foreground transition-colors duration-200 hover:text-foreground"
              >
                Reset to default
              </button>
            )}
          </div>
        </div>
      )}

      <ActivityStatusBanner
        syncStatus={syncStatus}
        pipelineRun={run}
        waImporting={waImporting}
        messagesImported={messagesImported}
      />

      {projectsLoading ? (
        <p className="text-sm text-muted-foreground">Loading projects...</p>
      ) : projects.length === 0 && !isBusy ? (
        <div className="border border-border bg-card p-6 text-center">
          <p className="text-sm text-muted-foreground">
            No accounts discovered yet. Click &quot;Run Analysis&quot; to analyze your{" "}
            {sourceType === "WHATSAPP" ? "WhatsApp conversations" : "email"}.
          </p>
        </div>
      ) : projects.length === 0 && waImporting ? (
        <div className="border border-border bg-card p-6 text-center">
          <p className="text-sm text-muted-foreground">
            Analyzing your WhatsApp conversations…
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} onDisplayNameUpdate={handleDisplayNameUpdate} />
          ))}
        </div>
      )}
    </div>
  );
}

const PENDING_PROMPT_KEY = "pending_categorization_prompt";

function ConnectEmailPanel() {
  const [promptOpen, setPromptOpen] = useState(false);
  const [prompt, setPrompt] = useState(DEFAULT_EMAIL_CATEGORIZATION_PROMPT);
  const [connecting, setConnecting] = useState(false);

  const isEdited = prompt.trim() !== DEFAULT_EMAIL_CATEGORIZATION_PROMPT.trim();

  const handleConnect = async () => {
    try {
      setConnecting(true);
      if (isEdited) {
        localStorage.setItem(PENDING_PROMPT_KEY, prompt);
      } else {
        localStorage.removeItem(PENDING_PROMPT_KEY);
      }
      const { initiateGmailConnection } = await import(
        "@/features/email/services/email-settings-client-service"
      );
      const { authUrl } = await initiateGmailConnection(window.location.pathname);
      window.location.href = authUrl;
    } catch {
      setConnecting(false);
    }
  };

  return (
    <div className="flex flex-col items-center py-12 text-center">
      <Mail className="h-10 w-10 text-muted-foreground/40" />
      <h2 className="mt-4 text-xl font-normal tracking-tight text-foreground">
        Connect Gmail
      </h2>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        Link your Gmail account to discover projects from your email conversations.
      </p>

      <div className="mt-6 w-full max-w-md space-y-4">
        <button
          type="button"
          onClick={() => setPromptOpen((v) => !v)}
          className="mx-auto flex items-center gap-2 text-sm transition-colors duration-200 hover:opacity-80"
        >
          <Wand2 className="h-4 w-4 text-info" />
          <span className="text-info">
            Customize how AI categorizes your conversations
          </span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 text-info transition-transform duration-200",
              promptOpen && "rotate-180",
            )}
          />
        </button>

        {promptOpen && (
          <div className="space-y-2 text-left">
            <Textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={12}
              className="text-xs leading-relaxed"
            />
            {isEdited && (
              <button
                type="button"
                onClick={() => setPrompt(DEFAULT_EMAIL_CATEGORIZATION_PROMPT)}
                className="text-xs text-muted-foreground transition-colors duration-200 hover:text-foreground"
              >
                Reset to default
              </button>
            )}
          </div>
        )}

        <Button
          className="w-full max-w-xs"
          onClick={handleConnect}
          disabled={connecting}
        >
          <Mail className="mr-2 h-4 w-4" />
          {connecting ? "Connecting..." : "Connect Gmail"}
        </Button>
      </div>
    </div>
  );
}

function ConnectWhatsAppPanel({
  onConnected,
  onImportStarted,
}: {
  onConnected: () => void;
  onImportStarted?: () => void;
}) {
  const [promptOpen, setPromptOpen] = useState(false);
  const [prompt, setPrompt] = useState(DEFAULT_WHATSAPP_CATEGORIZATION_PROMPT);
  const [isSyncing, setIsSyncing] = useState(false);

  const isEdited = prompt.trim() !== DEFAULT_WHATSAPP_CATEGORIZATION_PROMPT.trim();

  const handleComplete = async (accountId: string) => {
    if (isEdited) {
      await updateWhatsAppAccountPrompt(accountId, prompt).catch(() => {});
    }
    onConnected();
  };

  return (
    <div>
      <div className={isSyncing ? "hidden" : "flex flex-col items-center py-12 text-center"}>
        <MessageCircle className="h-10 w-10 text-muted-foreground/40" />
        <h2 className="mt-4 text-xl font-normal tracking-tight text-foreground">
          Connect WhatsApp
        </h2>
        <p className="mt-2 max-w-sm text-sm text-muted-foreground">
          Link your WhatsApp account to discover projects from your conversations.
        </p>
      </div>

      <div className={isSyncing ? "hidden" : "mx-auto mt-6 w-full max-w-md space-y-4"}>
        <button
          type="button"
          onClick={() => setPromptOpen((v) => !v)}
          className="mx-auto flex items-center gap-2 text-sm transition-colors duration-200 hover:opacity-80"
        >
          <Wand2 className="h-4 w-4 text-info" />
          <span className="text-info">
            Customize how AI categorizes your conversations
          </span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 text-info transition-transform duration-200",
              promptOpen && "rotate-180",
            )}
          />
        </button>

        {promptOpen && (
          <div className="space-y-2 text-left">
            <Textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={12}
              className="text-xs leading-relaxed"
            />
            {isEdited && (
              <button
                type="button"
                onClick={() => setPrompt(DEFAULT_WHATSAPP_CATEGORIZATION_PROMPT)}
                className="text-xs text-muted-foreground transition-colors duration-200 hover:text-foreground"
              >
                Reset to default
              </button>
            )}
          </div>
        )}
      </div>

      <div className={isSyncing ? "space-y-6" : "mt-4 flex justify-center"}>
        {isSyncing && (
          <div key="sync-btn" className="flex items-center justify-end">
            <Button
              disabled
              className="bg-info text-info-foreground hover:bg-info/90"
            >
              Syncing...
            </Button>
          </div>
        )}

        <HistoryImportStep
          key="import"
          onComplete={handleComplete}
          onSyncStarted={() => { setIsSyncing(true); onImportStarted?.(); }}
          buttonLabel="Connect WhatsApp"
          showStopButton={!isSyncing}
        />

        {isSyncing && (
          <div key="sync-card" className="border border-border bg-card p-6 text-center">
            <p className="text-sm text-muted-foreground">
              Analyzing your WhatsApp conversations…
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export function ProjectsContainer() {
  const { accounts: emailAccounts, loading: emailLoading } = useAccounts();
  const { accounts: waAccounts, loading: waLoading, refetch: refetchWa } = useWhatsAppAccounts();
  const [activeTab, setActiveTab] = useState<SourceTab>("EMAIL");
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [selectedWaId, setSelectedWaId] = useState<string | null>(null);
  const [waImporting, setWaImporting] = useState(false);

  const accountsLoading = emailLoading || waLoading;
  const hasEmail = emailAccounts.length > 0;
  const hasWhatsApp = waAccounts.length > 0;

  const autoTabSelectedRef = useRef(false);
  useEffect(() => {
    if (accountsLoading || autoTabSelectedRef.current) return;
    autoTabSelectedRef.current = true;
    if (!hasEmail && hasWhatsApp) {
      setActiveTab("WHATSAPP");
    }
  }, [accountsLoading, hasEmail, hasWhatsApp]);

  if (accountsLoading) {
    return <p className="text-sm text-muted-foreground">Loading accounts...</p>;
  }

  if (!hasEmail && !hasWhatsApp) {
    return (
      <div className="border border-border bg-card p-6 text-center">
        <p className="text-sm text-muted-foreground">
          No accounts connected. Connect a Gmail or WhatsApp account in Settings to get started.
        </p>
      </div>
    );
  }

  const tabs: { key: SourceTab; label: string; icon: typeof Mail }[] = [
    { key: "EMAIL", label: "Email", icon: Mail },
    { key: "WHATSAPP", label: "WhatsApp", icon: MessageCircle },
  ];

  const emailAccountId = selectedEmailId || emailAccounts[0]?.id || null;
  const waAccountId = selectedWaId || waAccounts[0]?.id || null;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-6 border-b border-border">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "flex items-center gap-2 border-b-2 px-1 pb-3 text-sm transition-colors duration-200",
                isActive
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "EMAIL" && hasEmail && (
        <div className="space-y-4">
          {emailAccounts.length > 1 && (
            <select
              value={emailAccountId || ""}
              onChange={(e) => setSelectedEmailId(e.target.value)}
              className="border border-border bg-card px-3 py-2 text-sm text-foreground"
            >
              {emailAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.emailAddress}
                </option>
              ))}
            </select>
          )}
          {emailAccountId && (
            <AccountProjectsPanel
              accountId={emailAccountId}
              sourceType="EMAIL"
              currentPrompt={emailAccounts.find((a) => a.id === emailAccountId)?.categorizationPrompt ?? null}
              defaultPrompt={DEFAULT_EMAIL_CATEGORIZATION_PROMPT}
            />
          )}
        </div>
      )}

      {activeTab === "EMAIL" && !hasEmail && <ConnectEmailPanel />}

      {activeTab === "WHATSAPP" && hasWhatsApp && (
        <div className="space-y-4">
          {waAccounts.length > 1 && (
            <select
              value={waAccountId || ""}
              onChange={(e) => setSelectedWaId(e.target.value)}
              className="border border-border bg-card px-3 py-2 text-sm text-foreground"
            >
              {waAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.phoneNumber}
                </option>
              ))}
            </select>
          )}
          {waAccountId && (
            <AccountProjectsPanel
              accountId={waAccountId}
              sourceType="WHATSAPP"
              currentPrompt={waAccounts.find((a) => a.id === waAccountId)?.categorizationPrompt ?? null}
              defaultPrompt={DEFAULT_WHATSAPP_CATEGORIZATION_PROMPT}
            />
          )}
        </div>
      )}

      {!hasWhatsApp && (activeTab === "WHATSAPP" || waImporting) && (
        <div className={activeTab !== "WHATSAPP" ? "hidden" : ""}>
          <ConnectWhatsAppPanel
            onConnected={refetchWa}
            onImportStarted={() => { setWaImporting(true); refetchWa(); }}
          />
        </div>
      )}
    </div>
  );
}
