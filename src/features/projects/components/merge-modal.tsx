"use client";

import { useState } from "react";
import { Mail, MessageCircle } from "lucide-react";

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

import {
  PROJECT_CATEGORIES,
  type ProjectCategory,
} from "../config/categories";
import type { DiscoveredAccountDTO } from "../hooks/use-projects";

interface MergeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedAccounts: DiscoveredAccountDTO[];
  onCreate: (name: string, accountIds: string[]) => Promise<void>;
}

export function MergeModal({
  open,
  onOpenChange,
  selectedAccounts,
  onCreate,
}: MergeModalProps) {
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  const handleCreate = async () => {
    if (!name.trim() || selectedAccounts.length === 0) return;
    setCreating(true);
    try {
      await onCreate(
        name.trim(),
        selectedAccounts.map((a) => a.id),
      );
      setName("");
      onOpenChange(false);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create Project</DialogTitle>
          <DialogDescription>
            Group {selectedAccounts.length} account{selectedAccounts.length !== 1 ? "s" : ""} into
            a unified project workspace.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">Project name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Acme Corp Deal"
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreate();
              }}
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">
              Linked accounts
            </label>
            <div className="max-h-48 space-y-1 overflow-y-auto">
              {selectedAccounts.map((account) => {
                const categoryConfig = account.category
                  ? PROJECT_CATEGORIES[account.category as ProjectCategory]
                  : null;
                return (
                  <div
                    key={account.id}
                    className="flex items-center gap-2 border border-border bg-card px-3 py-2"
                  >
                    {account.sourceType === "WHATSAPP" ? (
                      <MessageCircle className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span className="min-w-0 truncate text-sm text-foreground">
                      {account.displayName ||
                        account.domain ||
                        account.phoneNumber ||
                        account.groupJid}
                    </span>
                    {categoryConfig && (
                      <Badge variant={categoryConfig.variant} className="ml-auto shrink-0">
                        {categoryConfig.label}
                      </Badge>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            onClick={handleCreate}
            disabled={!name.trim() || creating}
          >
            {creating ? "Creating..." : "Create Project"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
