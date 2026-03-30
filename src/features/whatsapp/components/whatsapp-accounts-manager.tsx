"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CategorizationPromptEditor } from "@/components/ui/categorization-prompt-editor";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { SyncDaysPicker } from "@/components/ui/sync-days-picker";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DEFAULT_WHATSAPP_CATEGORIZATION_PROMPT } from "@/features/pipeline/constants";

import { useWhatsAppAccounts } from "../hooks/use-whatsapp-accounts";
import {
  disconnectWhatsAppAccount,
  updateWhatsAppAccountPrompt,
} from "../services/whatsapp-settings-client-service";
import type { WhatsAppAccountDTO } from "../types";

import { HistoryImportStep } from "./history-import-step";

export function WhatsAppAccountsManager() {
  const { accounts, loading, removeAccount, refetch } = useWhatsAppAccounts();
  const [disconnectTarget, setDisconnectTarget] = useState<WhatsAppAccountDTO | null>(null);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);

  const handleDisconnect = () => {
    if (!disconnectTarget) return;
    setDisconnecting(disconnectTarget.id);
    disconnectWhatsAppAccount(disconnectTarget.id)
      .then(() => {
        removeAccount(disconnectTarget.id);
        toast.success(`${disconnectTarget.phoneNumber} has been disconnected.`);
      })
      .catch(() => {
        toast.error("Failed to disconnect the WhatsApp account.");
      })
      .finally(() => {
        setDisconnecting(null);
        setDisconnectTarget(null);
      });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <HistoryImportStep onComplete={() => refetch()} />
        <SyncDaysPicker />
      </div>

      {accounts.map((account) => (
        <CategorizationPromptEditor
          key={account.id}
          accountId={account.id}
          currentPrompt={account.categorizationPrompt}
          defaultPrompt={DEFAULT_WHATSAPP_CATEGORIZATION_PROMPT}
          onSave={async (id, p) => {
            await updateWhatsAppAccountPrompt(id, p);
          }}
          label="Customize how AI categorizes your conversations"
        />
      ))}

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <LoadingSpinner />
        </div>
      ) : accounts.length === 0 ? (
        <div className="py-4 text-center text-sm text-muted-foreground">
          No WhatsApp accounts connected yet.
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Phone Number</TableHead>
              <TableHead>Display Name</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>History</TableHead>
              <TableHead>Connected</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts.map((account) => (
              <TableRow key={account.id}>
                <TableCell className="font-medium">
                  {account.phoneNumber}
                </TableCell>
                <TableCell>{account.displayName || "-"}</TableCell>
                <TableCell>
                  <Badge
                    variant={account.status === "ACTIVE" ? "default" : "secondary"}
                  >
                    {account.status}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge
                    variant={account.historySyncStatus === "COMPLETED" ? "default" : "outline"}
                  >
                    {account.historySyncStatus}
                  </Badge>
                </TableCell>
                <TableCell>
                  {new Date(account.createdAt).toLocaleDateString()}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={disconnecting === account.id}
                    onClick={() => setDisconnectTarget(account)}
                  >
                    {disconnecting === account.id ? (
                      <LoadingSpinner size="sm" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <AlertDialog
        open={!!disconnectTarget}
        onOpenChange={(open) => {
          if (!open) setDisconnectTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect WhatsApp account?</AlertDialogTitle>
            <AlertDialogDescription>
              This will disconnect{" "}
              <strong>{disconnectTarget?.phoneNumber}</strong> from your
              account. You will no longer receive WhatsApp messages from this
              number.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDisconnect}>
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
