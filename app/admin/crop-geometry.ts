export type CropRect = { x: number; y: number; width: number; height: number };
export type Corner = "nw" | "ne" | "sw" | "se";
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export function fitImagePlane(
  width: number,
  height: number,
  availableWidth: number,
  availableHeight: number,
) {
  const scale =
    availableWidth > 0 && availableHeight > 0
      ? Math.min(availableWidth / width, availableHeight / height)
      : 0;
  return { width: width * scale, height: height * scale };
}
export function initialCrop(width: number, height: number, ratio: number): CropRect {
  const cropWidth = Math.min(width, height * ratio);
  const cropHeight = cropWidth / ratio;
  return {
    x: (width - cropWidth) / 2,
    y: (height - cropHeight) / 2,
    width: cropWidth,
    height: cropHeight,
  };
}
export function moveCrop(
  rect: CropRect,
  dx: number,
  dy: number,
  width: number,
  height: number,
): CropRect {
  return {
    ...rect,
    x: clamp(rect.x + dx, 0, width - rect.width),
    y: clamp(rect.y + dy, 0, height - rect.height),
  };
}
export function resizeCrop(
  rect: CropRect,
  corner: Corner,
  dx: number,
  dy: number,
  width: number,
  height: number,
): CropRect {
  const ratio = rect.width / rect.height;
  const left = corner.endsWith("w"),
    top = corner.startsWith("n");
  const anchorX = left ? rect.x + rect.width : rect.x,
    anchorY = top ? rect.y + rect.height : rect.y;
  const delta = ((left ? -dx : dx) + (top ? -dy : dy) / ratio) / (1 + 1 / (ratio * ratio));
  const maxWidth = Math.min(
    left ? anchorX : width - anchorX,
    (top ? anchorY : height - anchorY) * ratio,
  );
  const minWidth = Math.min(maxWidth, Math.max(1, Math.min(width, height * ratio) * 0.03));
  const nextWidth = clamp(rect.width + delta, minWidth, maxWidth),
    nextHeight = nextWidth / ratio;
  return {
    x: left ? anchorX - nextWidth : anchorX,
    y: top ? anchorY - nextHeight : anchorY,
    width: nextWidth,
    height: nextHeight,
  };
}
export function scaleCrop(rect: CropRect, factor: number, width: number, height: number): CropRect {
  const ratio = rect.width / rect.height,
    cx = rect.x + rect.width / 2,
    cy = rect.y + rect.height / 2;
  const maxWidth = Math.min(width, height * ratio),
    minWidth = Math.max(1, maxWidth * 0.03);
  const nextWidth = clamp(rect.width * factor, minWidth, maxWidth),
    nextHeight = nextWidth / ratio;
  return {
    x: clamp(cx - nextWidth / 2, 0, width - nextWidth),
    y: clamp(cy - nextHeight / 2, 0, height - nextHeight),
    width: nextWidth,
    height: nextHeight,
  };
}
export function cropNeedsUpscale(rect: CropRect, width: number, height: number) {
  return rect.width + 0.01 < width || rect.height + 0.01 < height;
}
