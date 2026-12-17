import { z } from "zod";
import { listingUrl, maxListing } from "./listing";
import { INSTITUTIONS } from "@/lib/equip/institutions";
import {
  amounts,
  documents,
  sections,
  wordsIn,
  includesMobility,
  internationalHold,
  holdText,
  type Answers,
  type Stream,
} from "./applications";

export function nights(a: Answers) {
  return (Date.parse(a.checkOut) - Date.parse(a.checkIn)) / 86400000;
}

export function cleanAnswers(s: Stream, raw: Answers, expansion: boolean): Answers {
  return Object.fromEntries(
    sections(s, raw, expansion)
      .flatMap((group) => group.fields)
      .map(({ id }) => [id, raw[id]?.trim() ?? ""]),
  );
}

function monthEnd(start: string, count: number) {
  const date = new Date(start);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + count, 1);
  const limit = new Date(date);
  limit.setUTCMonth(limit.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, limit.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

export function emailIssue(value: string) {
  if (!value.trim()) return "Enter an email address.";
  return z.email().max(254).safeParse(value.trim()).success ? "" : "Enter a valid email address, for example name@example.org.";
}

export function errorsFor(s: Stream, raw: Answers, files: string[], expansion: boolean, attested = false) {
  const a = cleanAnswers(s, raw, expansion);
  const errors: Answers = {};
  for (const { fields } of sections(s, a, expansion)) {
    for (const f of fields) {
      const v = a[f.id];
      if (!v) {
        if (!f.optional) errors[f.id] = "Required.";
        continue;
      }
      if (f.type === "url") {
        if (v.length > maxListing) errors[f.id] = "Use the listing's Share link (maximum 12,000 characters).";
        else if (!listingUrl.safeParse(v).success) errors[f.id] = "Enter the full http:// or https:// listing URL.";
        continue;
      }
      if (v.length > (f.type === "textarea" ? 12000 : 500)) errors[f.id] = "Please shorten this answer.";
      if (f.type === "check" && v !== "yes") errors[f.id] = "Confirm this statement.";
      if (f.options && !f.options.includes(v)) errors[f.id] = "Choose a listed option.";
      if (f.words && wordsIn(v) > f.words) errors[f.id] = "Maximum " + f.words + " words.";
      if (f.type === "email" && emailIssue(v)) errors[f.id] = emailIssue(v);
      if (f.type === "date" && !z.iso.date().safeParse(v).success) errors[f.id] = "Check the date.";
      if (f.type === "number" && !/^[1-9]\d{0,7}$/.test(v)) errors[f.id] = "Use a positive whole number.";
      if (f.type === "money" && !/^\d{1,8}(\.\d{1,2})?$/.test(v))
        errors[f.id] = "Enter a non-negative CAD amount.";
    }
  }
  if (!errors.start && !errors.end) {
    if (a.start >= a.end) errors.end = "End after the start date.";
    else if (s === "short-term" && a.end > monthEnd(a.start, 1))
      errors.end = "Choose a placement of up to one month.";
    else if (s !== "short-term" && !errors.months && Number(a.months) < 1200) {
      const end = monthEnd(a.start, Number(a.months));
      if (s === "long-term" && a.end !== end && Date.parse(a.end) + 86400000 !== Date.parse(end))
        errors.end = "Match the selected duration.";
      if (s === "mobility" && Number(a.months) > 1 && a.end <= monthEnd(a.start, Number(a.months) - 1))
        errors.end = "Check the duration against the placement dates.";
    }
    if (s === "mobility" && Number(a.months) >= 1200) errors.months = "Check the placement duration.";
  }
  if (s !== "mobility") {
    const norm = (name: string) => name.toLowerCase().replace(/[^\p{L}\d]/gu, "");
    const home = INSTITUTIONS.find((i) => i.name === a.home);
    if (home && [home.name, home.shortName, home.slug].some((n) => n && norm(n) === norm(a.host)))
      errors.host = "Choose a different institution.";
    if (internationalHold(s, a, attested)) errors.destination = holdText;
  }
  if (s === "long-term") {
    const keywords = a.keywords.split(/[,;\n]/).filter((k) => k.trim());
    if (keywords.length < 1 || keywords.length > 5) errors.keywords = "Enter one to five keywords.";
    const used = new Set([a.email, a.homeEmail, a.hostEmail].map((v) => v.toLowerCase()));
    for (const n of [1, 2, 3]) {
      const key = "reviewEmail" + n;
      const email = a[key].toLowerCase();
      if (email && used.has(email)) errors[key] = "Use a different, independent reviewer.";
      used.add(email);
    }
  }
  if (includesMobility(s, a)) {
    const { housing, travel } = amounts(s, a);
    if (a.housing !== "Yes" && a.travel !== "Yes") errors.travel = "Request travel, accommodation or both.";
    if (a.travel === "Yes" && !(travel > 0 && travel <= 2000)) errors.travel = "Itemize travel up to $2,000.";
    if (a.housing === "Yes") {
      const months = s === "short-term" ? 1 : Math.min(Number(a.months), 6);
      if (housing > 2000 * months) errors.housingAmount = "Maximum $2,000 per month for up to six months.";
      if (s === "short-term" && !(nights(a) >= 1 && nights(a) <= 31))
        errors.checkOut = "Enter a stay of 1 to 31 nights.";
      if (s !== "short-term" && a.shared === "Yes" && Number(a.contribution) > Number(a.rentTotal))
        errors.contribution = "Your share exceeds the total.";
    }
  }
  for (const doc of documents(s, a)) if (!files.includes(doc.slot)) errors[doc.slot] = "Attach this PDF.";
  return errors;
}
