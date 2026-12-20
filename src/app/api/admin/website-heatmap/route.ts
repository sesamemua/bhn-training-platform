import { readFile } from "node:fs/promises";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { layoutOf,layoutSchema,summary } from "@/lib/metrics/website-heatmap";
import { z } from "zod";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store",Vary:"Cookie","Cross-Origin-Resource-Policy":"same-origin"};
const query=layoutSchema.extend({days:z.enum(["1","7","14","30"]),image:z.literal("1").optional()}).strict();
export async function GET(req:Request){
  const fail=(status:number)=>Response.json({state:"error"},{status,headers});
  const session=await requireRole("admin").catch(()=>null);
  const user=session?.user as {role?:string;realRole?:string;actingAs?:string;id?:string}|undefined;
  if(!user?.id||user.actingAs||!["admin","superadmin"].includes(user.role??"")||user.realRole!==user.role)return fail(403);
  try{
    const staff=await prisma.user.findUnique({where:{id:user.id},select:{role:true,isActive:true}});
    if(!staff?.isActive||staff.role!==user.role)return fail(403);
    const params=new URL(req.url).searchParams;
    const parsed=query.safeParse(Object.fromEntries(params));
    if(!parsed.success||params.size!==Object.keys(parsed.data).length)return fail(400);
    if(process.env.BHN_HEATMAP_ENABLED!=="1")return Response.json({state:"off"},{headers});
    const layout=layoutOf(parsed.data);
    const result=await summary(prisma,layout,Number(parsed.data.days));
    if(!parsed.data.image)return Response.json(result,{headers});
    if(result.state!=="ready")return fail(404);
    const bytes=await readFile(process.cwd()+"/src/lib/metrics/website-snapshots/"+layout.key+".jpg");
    return new Response(new Uint8Array(bytes),{headers:{...headers,"Content-Type":"image/jpeg"}});
  }catch{return fail(503)}
}
