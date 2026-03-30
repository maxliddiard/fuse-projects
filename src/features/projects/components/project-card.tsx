"use client";

import { useState, useRef, useEffect } from "react";
import { format } from "date-fns";
import { Mail, MessageCircle, Pencil } from "lucide-react";

import { Badge } from "@/components/ui/badge";

import {
  PROJECT_CATEGORIES,
  type ProjectCategory,
} from "../config/categories";
import type { DiscoveredAccountDTO } from "../hooks/use-projects";

import { SalesInsightsPanel } from "./sales-insights-panel";

interface ProjectCardProps {
  project: DiscoveredAccountDTO;
  onDisplayNameUpdate?: (id: string, newName: string) => void;
}

function SourceIcon({ sourceType }: { sourceType: string }) {
  if (sourceType === "WHATSAPP") {
    return <MessageCircle className="h-3.5 w-3.5 text-muted-foreground" />;
  }
  if (sourceType === "BOTH") {
    return (
      <div className="flex gap-1">
        <Mail className="h-3.5 w-3.5 text-muted-foreground" />
        <MessageCircle className="h-3.5 w-3.5 text-muted-foreground" />
      </div>
    );
  }
  return <Mail className="h-3.5 w-3.5 text-muted-foreground" />;
}

function EditableTitle({
  projectId,
  title,
  canEdit,
  onSave,
}: {
  projectId: string;
  title: string;
  canEdit: boolean;
  onSave?: (id: string, newName: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  if (!canEdit || !onSave) {
    return (
      <h3 className="truncate text-base font-normal text-foreground">
        {title}
      </h3>
    );
  }

  if (editing) {
    const submit = () => {
      const trimmed = value.trim();
      if (trimmed && trimmed !== title) {
        onSave(projectId, trimmed);
      }
      setEditing(false);
    };

    return (
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={submit}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
          if (e.key === "Escape") setEditing(false);
        }}
        className="w-full border-b border-foreground/20 bg-transparent text-base font-normal text-foreground outline-none"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => { setValue(title); setEditing(true); }}
      className="group flex items-center gap-1.5 text-left"
    >
      <h3 className="truncate text-base font-normal text-foreground">
        {title}
      </h3>
      <Pencil className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
    </button>
  );
}

export function ProjectCard({ project, onDisplayNameUpdate }: ProjectCardProps) {
  const categoryConfig = project.category
    ? PROJECT_CATEGORIES[project.category as ProjectCategory]
    : null;

  const identifier = project.domain || project.phoneNumber || project.groupJid;
  const title = project.displayName || identifier;
  const subtitle =
    project.displayName && identifier !== project.displayName
      ? identifier
      : null;

  const hasResolvedName = !!(project.displayName && project.displayName !== project.phoneNumber && project.displayName !== project.groupJid);
  const canEditName = !hasResolvedName && !!identifier;

  return (
    <div className="border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <div className="mt-0.5">
            <SourceIcon sourceType={project.sourceType} />
          </div>
          <div className="min-w-0">
            <EditableTitle
              projectId={project.id}
              title={title || ""}
              canEdit={canEditName}
              onSave={onDisplayNameUpdate}
            />
            {subtitle && (
              <p className="text-xs text-muted-foreground">{subtitle}</p>
            )}
          </div>
        </div>
        {categoryConfig && (
          <Badge variant={categoryConfig.variant}>
            {categoryConfig.label}
          </Badge>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>{project.messageCount} messages</span>
        {project.isBidirectional && <span>Bidirectional</span>}
        {project.lastSeenAt && (
          <span>
            Last contact: {format(new Date(project.lastSeenAt), "MMM d, yyyy")}
          </span>
        )}
      </div>

      {project.categoryReason && (
        <p className="mt-2 text-xs italic text-muted-foreground">
          {project.categoryReason}
        </p>
      )}

      {project.category === "SALES" && project.salesInsights && (
        <SalesInsightsPanel insightsJson={project.salesInsights} />
      )}
    </div>
  );
}
