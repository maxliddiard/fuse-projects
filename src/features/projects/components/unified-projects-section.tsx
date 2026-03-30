"use client";

import { useState } from "react";
import { format } from "date-fns";
import {
  ChevronDown,
  FolderOpen,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SectionHeader } from "@/components/ui/section-header";

import {
  PROJECT_CATEGORIES,
  type ProjectCategory,
} from "../config/categories";
import {
  useUnifiedProjects,
  type UnifiedProjectDTO,
} from "../hooks/use-unified-projects";
import { cn } from "@/lib/utils";

function ProjectSourceIcons({ accounts }: { accounts: UnifiedProjectDTO["accounts"] }) {
  const hasEmail = accounts.some((a) => a.sourceType === "EMAIL" || a.sourceType === "BOTH");
  const hasWhatsApp = accounts.some((a) => a.sourceType === "WHATSAPP" || a.sourceType === "BOTH");

  return (
    <div className="flex gap-1">
      {hasEmail && <Mail className="h-3.5 w-3.5 text-muted-foreground" />}
      {hasWhatsApp && <MessageCircle className="h-3.5 w-3.5 text-muted-foreground" />}
    </div>
  );
}

function ProjectRow({ project, onDelete, onRename }: {
  project: UnifiedProjectDTO;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(project.name);

  const totalMessages = project.accounts.reduce((sum, a) => sum + a.messageCount, 0);
  const lastActivity = project.accounts.reduce((latest, a) => {
    if (!a.lastSeenAt) return latest;
    return !latest || new Date(a.lastSeenAt) > new Date(latest) ? a.lastSeenAt : latest;
  }, null as string | null);

  const handleRename = () => {
    if (editName.trim() && editName.trim() !== project.name) {
      onRename(project.id, editName.trim());
    }
    setEditing(false);
  };

  return (
    <div className="border border-border bg-card">
      <div className="flex items-center gap-3 p-4">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-muted-foreground transition-colors duration-200 hover:text-foreground"
        >
          <ChevronDown
            className={cn(
              "h-4 w-4 transition-transform duration-200",
              expanded && "rotate-180",
            )}
          />
        </button>

        <FolderOpen className="h-4 w-4 text-muted-foreground" />

        <div className="flex min-w-0 flex-1 items-center gap-3">
          {editing ? (
            <Input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleRename();
                if (e.key === "Escape") setEditing(false);
              }}
              onBlur={handleRename}
              className="h-7 max-w-xs text-sm"
              autoFocus
            />
          ) : (
            <h3 className="truncate text-sm font-normal text-foreground">
              {project.name}
            </h3>
          )}

          <ProjectSourceIcons accounts={project.accounts} />

          <span className="text-xs text-muted-foreground">
            {project.accounts.length} account{project.accounts.length !== 1 ? "s" : ""}
          </span>
          <span className="text-xs text-muted-foreground">
            {totalMessages} messages
          </span>
          {lastActivity && (
            <span className="text-xs text-muted-foreground">
              Last: {format(new Date(lastActivity), "MMM d")}
            </span>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="rounded-sm p-1 text-muted-foreground transition-colors duration-200 hover:text-foreground"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={() => setMenuOpen(false)}
              />
              <div className="absolute right-0 top-full z-20 mt-1 w-36 border border-border bg-card py-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(true);
                    setEditName(project.name);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-sm text-foreground transition-colors duration-200 hover:bg-muted"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(project.id);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-sm text-destructive transition-colors duration-200 hover:bg-muted"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {expanded && (
        <div className="border-t border-border px-4 py-3">
          <div className="space-y-1.5">
            {project.accounts.map((account) => {
              const categoryConfig = account.category
                ? PROJECT_CATEGORIES[account.category as ProjectCategory]
                : null;
              return (
                <div
                  key={account.id}
                  className="flex items-center gap-2 px-2 py-1 text-sm text-muted-foreground"
                >
                  {account.sourceType === "WHATSAPP" ? (
                    <MessageCircle className="h-3 w-3 shrink-0" />
                  ) : (
                    <Mail className="h-3 w-3 shrink-0" />
                  )}
                  <span className="min-w-0 truncate text-foreground">
                    {account.displayName ||
                      account.domain ||
                      account.phoneNumber ||
                      account.groupJid}
                  </span>
                  {categoryConfig && (
                    <Badge variant={categoryConfig.variant} className="ml-auto">
                      {categoryConfig.label}
                    </Badge>
                  )}
                  <span className="text-xs">{account.messageCount} msgs</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function UnifiedProjectsSection() {
  const { projects, loading, remove, update } = useUnifiedProjects();
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const handleDelete = async () => {
    if (!confirmDelete) return;
    const name = projects.find((p) => p.id === confirmDelete)?.name;
    await remove(confirmDelete);
    toast.success(`Project "${name}" deleted`);
    setConfirmDelete(null);
  };

  const handleRename = async (id: string, name: string) => {
    await update(id, { name });
    toast.success("Project renamed");
  };

  if (loading || projects.length === 0) return null;

  return (
    <div className="space-y-3">
      <SectionHeader>Projects</SectionHeader>
      <div className="space-y-2">
        {projects.map((project) => (
          <ProjectRow
            key={project.id}
            project={project}
            onDelete={(id) => setConfirmDelete(id)}
            onRename={handleRename}
          />
        ))}
      </div>

      <Dialog
        open={!!confirmDelete}
        onOpenChange={(open) => { if (!open) setConfirmDelete(null); }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete project?</DialogTitle>
            <DialogDescription>
              This will unlink all accounts from this project. The discovered accounts
              themselves will not be deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
