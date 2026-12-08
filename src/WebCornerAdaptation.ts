import type { CornerAdaptedInsets, EdgeInsets, Rect } from './SafeArea.types';

/**
 * Arc offset at the 45 degree point of a rounded corner:
 * `r * (1 - sqrt(2) / 2)`. This is the same rule used by the native
 * Android implementation and UIKit's corner-adapted safe area region.
 */
export const CORNER_ARC_FACTOR = 1 - Math.SQRT1_2;

/**
 * Browsers do not expose the physical display corner radius. For phone-sized
 * viewports a stable estimate based on the shorter CSS edge keeps the value
 * independent of whether the current layout is portrait or landscape.
 */
export const DEFAULT_WEB_CORNER_RADIUS_RATIO = 0.15;

export interface WebCornerRadii {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
}

export type WebCornerRadiusInput =
  | number
  | [number, number, number, number]
  | (Partial<WebCornerRadii> & { radius?: number });

export interface WebCornerLayout {
  frame: Rect;
  viewportWidth: number;
  viewportHeight: number;
  cornerRadius?: WebCornerRadiusInput;
}

export interface WebCornerAdaptationInput {
  insets: EdgeInsets;
  layout: WebCornerLayout;
}

export function estimateWebCornerRadius(
  viewportWidth: number,
  viewportHeight: number,
): number {
  const shortEdge = Math.min(
    Math.max(0, viewportWidth),
    Math.max(0, viewportHeight),
  );
  return shortEdge * DEFAULT_WEB_CORNER_RADIUS_RATIO;
}

export function normalizeWebCornerRadii(
  input?: WebCornerRadiusInput,
): WebCornerRadii {
  if (input == null) {
    return { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 };
  }

  if (typeof input === 'number') {
    return {
      topLeft: input,
      topRight: input,
      bottomRight: input,
      bottomLeft: input,
    };
  }

  if (Array.isArray(input)) {
    return {
      topLeft: input[0] ?? 0,
      topRight: input[1] ?? 0,
      bottomRight: input[2] ?? 0,
      bottomLeft: input[3] ?? 0,
    };
  }

  const fallback = input.radius ?? 0;
  return {
    topLeft: input.topLeft ?? fallback,
    topRight: input.topRight ?? fallback,
    bottomRight: input.bottomRight ?? fallback,
    bottomLeft: input.bottomLeft ?? fallback,
  };
}

function cornerArcInset(
  radius: number,
  distanceToVerticalEdge: number,
  distanceToHorizontalEdge: number,
  maximumRadius: number,
): number {
  if (!Number.isFinite(radius) || radius <= 0 || maximumRadius <= 0) {
    return 0;
  }

  const effectiveRadius = Math.max(
    0,
    Math.min(
      radius - Math.max(distanceToVerticalEdge, distanceToHorizontalEdge),
      maximumRadius,
    ),
  );
  return effectiveRadius * CORNER_ARC_FACTOR;
}

/**
 * Computes both corner-adapted variants in CSS pixels. Coordinates are
 * viewport coordinates in the current orientation, so swapping
 * `viewportWidth` and `viewportHeight` also moves the corner contributions
 * to the correct UI axes after rotation.
 */
export function getWebCornerAdaptedInsets({
  insets,
  layout,
}: WebCornerAdaptationInput): CornerAdaptedInsets {
  const { frame, viewportWidth, viewportHeight, cornerRadius } = layout;
  const radii = normalizeWebCornerRadii(cornerRadius);
  const maximumRadius = Math.min(frame.width, frame.height) / 2;

  const distanceToLeftEdge = Math.max(0, frame.x);
  const distanceToRightEdge = Math.max(
    0,
    viewportWidth - frame.x - frame.width,
  );
  const distanceToTopEdge = Math.max(0, frame.y);
  const distanceToBottomEdge = Math.max(
    0,
    viewportHeight - frame.y - frame.height,
  );

  const topLeft = cornerArcInset(
    radii.topLeft,
    distanceToLeftEdge,
    distanceToTopEdge,
    maximumRadius,
  );
  const topRight = cornerArcInset(
    radii.topRight,
    distanceToRightEdge,
    distanceToTopEdge,
    maximumRadius,
  );
  const bottomRight = cornerArcInset(
    radii.bottomRight,
    distanceToRightEdge,
    distanceToBottomEdge,
    maximumRadius,
  );
  const bottomLeft = cornerArcInset(
    radii.bottomLeft,
    distanceToLeftEdge,
    distanceToBottomEdge,
    maximumRadius,
  );

  return {
    vertical: {
      top: Math.max(insets.top, topLeft, topRight),
      right: insets.right,
      bottom: Math.max(insets.bottom, bottomLeft, bottomRight),
      left: insets.left,
    },
    horizontal: {
      top: insets.top,
      right: Math.max(insets.right, topRight, bottomRight),
      bottom: insets.bottom,
      left: Math.max(insets.left, topLeft, bottomLeft),
    },
  };
}
