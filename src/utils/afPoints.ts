export type AfBoxKind = 'active' | 'selected' | 'face' | 'eye';

export interface AfBox {
  /** Normalized X center (0..1) in the unrotated sensor image (EXIF Orientation = 1). */
  cx: number;
  /** Normalized Y center (0..1) in the unrotated sensor image (EXIF Orientation = 1). */
  cy: number;
  /** Normalized width (0..1), 0 if only a point coordinate is known. */
  width: number;
  /** Normalized height (0..1), 0 if only a point coordinate is known. */
  height: number;
  kind: AfBoxKind;
}

export interface AfOverlayData {
  boxes: AfBox[];
  /** EXIF Orientation from file (1..8). */
  file_orientation: number;
  /** Unrotated sensor aspect ratio (width / height), e.g. ~1.5 for 3:2. */
  sensor_aspect: number | null;
  /** True when the camera explicitly reports Manual Focus (MF). */
  is_manual_focus: boolean;
  /** Source identifier: 'sony' | 'canon' | 'nikon' | 'xmp_mwg' | null. */
  source: string | null;
}

/**
 * Projects an AF box from unrotated sensor space (EXIF Orientation = 1)
 * into displayed image space for EXIF orientations 1..8.
 * Mirrors `rapidready_core::af_points::project_af_box_to_orientation`.
 */
export function projectAfBoxToOrientation(box: AfBox, orientation: number): AfBox {
  const { cx, cy, width, height, kind } = box;
  switch (orientation) {
    case 2:
      return { cx: 1 - cx, cy, width, height, kind };
    case 3:
      return { cx: 1 - cx, cy: 1 - cy, width, height, kind };
    case 4:
      return { cx, cy: 1 - cy, width, height, kind };
    case 5:
      return { cx: cy, cy: cx, width: height, height: width, kind };
    case 6:
      return { cx: 1 - cy, cy: cx, width: height, height: width, kind };
    case 7:
      return { cx: 1 - cy, cy: 1 - cx, width: height, height: width, kind };
    case 8:
      return { cx: cy, cy: 1 - cx, width: height, height: width, kind };
    default:
      return { cx, cy, width, height, kind };
  }
}

/**
 * Checks whether a displayed image's aspect ratio matches the parent RAW's sensor aspect ratio
 * after accounting for effective EXIF orientation (within 3.5% tolerance).
 * Prevents misplaced AF boxes on heavily cropped derivatives (e.g. 1:1 or 4:5 exports).
 */
export function isAspectCompatibleWithSensor(
  displayedImgWidth: number,
  displayedImgHeight: number,
  sensorAspect: number | null,
  effectiveOrientation: number
): boolean {
  if (!sensorAspect || sensorAspect <= 0 || displayedImgWidth <= 0 || displayedImgHeight <= 0) {
    return true;
  }
  const isRotated90 =
    effectiveOrientation === 5 ||
    effectiveOrientation === 6 ||
    effectiveOrientation === 7 ||
    effectiveOrientation === 8;
  const expectedAspect = isRotated90 ? 1 / sensorAspect : sensorAspect;
  const actualAspect = displayedImgWidth / displayedImgHeight;
  return Math.abs(actualAspect - expectedAspect) / expectedAspect <= 0.035;
}
