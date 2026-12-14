import { actor } from "@/lib/experience/access";
import { accessibleDocument } from "@/lib/experience/store";

export async function GET(_: Request, context: { params: Promise<{ id: string; slot: string }> }) {
  const user = await actor();
  if (!user) return new Response(null, { status: 401 });
  const { id, slot } = await context.params;
  if (!/^[a-zA-Z]+$/.test(slot)) return new Response(null, { status: 404 });
  const file = await accessibleDocument(id, slot, user.id, user.admin);
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.content), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="' + slot + '.pdf"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}
