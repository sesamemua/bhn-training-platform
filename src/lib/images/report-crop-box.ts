import type { CropRect } from './crop-box';
import type { CropPlacement, ImageSize } from './head-crop';

/** Source region visible through the existing report object-fit/position/zoom model. */
export function reportCropRect(photo: CropPlacement, image: ImageSize, frame: ImageSize): CropRect {
  const turned = photo.rotate === 90 || photo.rotate === 270;
  const w = turned ? frame.height : frame.width, h = turned ? frame.width : frame.height;
  const scale = (photo.fit === 'whole' ? Math.min : Math.max)(w / image.width, h / image.height) * (photo.zoom ?? 100) / 100;
  const width = Math.min(1, w / (image.width * scale)), height = Math.min(1, h / (image.height * scale));
  const x = photo.x / 100;
  if (turned) {
    const base = (photo.fit === 'whole' ? Math.min : Math.max)(w / image.width, h / image.height);
    const baseW = w / (image.width * base), baseH = h / (image.height * base), zoom = (photo.zoom ?? 100) / 100;
    return { left: Math.max(0, Math.min(1 - width, x * (1 - baseW) + baseW / 2 * (1 - 1 / zoom))), top: Math.max(0, Math.min(1 - height, photo.y / 100 * (1 - baseH) + baseH / 2 * (1 - 1 / zoom))), width, height };
  }
  const reverseX = !!photo.flip !== (photo.rotate === 180), reverseY = photo.rotate === 180;
  return { left: Math.max(0, Math.min(1 - width, reverseX ? x * (1 + width) - width : x * (1 - width))), top: Math.max(0, Math.min(1 - height, reverseY ? photo.y / 100 * (1 + height) - height : photo.y / 100 * (1 - height))), width, height };
}

/** Keep frame shape/orientation, convert a constrained crop into bounded saved placement fields. */
export function reportCropPlacement(rect: CropRect, photo: CropPlacement, image: ImageSize, frame: ImageSize) {
  const turned = photo.rotate === 90 || photo.rotate === 270;
  const w = turned ? frame.height : frame.width, h = turned ? frame.width : frame.height;
  const scale = Math.max(w / image.width, h / image.height);
  const zoom = Math.max(100, Math.min(300, Math.round(w / (image.width * scale * rect.width) * 100)));
  const visibleW = w / (image.width * scale * zoom / 100), visibleH = h / (image.height * scale * zoom / 100);
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n * 100)));
  if (turned) {
    const baseW = w / (image.width * scale), baseH = h / (image.height * scale);
    return { fit: 'cover' as const, zoom: zoom === 100 ? undefined : zoom,
      x: baseW >= .999999 ? 50 : clamp((rect.left - baseW / 2 * (1 - 100 / zoom)) / (1 - baseW)),
      y: baseH >= .999999 ? 50 : clamp((rect.top - baseH / 2 * (1 - 100 / zoom)) / (1 - baseH)) };
  }
  const reverseX = !!photo.flip !== (photo.rotate === 180), reverseY = photo.rotate === 180;
  return { fit: 'cover' as const, zoom: zoom === 100 ? undefined : zoom,
    x: reverseX ? clamp((rect.left + visibleW) / (1 + visibleW)) : visibleW >= .999999 ? 50 : clamp(rect.left / (1 - visibleW)),
    y: reverseY ? clamp((rect.top + visibleH) / (1 + visibleH)) : visibleH >= .999999 ? 50 : clamp(rect.top / (1 - visibleH)) };
}
