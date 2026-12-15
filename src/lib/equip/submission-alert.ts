import { sendMail, mailConfigured } from "@/lib/mail";
import { absolute } from "@/lib/notify/email";
import { STREAM_META, type EquipStream } from "./types";

type Submission = {
  id: string;
  stream: EquipStream;
  applicantName: string;
  stage?: "pre_screen" | "full_app";
  resubmitted: boolean;
};

// Separate from the applicant's receipt and the configured PDF archive copies.
// Never include a public draft link, documents, form answers or reviewer notes.
export async function notifyEquipSubmission(input: Submission) {
  try {
    if (!mailConfigured()) return;
    const staff = process.env.EQUIP_SUBMISSION_ALERT_EMAIL?.trim().toLowerCase();
    const recipients = ["equip@biohubnet.ca"];
    if (staff && /^[a-z0-9._+-]+@utoronto\.ca$/.test(staff)) recipients.push(staff);
    else console.error("[equip] Institutional submission alert recipient not configured");

    const name = input.applicantName.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim().slice(0, 160);
    const stream = STREAM_META[input.stream].name;
    const kind = input.stream !== "venture_lift" ? "Application"
      : input.stage === "full_app" ? "Full application" : "Pre-screening";
    const event = input.resubmitted ? "resubmitted" : "submitted";
    const subject = `EQUIP | ${stream} | ${name} | ${kind} ${event}`;
    const url = absolute("/equip-review/" + encodeURIComponent(input.id));
    const text = `${name} ${event} the ${stream} ${kind.toLowerCase()}.\n\nReview application: ${url}\n\nStaff sign-in required.`;
    const safeName = name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const html = `<p><strong>${safeName}</strong> ${event} the ${stream} ${kind.toLowerCase()}.</p>
      <p><a href="${url}">Review application</a></p><p>Staff sign-in required.</p>`;

    // Independent envelopes: one failed mailbox must not prevent the other alert.
    const sends = await Promise.allSettled(recipients.map(to =>
      sendMail({ to, subject, text, html, signature: false })));
    sends.forEach((send, i) => {
      if (send.status === "rejected") console.error("[equip] Submission alert delivery failed", {
        stream: input.stream, recipient: i === 0 ? "shared" : "staff",
      });
    });
  } catch {
    // A committed submission remains successful even when mail is unavailable.
    console.error("[equip] Could not prepare submission alerts");
  }
}
