import type { Prisma } from "@prisma/client";
import type { gmail_v1 } from "googleapis";

import prisma from "@/lib/prisma/client";
import { EmailAccountRepository } from "@/lib/repositories/email-account-repository";

import { GmailApiService } from "./gmail-api-service";

export class EmailSyncService {
  private client: GmailApiService;
  private accountId: string;
  private syncDays: number;
  private aborted = false;

  constructor(client: GmailApiService, accountId: string, syncDays = 60) {
    this.client = client;
    this.accountId = accountId;
    this.syncDays = syncDays;
  }

  private isAccountGoneError(error: unknown): boolean {
    const code = (error as { code?: string }).code;
    return code === "P2025" || code === "P2003";
  }

  static async fromAccountId(accountId: string) {
    const account = await prisma.emailAccount.findUniqueOrThrow({
      where: { id: accountId },
      select: { user: { select: { historySyncDays: true } } },
    });
    const syncDays = account.user.historySyncDays ?? 60;
    const client = await GmailApiService.fromAccountId(accountId);
    return new EmailSyncService(client, accountId, syncDays);
  }

  async syncLabels() {
    const labels = await this.client.listLabels();

    for (const label of labels) {
      if (!label.id || !label.name) continue;

      const role = this.mapLabelToRole(label.name);

      await prisma.mailbox.upsert({
        where: {
          accountId_path: {
            accountId: this.accountId,
            path: label.id,
          },
        },
        create: {
          accountId: this.accountId,
          role,
          name: label.name,
          path: label.id,
          externalId: label.id,
        },
        update: {
          name: label.name,
          role,
        },
      });
    }
  }

  private mapLabelToRole(labelName: string): string {
    const mapping: Record<string, string> = {
      INBOX: "INBOX",
      SENT: "SENT",
      DRAFT: "DRAFTS",
      DRAFTS: "DRAFTS",
      TRASH: "TRASH",
      SPAM: "SPAM",
      STARRED: "STARRED",
      IMPORTANT: "IMPORTANT",
      ALL: "ALL_MAIL",
    };

    return mapping[labelName.toUpperCase()] || "CUSTOM";
  }

  async syncMessages(
    query?: string,
    maxResults = 500,
    maxPages = 10,
  ) {
    let totalSynced = 0;
    let totalFetched = 0;
    let pageToken: string | undefined;
    let page = 0;

    console.log("[EmailSync] Starting email sync...");

    const initialResponse = await this.client.listMessages(query, 1);
    const estimatedTotal = initialResponse.resultSizeEstimate ?? 0;

    await prisma.emailAccount.update({
      where: { id: this.accountId },
      data: {
        syncStatus: "SYNCING",
        syncedMessages: 0,
        totalMessages: estimatedTotal,
      },
    });

    do {
      page++;
      const response = await this.client.listMessages(
        query,
        maxResults,
        pageToken,
      );

      if (!response.messages) break;

      const messageIds = response.messages.map((m) => m.id!).filter(Boolean);
      console.log(
        `[EmailSync] Page ${page}: fetched ${messageIds.length} message IDs`,
      );

      const DETAIL_BATCH_SIZE = 25;
      for (let i = 0; i < messageIds.length; i += DETAIL_BATCH_SIZE) {
        const chunk = messageIds.slice(i, i + DETAIL_BATCH_SIZE);
        const messages = await this.client.getMessageBatch(chunk);

        for (const msgResponse of messages) {
          if (await this.saveMessage(msgResponse.data)) {
            totalSynced++;
          }
          if (this.aborted) break;
        }
        if (this.aborted) break;
      }

      if (this.aborted) break;

      totalFetched += messageIds.length;
      pageToken = response.nextPageToken ?? undefined;

      try {
        await prisma.emailAccount.update({
          where: { id: this.accountId },
          data: {
            syncedMessages: totalSynced,
            totalMessages: Math.max(estimatedTotal, totalSynced),
          },
        });
      } catch (progressErr) {
        if (this.isAccountGoneError(progressErr)) {
          this.aborted = true;
          break;
        }
        throw progressErr;
      }

      console.log(
        `[EmailSync] Progress: ${totalSynced} synced / ${totalFetched} fetched (est. ${estimatedTotal} total)`,
      );
    } while (pageToken && page < maxPages);

    if (page >= maxPages && pageToken) {
      console.log(`[EmailSync] Reached page cap (${maxPages}), stopping sync`);
    }

    console.log(
      `[EmailSync] Complete: ${totalSynced} synced, ${totalFetched} total fetched`,
    );
    return { synced: totalSynced, total: totalFetched };
  }

  private async saveMessage(gmailMessage: gmail_v1.Schema$Message) {
    if (!gmailMessage.id || !gmailMessage.payload) {
      return false;
    }

    const headers = this.client.parseMessageHeaders(
      gmailMessage.payload.headers || [],
    );
    const body = this.client.extractMessageBody(gmailMessage.payload);
    const attachments = this.client.extractAttachments(gmailMessage.payload);

    const date = headers.date ? new Date(headers.date) : new Date();

    await prisma.$transaction(async (tx) => {
      // Find or create conversation
      let conversation = null;
      if (gmailMessage.threadId) {
        conversation = await tx.emailConversation.upsert({
          where: {
            accountId_externalThread: {
              accountId: this.accountId,
              externalThread: gmailMessage.threadId,
            },
          },
          create: {
            accountId: this.accountId,
            externalThread: gmailMessage.threadId,
            subject: headers.subject || "",
          },
          update: {},
        });
      }

      // Create or update message
      const existingMessage = await tx.emailMessage.findFirst({
        where: {
          accountId: this.accountId,
          externalId: gmailMessage.id,
        },
      });

      const message = existingMessage
        ? await tx.emailMessage.update({
            where: { id: existingMessage.id },
            data: {
              snippet: gmailMessage.snippet,
              hasAttachments: attachments.length > 0,
            },
          })
        : await tx.emailMessage.create({
            data: {
              accountId: this.accountId,
              conversationId: conversation?.id,
              externalId: gmailMessage.id,
              rfc822MessageId: headers["message-id"],
              subject: headers.subject,
              snippet: gmailMessage.snippet,
              fromName: this.extractName(headers.from),
              fromAddress: this.extractEmail(headers.from),
              replyTo: headers["reply-to"],
              date,
              hasAttachments: attachments.length > 0,
            },
          });

      // Save message body
      if (body.text || body.html) {
        await tx.messageBody.upsert({
          where: { messageId: message.id },
          create: {
            messageId: message.id,
            text: body.text,
            html: body.html,
          },
          update: {
            text: body.text,
            html: body.html,
          },
        });
      }

      // Save addresses (inline — no EmailAddress join table)
      await this.saveAddresses(tx, message.id, headers);

      // Save mailbox associations
      if (gmailMessage.labelIds) {
        await this.saveMailboxAssociations(
          tx,
          message.id,
          gmailMessage.labelIds,
        );
      }

      // Save attachments (only for new messages)
      if (!existingMessage) {
        for (const attachment of attachments) {
          await tx.emailAttachment.create({
            data: {
              messageId: message.id,
              filename: attachment.filename,
              mimeType: attachment.mimeType,
              size: attachment.size,
              providerPartId: attachment.attachmentId,
            },
          });
        }
      }
    }).catch((txErr) => {
      if (this.isAccountGoneError(txErr)) {
        this.aborted = true;
        return;
      }
      throw txErr;
    });

    return !this.aborted;
  }

  private extractEmail(address?: string): string | undefined {
    if (!address) return undefined;
    const match = address.match(/<(.+?)>/) || address.match(/([^\s]+@[^\s]+)/);
    return match ? match[1] : address;
  }

  private extractName(address?: string): string | undefined {
    if (!address) return undefined;
    const match = address.match(/^(.+?)\s*</);
    return match ? match[1].replace(/"/g, "").trim() : undefined;
  }

  private async saveAddresses(
    tx: Prisma.TransactionClient,
    messageId: string,
    headers: Record<string, string>,
  ) {
    // Delete existing addresses for this message to avoid duplicates on re-sync
    await tx.messageAddress.deleteMany({ where: { messageId } });

    const addressTypes = ["from", "to", "cc", "bcc", "reply-to"];

    for (const type of addressTypes) {
      const headerValue = headers[type];
      if (!headerValue) continue;

      const addresses = this.parseAddressList(headerValue);

      for (const { email, name } of addresses) {
        await tx.messageAddress.create({
          data: {
            messageId,
            type: this.mapAddressType(type),
            address: email,
            name: name || null,
          },
        });
      }
    }
  }

  private parseAddressList(
    addressStr: string,
  ): Array<{ email: string; name?: string }> {
    const addresses: Array<{ email: string; name?: string }> = [];
    const parts = addressStr.split(",");

    for (const part of parts) {
      const email = this.extractEmail(part.trim());
      const name = this.extractName(part.trim());
      if (email) {
        addresses.push({ email, name });
      }
    }

    return addresses;
  }

  private mapAddressType(type: string): string {
    const mapping: Record<string, string> = {
      from: "FROM",
      to: "TO",
      cc: "CC",
      bcc: "BCC",
      "reply-to": "REPLY_TO",
    };
    return mapping[type.toLowerCase()] || "FROM";
  }

  private async saveMailboxAssociations(
    tx: Prisma.TransactionClient,
    messageId: string,
    labelIds: string[],
  ) {
    for (const labelId of labelIds) {
      const mailbox = await tx.mailbox.findFirst({
        where: {
          accountId: this.accountId,
          externalId: labelId,
        },
      });

      if (mailbox) {
        await tx.messageMailbox.upsert({
          where: {
            messageId_mailboxId: {
              messageId,
              mailboxId: mailbox.id,
            },
          },
          create: {
            messageId,
            mailboxId: mailbox.id,
            isSeen: !labelIds.includes("UNREAD"),
            isFlagged: labelIds.includes("STARRED"),
            isDraft: labelIds.includes("DRAFT"),
          },
          update: {
            isSeen: !labelIds.includes("UNREAD"),
            isFlagged: labelIds.includes("STARRED"),
          },
        });
      }
    }
  }

  async performQuickScan(): Promise<{ scanned: number }> {
    console.log(`[QuickScan] Starting sent-first metadata scan (last ${this.syncDays} days)...`);
    const scanStart = performance.now();

    try {
      await prisma.emailAccount.update({
        where: { id: this.accountId },
        data: { syncStatus: "SYNCING" },
      });

      const sentIds: string[] = [];
      let pageToken: string | undefined;
      let page = 0;

      do {
        page++;
        const response = await this.client.listMessages(
          `in:sent newer_than:${this.syncDays}d`,
          500,
          pageToken,
        );
        if (!response.messages) break;

        const ids = response.messages.map((m) => m.id!).filter(Boolean);
        sentIds.push(...ids);
        pageToken = response.nextPageToken ?? undefined;
        console.log(`[QuickScan] Listed page ${page}: ${ids.length} sent IDs (total: ${sentIds.length})`);
      } while (pageToken);

      const listMs = Math.round(performance.now() - scanStart);
      console.log(`[QuickScan] Listed ${sentIds.length} sent messages in ${listMs}ms`);

      // Batch-fetch metadata for sent messages (headers only, no body)
      let saved = 0;
      const SAVE_BATCH = 100;

      for (let i = 0; i < sentIds.length; i += SAVE_BATCH) {
        const chunk = sentIds.slice(i, i + SAVE_BATCH);
        const metadataResults = await this.client.getMessageMetadataBatch(chunk);

        for (const msgResponse of metadataResults) {
          const msg = msgResponse.data;
          if (!msg.id || !msg.payload?.headers) continue;

          const headers = this.client.parseMessageHeaders(msg.payload.headers);
          const fromAddress = this.extractEmail(headers.from);
          if (!fromAddress) continue;

          const date = headers.date ? new Date(headers.date) : new Date();

          try {
            const existing = await prisma.emailMessage.findFirst({
              where: { accountId: this.accountId, externalId: msg.id },
              select: { id: true },
            });

            if (!existing) {
              const message = await prisma.emailMessage.create({
                data: {
                  accountId: this.accountId,
                  externalId: msg.id,
                  subject: headers.subject,
                  snippet: msg.snippet,
                  fromName: this.extractName(headers.from),
                  fromAddress,
                  date,
                  hasAttachments: false,
                },
              });

              if (headers.to) {
                const toAddresses = this.parseAddressList(headers.to);
                if (toAddresses.length > 0) {
                  await prisma.messageAddress.createMany({
                    data: toAddresses.map(({ email, name }) => ({
                      messageId: message.id,
                      type: "TO",
                      address: email,
                      name: name || null,
                    })),
                  });
                }
              }

              saved++;
            }
          } catch (err) {
            if (this.isAccountGoneError(err)) {
              this.aborted = true;
              break;
            }
          }
        }

        if (this.aborted) break;

        const pct = Math.round(((i + chunk.length) / sentIds.length) * 100);
        console.log(`[QuickScan] Metadata progress: ${i + chunk.length}/${sentIds.length} (${pct}%)`);
      }

      if (!this.aborted) {
        await prisma.emailAccount.update({
          where: { id: this.accountId },
          data: { syncStatus: "SCANNED", lastSyncedAt: new Date() },
        });
      }

      const totalMs = Math.round(performance.now() - scanStart);
      console.log(`[QuickScan] Complete: ${saved} sent messages saved in ${totalMs}ms`);
      return { scanned: saved };
    } catch (error) {
      console.error("[QuickScan] Failed:", error);
      await prisma.emailAccount.update({
        where: { id: this.accountId },
        data: { syncStatus: "FAILED" },
      }).catch(() => {});
      throw error;
    }
  }

  async syncSalesDomains(emailAccountId: string): Promise<number> {
    const salesAccounts = await prisma.discoveredAccount.findMany({
      where: { emailAccountId, category: "SALES" },
      select: { domain: true },
    });

    if (salesAccounts.length === 0) return 0;

    console.log(`[SalesSync] Syncing full content for ${salesAccounts.length} SALES domains`);
    let totalSynced = 0;

    for (const { domain } of salesAccounts) {
      const query = `(from:@${domain} OR to:@${domain}) newer_than:${this.syncDays}d`;
      let pageToken: string | undefined;
      let domainSynced = 0;

      do {
        const response = await this.client.listMessages(query, 100, pageToken);
        if (!response.messages) break;

        const messageIds = response.messages.map((m) => m.id!).filter(Boolean);
        const BATCH_SIZE = 25;

        for (let i = 0; i < messageIds.length; i += BATCH_SIZE) {
          const chunk = messageIds.slice(i, i + BATCH_SIZE);
          const messages = await this.client.getMessageBatch(chunk);

          for (const msgResponse of messages) {
            if (await this.saveMessage(msgResponse.data)) {
              domainSynced++;
            }
            if (this.aborted) break;
          }
          if (this.aborted) break;
        }

        pageToken = response.nextPageToken ?? undefined;
        if (this.aborted) break;
      } while (pageToken);

      totalSynced += domainSynced;
      console.log(`[SalesSync] ${domain}: synced ${domainSynced} full messages`);

      if (this.aborted) break;
    }

    if (!this.aborted) {
      await prisma.emailAccount.update({
        where: { id: this.accountId },
        data: { syncStatus: "IDLE" },
      });
    }

    console.log(`[SalesSync] Complete: ${totalSynced} full messages synced across ${salesAccounts.length} domains`);
    return totalSynced;
  }

  async performInitialSync(maxPages = 10) {
    try {
      await this.syncLabels();
      const result = await this.syncMessages(undefined, 500, maxPages);

      if (this.aborted) {
        console.log(`[EmailSync] Aborted — account ${this.accountId} was deleted`);
        return result;
      }

      await prisma.emailAccount.update({
        where: { id: this.accountId },
        data: {
          syncStatus: "IDLE",
          lastSyncedAt: new Date(),
        },
      });
      return result;
    } catch (error) {
      try {
        await prisma.emailAccount.update({
          where: { id: this.accountId },
          data: { syncStatus: "FAILED" },
        });
      } catch {
        // Account may have been deleted
      }
      throw error;
    }
  }
}
