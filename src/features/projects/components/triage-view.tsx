"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Mail,
  MessageCircle,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import {
  PROJECT_CATEGORIES,
  type ProjectCategory,
} from "../config/categories";
import { useDismissProject } from "../hooks/use-dismiss-project";
import type { DiscoveredAccountDTO } from "../hooks/use-projects";

import { SalesInsightsPanel } from "./sales-insights-panel";

interface TriageViewProps {
  projects: DiscoveredAccountDTO[];
  onComplete: () => void;
  onRefetch: () => void;
}

type SlideDirection = "left" | "right" | null;

export function TriageView({ projects, onComplete, onRefetch }: TriageViewProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [slideDir, setSlideDir] = useState<SlideDirection>(null);
  const [isAnimating, setIsAnimating] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { dismiss, restore } = useDismissProject(onRefetch);

  const current = projects[currentIndex] ?? null;
  const remaining = projects.length - currentIndex;

  const advanceAfterAnimation = useCallback(
    (direction: SlideDirection) => {
      if (isAnimating || !current) return;
      setSlideDir(direction);
      setIsAnimating(true);
    },
    [isAnimating, current],
  );

  const handleKeep = useCallback(() => {
    advanceAfterAnimation("right");
  }, [advanceAfterAnimation]);

  const handleDismiss = useCallback(async () => {
    if (!current) return;
    advanceAfterAnimation("left");
    const id = current.id;
    const name = current.displayName || current.domain || current.phoneNumber || "Item";
    await dismiss(id);
    toast(`Dismissed "${name}"`, {
      action: {
        label: "Undo",
        onClick: () => {
          restore(id);
        },
      },
    });
  }, [current, advanceAfterAnimation, dismiss, restore]);

  const handleTransitionEnd = useCallback(() => {
    setSlideDir(null);
    setIsAnimating(false);
    const nextIndex = currentIndex + 1;
    if (nextIndex >= projects.length) {
      onComplete();
    } else {
      setCurrentIndex(nextIndex);
    }
  }, [currentIndex, projects.length, onComplete]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (isAnimating) return;

      switch (e.key) {
        case "ArrowRight":
        case "k":
          e.preventDefault();
          handleKeep();
          break;
        case "ArrowLeft":
        case "d":
          e.preventDefault();
          handleDismiss();
          break;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleKeep, handleDismiss, isAnimating]);

  if (!current) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <Check className="h-10 w-10 text-muted-foreground/40" />
        <p className="text-sm text-muted-foreground">All items reviewed.</p>
        <Button onClick={onComplete} variant="outline">
          Back to projects
        </Button>
      </div>
    );
  }

  const categoryConfig = current.category
    ? PROJECT_CATEGORIES[current.category as ProjectCategory]
    : null;
  const identifier = current.domain || current.phoneNumber || current.groupJid;
  const title = current.displayName || identifier;
  const subtitle =
    current.displayName && identifier !== current.displayName ? identifier : null;

  const cardTransform = slideDir === "left"
    ? "translate-x-[-120%] rotate-[-8deg] opacity-0"
    : slideDir === "right"
      ? "translate-x-[120%] rotate-[8deg] opacity-0"
      : "translate-x-0 rotate-0 opacity-100";

  return (
    <div ref={containerRef} className="flex flex-col items-center gap-6">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span>
          {currentIndex + 1} of {projects.length}
        </span>
        <div className="h-1.5 w-32 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full bg-foreground/20 transition-all duration-300"
            style={{ width: `${((currentIndex + 1) / projects.length) * 100}%` }}
          />
        </div>
        <span>{remaining} remaining</span>
      </div>

      <div
        className={`w-full max-w-lg transition-all duration-300 ease-out ${cardTransform}`}
        onTransitionEnd={slideDir ? handleTransitionEnd : undefined}
      >
        <div className="border border-border bg-card p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2">
              <div className="mt-0.5">
                {current.sourceType === "WHATSAPP" ? (
                  <MessageCircle className="h-4 w-4 text-muted-foreground" />
                ) : current.sourceType === "BOTH" ? (
                  <div className="flex gap-1">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                    <MessageCircle className="h-4 w-4 text-muted-foreground" />
                  </div>
                ) : (
                  <Mail className="h-4 w-4 text-muted-foreground" />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="text-lg font-normal text-foreground">{title}</h3>
                {subtitle && (
                  <p className="text-sm text-muted-foreground">{subtitle}</p>
                )}
              </div>
            </div>
            {categoryConfig && (
              <Badge variant={categoryConfig.variant}>
                {categoryConfig.label}
              </Badge>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
            <span>{current.messageCount} messages</span>
            {current.sentCount > 0 && <span>{current.sentCount} sent</span>}
            {current.receivedCount > 0 && <span>{current.receivedCount} received</span>}
            {current.isBidirectional && <span>Bidirectional</span>}
          </div>

          {(current.firstSeenAt || current.lastSeenAt) && (
            <div className="mt-2 flex gap-x-5 text-sm text-muted-foreground">
              {current.firstSeenAt && (
                <span>
                  First: {format(new Date(current.firstSeenAt), "MMM d, yyyy")}
                </span>
              )}
              {current.lastSeenAt && (
                <span>
                  Last: {format(new Date(current.lastSeenAt), "MMM d, yyyy")}
                </span>
              )}
            </div>
          )}

          {current.categoryReason && (
            <p className="mt-3 text-sm italic text-muted-foreground">
              {current.categoryReason}
            </p>
          )}

          {current.category === "SALES" && current.salesInsights && (
            <div className="mt-3">
              <SalesInsightsPanel insightsJson={current.salesInsights} />
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-6">
        <Button
          variant="outline"
          onClick={handleDismiss}
          disabled={isAnimating}
          className="gap-2 border-destructive/30 text-destructive hover:border-destructive/50 hover:bg-destructive/5"
        >
          <X className="h-4 w-4" />
          Dismiss
          <kbd className="ml-1 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">
            <ArrowLeft className="inline h-2.5 w-2.5" />
          </kbd>
        </Button>

        <Button
          onClick={handleKeep}
          disabled={isAnimating}
          className="gap-2"
        >
          <Check className="h-4 w-4" />
          Keep
          <kbd className="ml-1 rounded border border-current/20 px-1.5 py-0.5 text-[10px] opacity-70">
            <ArrowRight className="inline h-2.5 w-2.5" />
          </kbd>
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        Use arrow keys or <kbd className="rounded border border-border px-1 py-0.5 text-[10px]">D</kbd> / <kbd className="rounded border border-border px-1 py-0.5 text-[10px]">K</kbd> to triage quickly
      </p>
    </div>
  );
}
