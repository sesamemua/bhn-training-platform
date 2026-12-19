import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { nativeSource } from "@/lib/social/native-source";
import { z } from "zod";

const author = "urn:li:organization:102677155";
const select = { id: true, status: true, bufferPostId: true, publishError: true, scheduledFor: true } as const;
const intent = z.object({
  action: z.literal("repost"), id: z.string().min(1).max(100),
  expectedVersion: z.number().int().nonnegative(), parent: z.string().max(60),
}).strict();

function respond(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function credential() {
  const { BHN_LINKEDIN_CLIENT_ID: client_id, BHN_LINKEDIN_CLIENT_SECRET: client_secret, BHN_LINKEDIN_REPOST_TOKEN: token } = process.env;
  if (!client_id || !client_secret || !token) return null;
  try {
    const response = await fetch("https://www.linkedin.com/oauth/v2/introspectToken", {
      method: "POST", body: new URLSearchParams({ client_id, client_secret, token }),
      signal: AbortSignal.timeout(6000), redirect: "error", cache: "no-store",
    });
    if (!response.ok) return null;
    const info = await response.json();
    return info.active === true && info.client_id === client_id && info.expires_at > Date.now()/1000 + 30 &&
      info.scope?.split(/[,\s]+/).includes("w_organization_social") ? token : null;
  } catch { return null; }
}

export async function GET() {
  if (!await requireRole("admin").catch(() => null)) return respond({ error: "Forbidden" }, 403);
  return respond({ ready: !!await credential() });
}

export async function POST(req: Request) {
  const session = await requireRole("admin").catch(() => null);
  const actorId = (session?.user as { id?: string } | undefined)?.id;
  if (!actorId || req.headers.get("origin") !== "https://portal.biohubnet.ca") return respond({ error: "Forbidden" }, 403);
  const input = intent.safeParse(await req.json().catch(() => null));
  if (!input.success) return respond({ error: "Invalid repost request." }, 400);
  const { id, expectedVersion, parent } = input.data;
  const post = await prisma.socialPost.findUnique({ where: { id } });
  const source = post && nativeSource(post.body);
  const spec = post?.assetSpec as { photos?: unknown; photoBrief?: unknown; sourceUrl?: string } | null;
  if (!post || post.stream !== "linkedin" || !source || source.parent !== parent ||
      post.status !== "approved" || !post.approvedAt || !post.approvedById || post.editVersion !== expectedVersion ||
      post.bufferPostId || post.publishedAt || post.assetUrl || spec?.photoBrief ||
      (spec?.photos != null && !(Array.isArray(spec.photos) && !spec.photos.length)) ||
      (spec?.sourceUrl && nativeSource("Check\nOriginal LinkedIn post: " + spec.sourceUrl)?.parent !== parent))
    return respond({ error: "Review the latest text, original post and approval before reposting." }, 409);

  const token = await credential();
  if (!token) return respond({ error: "Connect LinkedIn with Page publishing permission first." }, 503);
  const claimed = await prisma.socialPost.updateMany({
    where: { id, status: "approved", updatedAt: post.updatedAt, approvedAt: post.approvedAt, approvedById: post.approvedById,
      editVersion: expectedVersion, body: post.body, bufferPostId: null, assetUrl: null, publishedAt: null },
    data: { status: "publishing", publishError: "Native repost unconfirmed. Check BioHubNet on LinkedIn before retrying." },
  });
  if (!claimed.count) return respond({ error: "Post changed or already sending. Refresh first." }, 409);

  // Never retry an ambiguous write or fall back to a new Buffer post.
  let remote: Response | undefined;
  try {
    remote = await fetch("https://api.linkedin.com/rest/posts", {
      method: "POST", signal: AbortSignal.timeout(15000), redirect: "error", cache: "no-store",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json",
        "X-Restli-Protocol-Version": "2.0.0", "LinkedIn-Version": "202611" },
      body: JSON.stringify({ author, commentary: source.caption.replace(/[\\|{}@[\]()<>#*~_]/g, "\\$&"),
        visibility: "PUBLIC", lifecycleState: "PUBLISHED", reshareContext: { parent },
        distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] } }),
    });
  } catch { /* Delivery unknown; retain the claim. */ }
  const urn = remote?.headers.get("x-restli-id") ?? "";
  const sent = remote?.status === 201 && /^urn:li:(?:share|ugcPost):\d+$/.test(urn);
  const rejected = remote && [400,401,403,404,422,429].includes(remote.status);
  const error = sent ? null : rejected ? "LinkedIn declined the repost. Check Page access and whether the original allows reposts."
    : "Delivery unconfirmed. Check BioHubNet on LinkedIn before retrying.";
  const status = sent ? "published" : rejected ? "approved" : "publishing";
  const saved = await prisma.$transaction(async tx => {
    const result = await tx.socialPost.update({ where: { id, status: "publishing", editVersion: expectedVersion },
      data: { status, publishError: error, ...(sent ? { publishedAt: new Date() } : {}) }, select });
    await tx.auditLog.create({ data: { actorId, action: "social.post.repost", targetType: "socialPost", targetId: id,
      detail: JSON.stringify({ author, parent, expectedVersion, status, http: remote?.status, urn: sent ? urn : undefined }) } });
    return result;
  });
  return respond({ post: saved, error }, sent ? 200 : 502);
}
