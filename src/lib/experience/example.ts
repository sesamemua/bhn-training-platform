import { documents, sections, type Stream, type Answers } from "./applications";

export function exampleDraft(stream: Stream, index = 0) {
  const name = ["Alex Sample", "Taylor Example", "Sam Demo", "Jordan Sample", "Robin Example", "Avery Demo"][
    index
  ];
  const answers: Answers = {
    name,
    email: "test" + index + "@example.org",
    months: "4",
    start: "2027-01-01",
    end: stream === "short-term" ? "2027-01-31" : "2027-04-30",
    phone: "416-555-0100",
    position: "PhD student",
    homePI: "Home Supervisor",
    hostPI: "Host Supervisor",
    host: "Example Institute",
    homeFaculty: "Science",
    hostFaculty: "Engineering",
    site: "Example Training Centre",
    title: "Industry skills exchange",
    destination: "Within Canada",
    mobility: "Yes",
    travel: "Yes",
    Rail: String(240 + index * 40),
    housing: "No",
  };
  for (const f of sections(stream, answers, false).flatMap((g) => g.fields)) {
    if (!f.optional && !answers[f.id])
      answers[f.id] =
        f.options?.[0] ??
        (f.type === "check" ? "yes" : f.type === "email" ? f.id + "@example.org" : "Sample response");
  }
  const files = documents(stream, answers).map((d) => ({ slot: d.slot, name: "Sample-" + d.slot + ".pdf" }));
  return { answers, files };
}
