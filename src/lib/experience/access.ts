import { getSession, isAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function actor() {
  const session = await getSession();
  const user = session?.user as { id?: string; role?: string; actingAs?: string } | undefined;
  if (!user?.id || user.actingAs) return null;
  const record = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, name: true, email: true, isActive: true, role: true },
  });
  if (!record?.isActive || record.role !== user.role) return null;
  return { ...record, admin: isAdmin(record.role), superadmin: record.role === "superadmin" };
}
