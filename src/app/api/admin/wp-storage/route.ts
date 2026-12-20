import {requireRole} from "@/lib/auth";
import {prisma} from "@/lib/prisma";
import {readStorage} from "@/lib/metrics/wp-storage-source";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function GET(){
  const headers={"Cache-Control":"private, no-store",Vary:"Cookie","Cross-Origin-Resource-Policy":"same-origin"};
  const denied=()=>Response.json({error:"Forbidden"},{status:403,headers});
  const session=await requireRole("admin").catch(()=>null);
  const user=session?.user as {role?:string;realRole?:string;actingAs?:string;id?:string}|undefined;
  if(!user?.id||user.actingAs||user.role!==user.realRole||!["admin","superadmin"].includes(user.role??""))return denied();
  try{
    const staff=await prisma.user.findUnique({where:{id:user.id},select:{role:true,isActive:true}});
    if(!staff?.isActive||staff.role!==user.role)return denied();
    return Response.json(await readStorage(),{headers});
  }catch{return Response.json({error:"Storage check unavailable"},{status:503,headers})}
}
