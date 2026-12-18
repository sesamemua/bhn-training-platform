"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileDown } from "lucide-react";
import { LaunchSwitch } from "@/components/ui/LaunchSwitch";
import { adminPath } from "@/lib/experience/applications";

// Per-application staff actions: the whole application as one PDF, and the same protected
// delete switch as VentureConnect (open the cover, then a countdown you can abort).
export function ApplicationActions({
  id,
  name,
  deleteAction,
  onDeleted,
  leave = false,
}: {
  id: string;
  name: string;
  deleteAction: (id: string) => Promise<string>;
  onDeleted?: () => void;
  leave?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-2">
      <a
        href={"/api/experience-applications/package/" + encodeURIComponent(id)}
        className="inline-flex items-center gap-1 border-b border-brand-700 text-xs font-semibold text-brand-700 hover:text-brand-900"
        title={"Download " + name + "'s application as one PDF"}
      >
        <FileDown size={14} aria-hidden /> PDF
      </a>
      <LaunchSwitch
        label="DELETE"
        ariaLabel={"Delete " + name + "'s application. Protected switch with a 10-second countdown"}
        onFire={async () => {
          setError("");
          const problem = await deleteAction(id).catch(() => "Delete failed. Try again.");
          if (problem) return setError(problem);
          onDeleted?.();
          if (leave) router.push(adminPath);
          else router.refresh();
        }}
      />
      {error && (
        <span role="alert" className="basis-full text-right text-[10px] font-medium text-rose-600">
          {error}
        </span>
      )}
    </span>
  );
}
