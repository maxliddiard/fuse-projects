import type { WAMessage, Chat, Contact } from "@whiskeysockets/baileys";
import prisma from "@/lib/prisma/client";

export class HistorySyncService {
  private messagesImported = 0;
  private messagesSkipped = 0;
  private cutoffMs: number;

  private chatPhoneMap = new Map<string, string>();
  private chatNameMap = new Map<string, string>();
  private phoneNameMap = new Map<string, string>();

  constructor(syncDays = 90) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - syncDays);
    this.cutoffMs = cutoff.getTime();
  }

  get progress() {
    return this.messagesImported;
  }

  private phoneFromJid(jid: string) {
    return jid.split("@")[0].split(":")[0];
  }

  private normalizeJid(jid: string) {
    const [userPart, server] = jid.split("@");
    const baseUser = userPart.split(":")[0];
    return server ? `${baseUser}@${server}` : baseUser;
  }

  private isPhoneJid(jid: string) {
    return jid.includes("@s.whatsapp.net") || jid.includes("@c.us");
  }

  storeLidMapping(lid: string, pn: string) {
    const lidKey = this.normalizeJid(lid);
    const phone = this.phoneFromJid(pn);
    if (phone) {
      this.chatPhoneMap.set(lidKey, phone);
      const name = this.chatNameMap.get(lidKey);
      if (name && !this.phoneNameMap.has(phone)) {
        this.phoneNameMap.set(phone, name);
      }
    }
  }

  async backfillMissingNames(accountId: string): Promise<number> {
    let updated = 0;

    for (const [phone, name] of this.phoneNameMap) {
      const result = await prisma.whatsAppMessage.updateMany({
        where: {
          accountId,
          fromPhone: phone,
          direction: "INBOUND",
          groupJid: null,
          fromName: null,
        },
        data: { fromName: name },
      });
      updated += result.count;
    }

    const phonesWithPartialNames = await prisma.$queryRawUnsafe<{ phone: string; name: string }[]>(
      `SELECT m1.fromPhone as phone, m2.fromName as name
       FROM WhatsAppMessage m1
       JOIN (
         SELECT fromPhone, fromName
         FROM WhatsAppMessage
         WHERE accountId = ? AND direction = 'INBOUND' AND groupJid IS NULL AND fromName IS NOT NULL
         GROUP BY fromPhone
       ) m2 ON m1.fromPhone = m2.fromPhone
       WHERE m1.accountId = ? AND m1.direction = 'INBOUND' AND m1.groupJid IS NULL AND m1.fromName IS NULL
       GROUP BY m1.fromPhone`,
      accountId,
      accountId,
    );

    for (const { phone, name } of phonesWithPartialNames) {
      const result = await prisma.whatsAppMessage.updateMany({
        where: {
          accountId,
          fromPhone: phone,
          direction: "INBOUND",
          groupJid: null,
          fromName: null,
        },
        data: { fromName: name },
      });
      updated += result.count;
    }

    console.log(`[HistorySync] Backfilled ${updated} messages with contact names`);
    return updated;
  }

  async processHistoryBatch(
    accountId: string,
    ownPhone: string,
    messages: WAMessage[],
    chats: Chat[],
    contacts?: Contact[],
  ): Promise<number> {
    let stored = 0;

    for (const chat of chats) {
      const chatKey = this.normalizeJid(chat.id);
      const pnJid = (chat as Record<string, unknown>).pnJid as string | undefined;
      if (pnJid) {
        this.chatPhoneMap.set(chatKey, this.phoneFromJid(pnJid));
      } else if (this.isPhoneJid(chat.id)) {
        this.chatPhoneMap.set(chatKey, this.phoneFromJid(chat.id));
      }

      if (chat.name && !this.chatNameMap.has(chatKey)) {
        this.chatNameMap.set(chatKey, chat.name);
      }
    }

    if (contacts) {
      for (const contact of contacts) {
        const contactKey = contact.id ? this.normalizeJid(contact.id) : null;

        if (contact.phoneNumber && contactKey && !this.chatPhoneMap.has(contactKey)) {
          this.chatPhoneMap.set(contactKey, this.phoneFromJid(contact.phoneNumber));
        }

        const displayName = contact.name || contact.notify || contact.verifiedName;
        if (displayName && contactKey && !this.chatNameMap.has(contactKey)) {
          this.chatNameMap.set(contactKey, displayName);
        }

        if (displayName && contact.phoneNumber) {
          const phone = this.phoneFromJid(contact.phoneNumber);
          if (phone && !this.phoneNameMap.has(phone)) {
            this.phoneNameMap.set(phone, displayName);
          }
        }
      }
    }

    for (const [jid, name] of this.chatNameMap) {
      const phone = this.chatPhoneMap.get(jid);
      if (phone && !this.phoneNameMap.has(phone)) {
        this.phoneNameMap.set(phone, name);
      }
    }

    console.log(`[HistorySync] Phone map: ${this.chatPhoneMap.size}, JID names: ${this.chatNameMap.size}, phone names: ${this.phoneNameMap.size}`);

    for (const waMsg of messages) {
      try {
        const key = waMsg.key;
        if (!key?.remoteJid || !key.id) continue;

        const remoteJidAlt = (key as Record<string, unknown>).remoteJidAlt as string | undefined;
        if (remoteJidAlt && this.isPhoneJid(remoteJidAlt) && !this.isPhoneJid(key.remoteJid)) {
          this.storeLidMapping(key.remoteJid, remoteJidAlt);
        }

        const msgTimestamp = waMsg.messageTimestamp
          ? (typeof waMsg.messageTimestamp === "number" ? waMsg.messageTimestamp * 1000 : Number(waMsg.messageTimestamp) * 1000)
          : Date.now();

        if (msgTimestamp < this.cutoffMs) {
          this.messagesSkipped++;
          continue;
        }

        const chatJid = key.remoteJid;
        const chatKey = this.normalizeJid(chatJid);
        const isGroup = chatJid.endsWith("@g.us");
        const isFromMe = key.fromMe ?? false;

        let fromPhone: string;
        let toPhone: string;
        let direction: string;
        let contactPhone: string | null = null;

        if (isGroup) {
          fromPhone = isFromMe ? ownPhone : this.phoneFromJid(key.participant || chatJid);
          toPhone = this.phoneFromJid(chatJid);
          direction = isFromMe ? "OUTBOUND" : "INBOUND";

          await prisma.whatsAppGroup.upsert({
            where: { accountId_jid: { accountId, jid: chatJid } },
            create: {
              accountId,
              jid: chatJid,
              name: this.chatNameMap.get(chatKey) || null,
            },
            update: {
              name: this.chatNameMap.get(chatKey) || undefined,
            },
          });
        } else {
          contactPhone = this.chatPhoneMap.get(chatKey) || this.phoneFromJid(chatJid);
          fromPhone = isFromMe ? ownPhone : contactPhone;
          toPhone = isFromMe ? contactPhone : ownPhone;
          direction = isFromMe ? "OUTBOUND" : "INBOUND";
        }

        const resolvedName = isFromMe
          ? null
          : (this.chatNameMap.get(chatKey) || (contactPhone && this.phoneNameMap.get(contactPhone)) || waMsg.pushName || null);

        const existing = await prisma.whatsAppMessage.findUnique({
          where: { externalId: key.id },
          select: { id: true },
        });
        if (existing) continue;

        const msg = waMsg.message;
        let messageType = "text";
        let textBody: string | null = null;
        let caption: string | null = null;

        if (msg) {
          if (msg.conversation) {
            textBody = msg.conversation;
          } else if (msg.extendedTextMessage?.text) {
            textBody = msg.extendedTextMessage.text;
          } else if (msg.imageMessage) {
            messageType = "image";
            caption = msg.imageMessage.caption || null;
          } else if (msg.videoMessage) {
            messageType = "video";
            caption = msg.videoMessage.caption || null;
          } else if (msg.audioMessage) {
            messageType = "audio";
          } else if (msg.documentMessage) {
            messageType = "document";
            caption = msg.documentMessage.fileName || null;
          } else if (msg.stickerMessage) {
            messageType = "sticker";
          } else if (msg.contactMessage) {
            messageType = "contacts";
          } else if (msg.locationMessage) {
            messageType = "location";
          }
        }

        const timestamp = waMsg.messageTimestamp
          ? new Date(
              typeof waMsg.messageTimestamp === "number"
                ? waMsg.messageTimestamp * 1000
                : Number(waMsg.messageTimestamp) * 1000,
            )
          : new Date();

        await prisma.whatsAppMessage.create({
          data: {
            accountId,
            externalId: key.id,
            fromPhone,
            toPhone,
            fromName: resolvedName,
            groupJid: isGroup ? chatJid : null,
            groupName: isGroup ? (this.chatNameMap.get(chatKey) || null) : null,
            direction,
            messageType,
            textBody,
            caption,
            source: "HISTORY_IMPORT",
            timestamp,
            status: "delivered",
          },
        });

        stored++;
        this.messagesImported++;
      } catch (error) {
        const code = (error as { code?: string })?.code;
        if (code === "P2002") continue;
        console.error("[HistorySync] Failed to store message:", error);
      }
    }

    return stored;
  }
}
