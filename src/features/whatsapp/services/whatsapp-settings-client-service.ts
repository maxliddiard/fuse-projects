import type { HistorySessionStatus, WhatsAppAccountDTO } from "../types";

export type { HistorySessionStatus, WhatsAppAccountDTO };

export class SessionGoneError extends Error {
  constructor() {
    super("Session no longer exists");
    this.name = "SessionGoneError";
  }
}

export async function startHistoryImport(): Promise<{ accountId: string; status: string }> {
  const response = await fetch("/api/whatsapp/history/start", { method: "POST" });
  if (!response.ok) {
    const data = await response.json();
    throw new Error(data.error || "Failed to start history import");
  }
  return response.json();
}

export async function getHistoryStatus(accountId: string): Promise<HistorySessionStatus> {
  const response = await fetch(`/api/whatsapp/history/status?accountId=${accountId}`);
  if (!response.ok) {
    if (response.status === 404) throw new SessionGoneError();
    const data = await response.json();
    throw new Error(data.error || "Failed to get history status");
  }
  return response.json();
}

export async function stopHistoryImport(accountId: string): Promise<{ success: boolean; messagesImported: number }> {
  const response = await fetch("/api/whatsapp/history/stop", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ accountId }),
  });
  if (!response.ok) {
    const data = await response.json();
    throw new Error(data.error || "Failed to stop history import");
  }
  return response.json();
}

export async function fetchWhatsAppAccounts(): Promise<WhatsAppAccountDTO[]> {
  const response = await fetch("/api/whatsapp/accounts");
  if (!response.ok) {
    return [];
  }
  return response.json();
}

export async function updateWhatsAppAccountPrompt(
  accountId: string,
  categorizationPrompt: string | null,
): Promise<void> {
  const response = await fetch(`/api/whatsapp/accounts/${accountId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ categorizationPrompt }),
  });
  if (!response.ok) {
    throw new Error("Failed to update categorization prompt");
  }
}

export async function disconnectWhatsAppAccount(accountId: string): Promise<void> {
  const response = await fetch(`/api/whatsapp/accounts?id=${accountId}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error("Failed to disconnect WhatsApp account");
  }
}
