import type { EmailMessage } from "../types";

export const isUnread = (message: EmailMessage) => {
  return message.mailboxes.some((m) => !m.isSeen);
};

export const isFlagged = (message: EmailMessage) => {
  return message.mailboxes.some((m) => m.isFlagged);
};
