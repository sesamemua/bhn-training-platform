import { CalendarDays } from "lucide-react";
import { useRef, type InputHTMLAttributes } from "react";
import { Input } from "@/components/ui/Field";
import { dateBounds } from "@/lib/calendar-input";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string; value: string; start?: string; onDate: (date: string) => void;
};

// Keep ISO values in drafts and signatures regardless of browser locale.
export function PlacementDate({ label, value, start, onDate, ...props }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const from = Date.parse(start ?? "");
  const min = Number.isFinite(from) && start?.length === 10 && start < "9999-12-31"
    ? new Date(from + 86400000).toISOString().slice(0, 10) : undefined;
  return <div className="relative">
    <Input {...props} className="scroll-mt-24 pr-12" inputMode="numeric" placeholder="YYYY/MM/DD"
      value={value.replaceAll("-", "/")} onChange={e => {
        const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
        onDate(digits.replace(/^(\d{4})(\d)/, "$1-$2").replace(/^(\d{4}-\d{2})(\d)/, "$1-$2"));
      }} />
    <input ref={picker} type="date" {...dateBounds} min={min} disabled={props.disabled}
      value={value.length === 10 ? value : ""} onChange={e => onDate(e.target.value)}
      className="pointer-events-none absolute bottom-0 right-0 size-px opacity-0" tabIndex={-1}
      aria-label={label + " calendar"} />
    <button type="button" disabled={props.disabled} aria-label={"Choose " + label} title={"Choose " + label}
      className="absolute inset-y-0 right-0 px-3" onClick={() => {
        if (picker.current?.showPicker) picker.current.showPicker();
        else picker.current?.click();
      }}><CalendarDays size={17} /></button>
  </div>;
}
