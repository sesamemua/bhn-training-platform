// Keep the selected PDF in the test tab only. Never render it or store its original filename.
export async function testAttestation(file: File): Promise<File | null> {
  if (!/\.pdf$/i.test(file.name) || file.size < 10 || file.size > 5 * 1024 * 1024)
    throw new Error("Choose a PDF up to 5 MB.");
  const data = await file.arrayBuffer();
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.load(data, { updateMetadata: false, throwOnInvalidObject: true });
  if (!doc.getPageCount()) throw new Error("Choose a readable PDF.");

  // A read-only scan or flattened copy won't have fields. Check the official form
  // when they are still present, without running its date scripts or rewriting it.
  const form = doc.getForm();
  if (
    form.getFields().length &&
    !form.getFieldMaybe("Attestation statement") &&
    form.getFields().some((field) => !field.isReadOnly())
  )
    throw new Error("Choose a completed attestation.");
  if (form.getFieldMaybe("Attestation statement")) {
    const required = [
      "Date of attestation_af_date",
      "Last name of researcher",
      "First name of researcher",
      "Primary affiliation of researcher",
      "Email address",
    ];
    if (
      !form.getCheckBox("Attestation statement").isChecked() ||
      required.some((name) => !form.getTextField(name).getText()?.trim())
    )
      return null;
  }
  return new File([data], "attestation.pdf", { type: "application/pdf" });
}
