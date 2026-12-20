import { z } from "zod";

const count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const storageSample=z.object({
  v:z.literal(1), sampledAt:count.positive(), totalBytes:count.positive(), usedBytes:count, availableBytes:count,
  totalInodes:count.positive(), freeInodes:count, backwpupBytes:count.nullable(), rollbackBytes:count.nullable(),
  otherBackupBytes:count.nullable(), archiveCount:count.nullable(), newestArchiveBytes:count.nullable(), newestArchiveAt:count.nullable()
}).strict().refine(s=>s.usedBytes+s.availableBytes>0 && s.usedBytes+s.availableBytes<=s.totalBytes && s.freeInodes<=s.totalInodes);
export type Sample=z.infer<typeof storageSample>;
export const GiB=1024**3;

export function assessStorage(sample:Sample,now:number){
  const used=Math.ceil(100*sample.usedBytes/(sample.usedBytes+sample.availableBytes));
  const inodes=Math.ceil(100*(sample.totalInodes-sample.freeInodes)/sample.totalInodes);
  const fit=sample.newestArchiveBytes?Math.floor(sample.availableBytes/sample.newestArchiveBytes):null;
  const reasons:string[]=[];
  if(used>=80) reasons.push("Disk use ≥80%");
  if(sample.availableBytes<12*GiB) reasons.push("Less than 12 GiB free");
  if(inodes>=85) reasons.push("Inode use ≥85%");
  if(fit!==null && fit<=3) reasons.push("Limited backup space");
  const stale=now-sample.sampledAt*1000>900000 || sample.sampledAt*1000>now+60000;
  const level=used>=90||sample.availableBytes<6*GiB||inodes>=95?"Critical":reasons.length?"Warning":stale?"Stale":"Healthy";
  return {used,inodes,fit,level,stale,reasons};
}
