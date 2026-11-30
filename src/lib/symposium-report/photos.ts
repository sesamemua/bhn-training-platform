import type { ReportPage, ReportPhoto } from "./document";

type PhotoPreset = { label: string; x: number; y: number; fit: "cover" | "portrait" | "whole" };

export const reportPhotos = {
  "team-placeholder.webp": { label: "Profile placeholder", x: 50, y: 50, fit: "cover" },
  "program-venturelift-accelerate.webp": { label: "VentureLift Accelerate program logo", x: 50, y: 50, fit: "whole" },
  "program-innovation-fellowship.webp": { label: "Innovation Fellowship program logo", x: 50, y: 50, fit: "whole" },
  "cover.jpg": { label: "Symposium audience", x: 50, y: 50, fit: "cover" },
  "microbix.jpg": { label: "Inside the Microbix facility", x: 50, y: 26, fit: "cover" },
  "keynote.jpg": { label: "Christopher Procyshyn · keynote", x: 53, y: 19, fit: "portrait" },
  "venture.jpg": { label: "EQUIP VentureLift presentation", x: 62, y: 24, fit: "portrait" },
  "roundtable.jpg": { label: "Symposium table discussion", x: 50, y: 25, fit: "cover" },
  "network.jpg": { label: "Networking across the symposium hall", x: 50, y: 31, fit: "cover" },
  "welcome-1.webp": { label: "Opening remarks", x: 54, y: 24, fit: "portrait" },
  "panel-1-1.webp": { label: "AI in the Workplace · panel", x: 50, y: 34, fit: "whole" },
  "panel-1-3.webp": { label: "AI in the Workplace · speaker portrait", x: 67, y: 20, fit: "portrait" },
  "panel-2-1.webp": { label: "Expanding Career Horizons · panel", x: 48, y: 21, fit: "whole" },
  "panel-3-1.webp": { label: "Building Biomanufacturing Capacity · panel", x: 50, y: 37, fit: "whole" },
  "program-impact-2.webp": { label: "Program impact update", x: 65, y: 23, fit: "portrait" },
  "venturelift-showcase-2.webp": { label: "VentureLift · room-wide view", x: 50, y: 42, fit: "whole" },
  "venture-northmirs-3.webp": { label: "VentureLift · presenter portrait", x: 75, y: 20, fit: "portrait" },
  "training-microbix-4.webp": { label: "Training Week · Microbix group photo", x: 50, y: 55, fit: "whole" },
  "training-discovery-to-delivery-1.webp": { label: "Discovery to Delivery · lab tour", x: 35, y: 25, fit: "whole" },
  "training-communication-chameleon-1.webp": { label: "Communication Chameleon workshop", x: 65, y: 25, fit: "cover" },
  "training-negotiation-navigator-1.webp": { label: "Negotiation Navigator workshop", x: 73, y: 23, fit: "portrait" },
  "training-innovation-ignited-1.webp": { label: "Innovation Ignited · presentation", x: 74, y: 62, fit: "whole" },
  "training-innovation-ignited-2.webp": { label: "Innovation Ignited · poster session", x: 49, y: 32, fit: "whole" },
  "discussion-3.webp": { label: "Interactive Discussion · at the table", x: 50, y: 25, fit: "whole" },
  "networking-2.webp": { label: "Networking · conversation at the table", x: 50, y: 27, fit: "whole" },
} as const satisfies Record<string, PhotoPreset>;

export type ReportPhotoFile = keyof typeof reportPhotos;
export const REPORT_ASSETS = "/api/workspace/symposium-2026/report/assets";

export function photoPreset(file: ReportPhotoFile): ReportPhoto {
  const { x, y, fit } = reportPhotos[file];
  return { file, x, y, fit };
}

const sectionPhotos: Record<string, ReportPhotoFile[]> = {
  "executive-summary": ["cover.jpg"],
  "training-week": ["microbix.jpg", "training-microbix-4.webp", "training-discovery-to-delivery-1.webp"],
  "annual-symposium": ["keynote.jpg", "welcome-1.webp"],
  panels: ["panel-1-1.webp", "panel-1-3.webp", "panel-2-1.webp", "panel-3-1.webp"],
  venturelift: ["venture.jpg", "venture-northmirs-3.webp", "venturelift-showcase-2.webp"],
  discussion: ["roundtable.jpg", "discussion-3.webp"],
  "program-impact": ["program-impact-2.webp"],
  "professional-development": ["training-communication-chameleon-1.webp", "training-negotiation-navigator-1.webp"],
  "pitch-competition": ["training-innovation-ignited-1.webp", "training-innovation-ignited-2.webp"],
  "follow-through": ["network.jpg", "networking-2.webp"],
};

export function pagePhoto(page: ReportPage, index: number, recommendations: Record<string, ReportPhoto[]> = {}): ReportPhoto {
  const choices = recommendations[page.id];
  const options = sectionPhotos[page.id] ?? ["cover.jpg"];
  const original = index === 0 && page.image && page.image !== "registration" ? `${page.image}.jpg` as const : null;
  return page.photos?.[String(index)] ?? (choices?.length ? choices[index % choices.length] : photoPreset(original ?? options[index % options.length]));
}

/** Zoom, mirror and quarter turns as CSS `scale` / `rotate` values (undefined when untouched). */
export function photoAdjust(photo: ReportPhoto) {
  const zoom = (photo.zoom ?? 100) / 100;
  return {
    scale: zoom === 1 && !photo.flip ? undefined : `${photo.flip ? -zoom : zoom} ${zoom}`,
    rotate: photo.rotate ? `${photo.rotate}deg` : undefined,
    turned: photo.rotate === 90 || photo.rotate === 270,
  };
}

/** Printed caption only; missing or deliberately cleared captions stay blank. */
export function photoCaption(photo: ReportPhoto) {
  return photo.caption?.trim() ?? "";
}

/** Accessible image/picker label, independent of the optional printed caption. */
export function photoLabel(photo: ReportPhoto) {
  return photoCaption(photo) || (Object.hasOwn(reportPhotos, photo.file) ? reportPhotos[photo.file as ReportPhotoFile].label : "Symposium photograph");
}

export function portraitPhotos(page: ReportPage) {
  return Object.entries(page.photos ?? {}).filter(([key]) => key.startsWith("portrait-")).sort(([a], [b]) => a.localeCompare(b));
}

export function stripPhotos(page: ReportPage, index: number) {
  if (page.id === "career-conversations" && index === 0) {
    const session = workshopPhotos(page, "1");
    if (session.length) return session;
  }
  const portraits = index === 0 ? portraitPhotos(page) : [];
  if (portraits.length) return portraits;
  return Object.entries(page.photos ?? {}).filter(([key]) => key.startsWith(`photo-${index}-`)).sort(([a], [b]) => a.localeCompare(b));
}

export function photoRowHeight(count: number) {
  return count ? Math.max(144, (684 - 10 * (count - 1)) / count * 2 / 3) : 0;
}

export function portraitHeight(count: number) {
  return count ? 684 * photoRowHeight(count) * count / (684 - 10 * (count - 1)) : 0;
}

/** The page's main photo for this frame was removed. */
export function photoRemoved(page: ReportPage, index: number) {
  return page.photos?.[String(index)]?.hidden === true;
}

export function hasPairedPhotos(page: ReportPage, index: number) {
  return index === 0 && !photoRemoved(page, 0) && stripPhotos(page, index).length === 1;
}

export function workshopPhotos(page: ReportPage, row?: string) {
  return row ? Object.entries(page.photos ?? {}).filter(([key]) => key.startsWith(`workshop-${row}-`)).sort(([a], [b]) => a.localeCompare(b)) : [];
}

export function workshopTileHeight(page: ReportPage, row?: string) {
  if (page.id === "symposium-at-a-glance") return 168;
  if (page.id === "venturelift") return 180;
  if (page.id === "program-impact") return 72;
  if (page.id === "training-week") return 116;
  if (page.id === "pitch-competition") return row === "4" ? 150 : 142;
  if (page.id === "annual-symposium") return 175;
  if (page.id === "structured-networking") return 140;
  if (page.id === "professional-development") return 214;
  return 180;
}

export function hasLeadPhoto(page: ReportPage, index: number) {
  return index === 0 && page.id !== "pitch-competition" && !photoRemoved(page, 0) && page.image !== "registration" && (page.id === "panels" || Boolean(page.image) || stripPhotos(page, index).length > 0);
}

export function hasTrainingPhotoGrid(page: ReportPage, index: number) {
  return (page.id === "pitch-competition" || page.text.includes("[[photos:")) && !hasLeadPhoto(page, index)
    && Boolean(page.photos?.[String(index)]) && !photoRemoved(page, index) && stripPhotos(page, index).length > 0;
}

export const MIN_FILL_PHOTO = 288;
export const MAX_PHOTO_HEIGHT = 456;
export const PHOTO_CAPTION_SPACE = 34;
export const PHOTO_GAP = 13;
export const TRAINING_TILE_PREVIEW_HEIGHT = portraitHeight(3);
export function trainingPhotoGridSpace(page: ReportPage, index: number) {
  const rows = Math.ceil((stripPhotos(page, index).length + 1) / 3);
  return rows * (photoRowHeight(3) + (page.showCaptions === false ? 0 : 34)) + (rows - 1) * 10 + PHOTO_GAP;
}

/** Keep compact three-photo session groups in one row in print and its measuring ruler. */
export function workshopPhotoColumns(page: ReportPage, row?: string) {
  if (page.id === "symposium-at-a-glance") return 1;
  return workshopPhotos(page, row).length === 3 && ["training-week", "pitch-competition"].includes(page.id) ? 3 : 2;
}

/** Actual workshop rows, including an explicitly selected original photo aspect ratio. */
export function workshopPhotoSpace(page: ReportPage, row?: string) {
  const photos = workshopPhotos(page, row);
  const columns = page.id === "training-week" && row === "2" && photos.length === 2 ? 1 : workshopPhotoColumns(page, row);
  const width = (684 - 10 * (columns - 1)) / columns;
  let total = 0;
  for (let i = 0; i < photos.length; i += columns) {
    total += Math.max(...photos.slice(i, i + columns).map(([, photo]) => photo.aspectRatio ? width / photo.aspectRatio : workshopTileHeight(page, row))) + (page.showCaptions === false ? 0 : PHOTO_CAPTION_SPACE);
    if (i > 0) total += 10;
  }
  return total + (photos.length ? PHOTO_GAP : 0);
}
