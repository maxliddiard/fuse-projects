import { NextRequest, NextResponse } from "next/server";

import { getAuthenticatedUser } from "@/features/auth/server";
import prisma from "@/lib/prisma/client";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getAuthenticatedUser();
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;
  const body = await request.json();
  const dismiss = Boolean(body.dismiss);

  const account = await prisma.discoveredAccount.findUnique({
    where: { id },
    include: { emailAccount: true, whatsAppAccount: true },
  });

  if (!account) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const ownerId =
    account.emailAccount?.userId ?? account.whatsAppAccount?.userId;
  if (ownerId !== auth.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const updated = await prisma.discoveredAccount.update({
    where: { id },
    data: { dismissedAt: dismiss ? new Date() : null },
  });

  return NextResponse.json(updated);
}
