import { NextRequest, NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/features/auth/server";
import prisma from "@/lib/prisma/client";

export async function GET() {
  const auth = await getAuthenticatedUser();
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const projects = await prisma.project.findMany({
    where: { userId: auth.user.id, status: "ACTIVE" },
    include: {
      accounts: {
        select: {
          id: true,
          sourceType: true,
          domain: true,
          phoneNumber: true,
          groupJid: true,
          displayName: true,
          messageCount: true,
          lastSeenAt: true,
          category: true,
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json(projects);
}

export async function POST(request: NextRequest) {
  const auth = await getAuthenticatedUser();
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await request.json();
  const { name, description, accountIds } = body as {
    name: string;
    description?: string;
    accountIds?: string[];
  };

  if (!name?.trim()) {
    return NextResponse.json(
      { error: "Project name is required" },
      { status: 400 },
    );
  }

  const project = await prisma.project.create({
    data: {
      userId: auth.user.id,
      name: name.trim(),
      description: description?.trim() || null,
    },
  });

  if (accountIds && accountIds.length > 0) {
    const accounts = await prisma.discoveredAccount.findMany({
      where: { id: { in: accountIds } },
      include: { emailAccount: true, whatsAppAccount: true },
    });

    const ownedIds = accounts
      .filter((a) => {
        const ownerId = a.emailAccount?.userId ?? a.whatsAppAccount?.userId;
        return ownerId === auth.user.id;
      })
      .map((a) => a.id);

    if (ownedIds.length > 0) {
      await prisma.discoveredAccount.updateMany({
        where: { id: { in: ownedIds } },
        data: { projectId: project.id },
      });
    }
  }

  const full = await prisma.project.findUnique({
    where: { id: project.id },
    include: {
      accounts: {
        select: {
          id: true,
          sourceType: true,
          domain: true,
          phoneNumber: true,
          groupJid: true,
          displayName: true,
          messageCount: true,
          lastSeenAt: true,
          category: true,
        },
      },
    },
  });

  return NextResponse.json(full, { status: 201 });
}
