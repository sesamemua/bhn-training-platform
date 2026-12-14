import Link from "next/link";
import { redirect } from "next/navigation";
import { deniedRedirect } from "@/lib/auth";
import { actor } from "@/lib/experience/access";
import { adminPath } from "@/lib/experience/applications";
import { ExperienceSandbox } from "@/components/experience/ExperienceSandbox";

export const dynamic = "force-dynamic";
export default async function ExperienceTest() {
  const user = await actor();
  if (!user?.admin) redirect(await deniedRedirect("/admin/workspace/knowledge-exchange/test"));
  return (
    <>
      <Link className="mx-5 inline-block text-sm text-brand-700 underline" href={adminPath}>
        Exit test and return to staff dashboard
      </Link>
      <ExperienceSandbox />
    </>
  );
}
