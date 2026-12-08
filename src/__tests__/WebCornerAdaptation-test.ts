import { describe, expect, it } from '@jest/globals';
import {
  CORNER_ARC_FACTOR,
  getWebCornerAdaptedInsets,
} from '../WebCornerAdaptation';
import type { EdgeInsets } from '../SafeArea.types';

interface DeviceProfile {
  name: string;
  width: number;
  height: number;
  radius: number;
  portraitInsets: EdgeInsets;
  landscapeInsets: EdgeInsets;
}

const DEVICES: DeviceProfile[] = [
  {
    name: 'compact-phone',
    width: 360,
    height: 740,
    radius: 42,
    portraitInsets: { top: 24, right: 0, bottom: 20, left: 0 },
    landscapeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
  },
  {
    name: 'standard-phone',
    width: 390,
    height: 844,
    radius: 56,
    portraitInsets: { top: 47, right: 0, bottom: 34, left: 0 },
    landscapeInsets: { top: 0, right: 0, bottom: 21, left: 0 },
  },
  {
    name: 'large-phone',
    width: 430,
    height: 932,
    radius: 64,
    portraitInsets: { top: 54, right: 0, bottom: 36, left: 0 },
    landscapeInsets: { top: 0, right: 0, bottom: 0, left: 0 },
  },
];

const CORNER_RADIUS_VARIANTS = [0.85, 1.15] as const;

describe('WebCornerAdaptation', () => {
  it('matches the native 45 degree arc rule across devices and orientations', () => {
    for (const device of DEVICES) {
      for (const orientation of ['portrait', 'landscape'] as const) {
        const isLandscape = orientation === 'landscape';
        const viewportWidth = isLandscape ? device.height : device.width;
        const viewportHeight = isLandscape ? device.width : device.height;
        const insets = isLandscape
          ? device.landscapeInsets
          : device.portraitInsets;

        for (const radiusScale of CORNER_RADIUS_VARIANTS) {
          const radius = device.radius * radiusScale;
          const expectedCornerInset = radius * CORNER_ARC_FACTOR;
          const metrics = getWebCornerAdaptedInsets({
            insets,
            layout: {
              frame: {
                x: 0,
                y: 0,
                width: viewportWidth,
                height: viewportHeight,
              },
              viewportWidth,
              viewportHeight,
              cornerRadius: radius,
            },
          });

          expect(metrics.vertical.top).toBeCloseTo(
            Math.max(insets.top, expectedCornerInset),
            10,
          );
          expect(metrics.vertical.bottom).toBeCloseTo(
            Math.max(insets.bottom, expectedCornerInset),
            10,
          );
          expect(metrics.vertical.left).toBe(insets.left);
          expect(metrics.vertical.right).toBe(insets.right);

          expect(metrics.horizontal.left).toBeCloseTo(
            Math.max(insets.left, expectedCornerInset),
            10,
          );
          expect(metrics.horizontal.right).toBeCloseTo(
            Math.max(insets.right, expectedCornerInset),
            10,
          );
          expect(metrics.horizontal.top).toBe(insets.top);
          expect(metrics.horizontal.bottom).toBe(insets.bottom);

          if (isLandscape) {
            expect(metrics.horizontal.left).toBe(metrics.horizontal.right);
          }
        }
      }
    }
  });

  it('keeps the axis mapping stable when the viewport rotates', () => {
    const portrait = getWebCornerAdaptedInsets({
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      layout: {
        frame: { x: 0, y: 0, width: 390, height: 844 },
        viewportWidth: 390,
        viewportHeight: 844,
        cornerRadius: 56,
      },
    });
    const landscape = getWebCornerAdaptedInsets({
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      layout: {
        frame: { x: 0, y: 0, width: 844, height: 390 },
        viewportWidth: 844,
        viewportHeight: 390,
        cornerRadius: 56,
      },
    });

    const expectedCornerInset = 56 * CORNER_ARC_FACTOR;
    expect(portrait.vertical.top).toBeCloseTo(expectedCornerInset, 10);
    expect(portrait.vertical.bottom).toBeCloseTo(expectedCornerInset, 10);
    expect(portrait.horizontal.left).toBeCloseTo(expectedCornerInset, 10);
    expect(portrait.horizontal.right).toBeCloseTo(expectedCornerInset, 10);

    expect(landscape.vertical.top).toBeCloseTo(expectedCornerInset, 10);
    expect(landscape.vertical.bottom).toBeCloseTo(expectedCornerInset, 10);
    expect(landscape.horizontal.left).toBeCloseTo(expectedCornerInset, 10);
    expect(landscape.horizontal.right).toBeCloseTo(expectedCornerInset, 10);
    expect(landscape.horizontal.left).toBe(landscape.horizontal.right);
  });

  it('computes the full device and orientation matrix within the layout budget', () => {
    const startedAt = performance.now();

    for (const device of DEVICES) {
      for (const orientation of ['portrait', 'landscape'] as const) {
        const isLandscape = orientation === 'landscape';
        const viewportWidth = isLandscape ? device.height : device.width;
        const viewportHeight = isLandscape ? device.width : device.height;

        for (const radiusScale of CORNER_RADIUS_VARIANTS) {
          getWebCornerAdaptedInsets({
            insets: { top: 0, right: 0, bottom: 0, left: 0 },
            layout: {
              frame: {
                x: 0,
                y: 0,
                width: viewportWidth,
                height: viewportHeight,
              },
              viewportWidth,
              viewportHeight,
              cornerRadius: device.radius * radiusScale,
            },
          });
        }
      }
    }

    expect(performance.now() - startedAt).toBeLessThan(24);
  });
});
