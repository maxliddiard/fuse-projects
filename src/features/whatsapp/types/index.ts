export interface WhatsAppAccountDTO {
  id: string;
  phoneNumber: string;
  displayName: string | null;
  status: string;
  historySyncStatus: string;
  categorizationPrompt: string | null;
  createdAt: string;
}

export interface HistorySessionStatus {
  accountId: string;
  status: "idle" | "waiting_qr" | "connected" | "syncing" | "completed" | "failed";
  qrCode: string | null;
  messagesImported: number;
  error: string | null;
}
