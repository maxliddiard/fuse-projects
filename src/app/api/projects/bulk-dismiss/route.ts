import { NextRequest, NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/features/auth/server";
import prisma from "@/lib/prisma/client";

export async function PATCH(request: NextRequest) {
  const auth = await getAuthenticatedUser();
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await request.json();
  const ids: string[] = body.ids;
  const dismiss = Boolean(body.dismiss);

  if (!Array.isArray(ids) || ids.length === 0) {
    return NextResponse.json(
      { error: "ids must be a non-empty array" },
      { status: 400 },
    );
  }

  const accounts = await prisma.discoveredAccount.findMany({
    where: { id: { in: ids } },
    include: { emailAccount: true, whatsAppAccount: true },
  });

  const ownedIds = accounts
    .filter((a) => {
      const ownerId = a.emailAccount?.userId ?? a.whatsAppAccount?.userId;
      return ownerId === auth.user.id;
    })
    .map((a) => a.id);

  if (ownedIds.length === 0) {
    return NextResponse.json(
      { error: "No matching accounts found" },
      { status: 404 },
    );
  }

  await prisma.discoveredAccount.updateMany({
    where: { id: { in: ownedIds } },
    data: { dismissedAt: dismiss ? new Date() : null },
  });

  return NextResponse.json({ updated: ownedIds.length });
}
