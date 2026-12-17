"use client";

import { useEffect, useRef } from "react";
import {
  type Capture,
  quoteInfo,
  quoteTime,
  type QuoteFile,
} from "@/lib/experience/listing";
import { ListingQuote } from "./ListingQuote";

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
    <img
      ref={ref}
      alt="Accommodation listing screenshot"
      className="max-h-64 max-w-full object-contain"
    />
  );
}

export function ListingCapture({
  saved,
  id,
  capture,
  stream,
  listing,
  test,
  failed,
  onCapture,
  onFailure,
  retry,
}: {
  saved?: QuoteFile;
  id?: string;
  capture?: Capture;
  stream: string;
  listing: string;
  test: boolean;
  failed: boolean;
  onCapture: (capture: Capture) => void;
  onFailure: (b: boolean) => void;
  retry: () => void;
}) {
  useEffect(() => {
    if (saved || capture || failed) return;
    const controller = new AbortController();
    async function run() {
      try {
        const response = await fetch(
          "/api/experience-applications/" + stream + "/listing",
          {
            method: "POST",
            headers: {
              "x-bhn-application": "v7",
              "Content-Type": "application/json",
            },
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(22000),
            ]),
            body: JSON.stringify({ listing, test }),
            cache: "no-store",
          },
        );
        const at = Number(response.headers.get("x-captured-at"));
        const signature = response.headers.get("x-capture-proof");
        if (
          !response.ok ||
          !at ||
          !signature ||
          response.headers.get("content-type") !== "image/jpeg"
        )
          throw new Error();
        const jpeg = await response.blob();
        if (!controller.signal.aborted)
          onCapture({ source: "web", at, signature, jpeg });
      } catch {
        if (!controller.signal.aborted) onFailure(true);
      }
    }
    const timer = setTimeout(run, 750);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [listing, saved, capture, failed, stream, test, onCapture, onFailure]);
  return (
    <div className="mt-3 space-y-2 text-sm" role="status">
      {saved ? (
        <>
          <ListingQuote file={saved} id={id} />
          {quoteInfo(saved.name)?.source === "quote" && (
            <button
              type="button"
              className="text-brand-700 underline"
              onClick={retry}
            >
              Retry capture
            </button>
          )}
        </>
      ) : capture ? (
        <>
          <p>Listing captured · {quoteTime(capture.at)} · Included on save</p>
          <ImagePreview capture={capture} />
        </>
      ) : failed ? (
        <p>
          Could not capture the public page. The link and estimate will still be
          saved.{" "}
          <button
            type="button"
            className="text-brand-700 underline"
            onClick={retry}
          >
            Retry capture
          </button>
        </p>
      ) : (
        <p>Capturing the public listing…</p>
      )}
    </div>
  );
}
