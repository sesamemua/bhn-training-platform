"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, ImagePlus, Trash2, Check, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { type Capture, quoteTime, quoteInfo, type QuoteFile } from "@/lib/experience/listing";
import { ListingQuote } from "./ListingQuote";

async function snapshot(frame: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement("canvas");
  if (!width || !height) throw new Error();
  const scale = Math.min(1, 3200 / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error();
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => {
        if (!blob || blob.size > 4 * 1024 * 1024) reject(new Error());
        else resolve(blob);
      },
      "image/jpeg",
      0.9,
    ),
  );
}

async function tabImage(): Promise<Capture> {
  const media = await navigator.mediaDevices.getDisplayMedia({
    audio: false,
    video: { displaySurface: "browser" },
  });
  const video = document.createElement("video");
  try {
    const [track] = media.getVideoTracks();
    if (track.getSettings().displaySurface !== "browser") throw new Error("tab");
    video.muted = true;
    video.srcObject = media;
    await Promise.race([video.play(), new Promise((_, reject) => setTimeout(reject, 8000))]);
    const at = Date.now();
    const image = snapshot(video, video.videoWidth, video.videoHeight);
    media.getTracks().forEach((track) => track.stop());
    return { source: "tab", at, jpeg: await image };
  } finally {
    media.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  }
}

async function uploadedImage(file: File): Promise<Capture> {
  if (file.size > 12 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw new Error();
  const bitmap = await createImageBitmap(file);
  try {
    return { source: "upload", at: Date.now(), jpeg: await snapshot(bitmap, bitmap.width, bitmap.height) };
  } finally {
    bitmap.close();
  }
}

function ImagePreview({ capture }: { capture: Capture }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(capture.jpeg);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [capture]);
  // Local blob only; never route a booking screenshot through an image service.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={ref} alt="Accommodation listing screenshot" className="max-h-64 max-w-full object-contain" />
  );
}

type Props = {
  capture?: Capture;
  saved?: QuoteFile;
  id?: string;
  quotedAt?: number;
  onChange: (next?: Capture) => void;
  busy: (b: boolean) => void;
};
export function ListingCapture({ capture, saved, id, quotedAt, onChange, busy }: Props) {
  const upload = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [candidate, setCandidate] = useState<Capture>();
  const canCapture = useSyncExternalStore(
    () => () => {},
    () => !!navigator.mediaDevices?.getDisplayMedia,
    () => false,
  );
  async function select(file?: File) {
    setError("");
    busy(true);
    try {
      setCandidate(file ? await uploadedImage(file) : await tabImage());
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "NotAllowedError"))
        setError(
          file
            ? "Choose a PNG, JPEG or WebP screenshot up to 12 MB."
            : "Choose a browser tab or attach a screenshot.",
        );
    } finally {
      busy(false);
    }
  }
  const showing = candidate ?? capture;
  const hasImage = capture || (saved && quoteInfo(saved.name)?.source !== "quote");
  return (
    <div className="space-y-2 bg-elevated p-3 text-sm sm:col-span-2">
      <strong>Price snapshot</strong>
      {!showing &&
        (saved ? (
          <ListingQuote file={saved} id={id} />
        ) : (
          <p className="text-xs text-muted">
            {quotedAt && quoteTime(quotedAt) + " · "}Link and estimate included on save
          </p>
        ))}
      {showing && (
        <div className="space-y-2">
          <ImagePreview capture={showing} />
          <p className="text-xs">
            {showing.source === "tab" ? "Tab captured" : "Screenshot attached"} · {quoteTime(showing.at)}
          </p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {candidate ? (
          <>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onChange(candidate);
                setCandidate(undefined);
              }}
            >
              <Check size={15} />
              Use screenshot
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setCandidate(undefined)}>
              <X size={15} />
              Discard
            </Button>
          </>
        ) : (
          <>
            {canCapture && (
              <Button type="button" size="sm" variant="outline" onClick={() => select()}>
                <Camera size={15} />
                Capture booking tab
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" onClick={() => upload.current?.click()}>
              <ImagePlus size={15} />
              Attach screenshot
            </Button>
            <input
              ref={upload}
              aria-label="Booking screenshot"
              type="file"
              hidden
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void select(file);
              }}
            />
            {hasImage && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Remove screenshot"
                title="Remove screenshot"
                onClick={() => onChange()}
              >
                <Trash2 size={16} />
              </Button>
            )}
          </>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
