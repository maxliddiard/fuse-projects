import { NextRequest, NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/features/auth/server";
import prisma from "@/lib/prisma/client";

async function getOwnedProject(projectId: string, userId: string) {
  return prisma.project.findFirst({
    where: { id: projectId, userId },
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthenticatedUser();
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  const project = await getOwnedProject(id, auth.user.id);
  if (!project) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await request.json();
  const { name, description, addAccountIds, removeAccountIds } = body as {
    name?: string;
    description?: string;
    addAccountIds?: string[];
    removeAccountIds?: string[];
  };

  if (name !== undefined || description !== undefined) {
    await prisma.project.update({
      where: { id },
      data: {
        ...(name !== undefined && { name: name.trim() }),
        ...(description !== undefined && { description: description?.trim() || null }),
      },
    });
  }

  if (addAccountIds && addAccountIds.length > 0) {
    const accounts = await prisma.discoveredAccount.findMany({
      where: { id: { in: addAccountIds } },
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
        data: { projectId: id },
      });
    }
  }

  if (removeAccountIds && removeAccountIds.length > 0) {
    await prisma.discoveredAccount.updateMany({
      where: {
        id: { in: removeAccountIds },
        projectId: id,
      },
      data: { projectId: null },
    });
  }

  const updated = await prisma.project.findUnique({
    where: { id },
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

  return NextResponse.json(updated);
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthenticatedUser();
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  const project = await getOwnedProject(id, auth.user.id);
  if (!project) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await prisma.discoveredAccount.updateMany({
    where: { projectId: id },
    data: { projectId: null },
  });

  await prisma.project.delete({ where: { id } });

  return NextResponse.json({ deleted: true });
}
