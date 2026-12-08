/**
 * @jest-environment jsdom
 */
/* eslint-disable testing-library/no-unnecessary-act -- this file renders with react-dom, not testing-library */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type {
  EdgeInsets,
  InsetChangeNativeCallback,
  Metrics,
} from '../SafeArea.types';
import {
  NativeSafeAreaProvider,
  measureWebMetrics,
} from '../NativeSafeAreaProvider.web';

jest.mock('react-native', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  return {
    View: ReactActual.forwardRef<
      HTMLDivElement,
      { children?: React.ReactNode }
    >(function View({ children }, ref) {
      return ReactActual.createElement('div', { ref }, children);
    }),
  };
});

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const WINDOW_WIDTH = 1024;
const WINDOW_HEIGHT = 768;
const WINDOW_INSETS = { top: 44, bottom: 34, left: 10, right: 20 };

class ResizeObserverMock {
  static instances: ResizeObserverMock[] = [];
  callback: () => void;
  constructor(callback: () => void) {
    this.callback = callback;
    ResizeObserverMock.instances.push(this);
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

function triggerResizeObservers() {
  act(() => {
    ResizeObserverMock.instances.forEach((instance) => instance.callback());
  });
}

function makeRect(
  x: number,
  y: number,
  width: number,
  height: number,
): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => null,
  } as DOMRect;
}

type OnInsetsChangeMock = ReturnType<typeof jest.fn<InsetChangeNativeCallback>>;

function lastMetrics(onInsetsChange: OnInsetsChangeMock): Metrics {
  const lastCall = onInsetsChange.mock.lastCall;
  if (lastCall == null) {
    throw new Error('onInsetsChange was not called');
  }
  return lastCall[0].nativeEvent;
}

function setWindowDimensions(width: number, height: number) {
  Object.defineProperty(window, 'innerWidth', {
    value: width,
    configurable: true,
  });
  Object.defineProperty(window, 'innerHeight', {
    value: height,
    configurable: true,
  });
  Object.defineProperty(document.documentElement, 'offsetWidth', {
    value: width,
    configurable: true,
  });
  Object.defineProperty(document.documentElement, 'offsetHeight', {
    value: height,
    configurable: true,
  });
}

function mockWindowInsets(insets: EdgeInsets) {
  jest.spyOn(window, 'getComputedStyle').mockReturnValue({
    paddingTop: `${insets.top}px`,
    paddingBottom: `${insets.bottom}px`,
    paddingLeft: `${insets.left}px`,
    paddingRight: `${insets.right}px`,
  } as CSSStyleDeclaration);
}

function spyOnBoundingClientRect() {
  return jest.spyOn(Element.prototype, 'getBoundingClientRect');
}

let root: Root | null = null;
let host: HTMLElement | null = null;
let rectMock: ReturnType<typeof spyOnBoundingClientRect>;

function mountProvider(onInsetsChange: InsetChangeNativeCallback) {
  const newHost = document.createElement('div');
  document.body.appendChild(newHost);
  const newRoot = createRoot(newHost);
  act(() => {
    newRoot.render(<NativeSafeAreaProvider onInsetsChange={onInsetsChange} />);
  });
  root = newRoot;
  host = newHost;
}

describe('NativeSafeAreaProvider.web', () => {
  beforeEach(() => {
    ResizeObserverMock.instances = [];
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver =
      ResizeObserverMock;
    setWindowDimensions(WINDOW_WIDTH, WINDOW_HEIGHT);
    mockWindowInsets(WINDOW_INSETS);
    rectMock = spyOnBoundingClientRect().mockReturnValue(
      makeRect(0, 0, WINDOW_WIDTH, WINDOW_HEIGHT),
    );
  });

  afterEach(() => {
    const currentRoot = root;
    if (currentRoot != null) {
      act(() => {
        currentRoot.unmount();
      });
      root = null;
    }
    host?.remove();
    host = null;
    delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    jest.restoreAllMocks();
  });

  it('reports the provider element rect as the frame', () => {
    rectMock.mockReturnValue(makeRect(20, 30, 200, 300));
    const onInsetsChange = jest.fn<InsetChangeNativeCallback>();
    mountProvider(onInsetsChange);
    expect(lastMetrics(onInsetsChange).frame).toEqual({
      x: 20,
      y: 30,
      width: 200,
      height: 300,
    });
  });

  it('reports zero insets when the provider element does not overlap the safe area', () => {
    // Element is 100px from the top edge, 168px from the bottom edge, 50px
    // from the left edge and 74px from the right edge, all larger than the
    // window insets.
    rectMock.mockReturnValue(makeRect(50, 100, 900, 500));
    const onInsetsChange = jest.fn<InsetChangeNativeCallback>();
    mountProvider(onInsetsChange);
    expect(lastMetrics(onInsetsChange).insets).toEqual({
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    });
  });

  it('clamps insets to the part of the safe area overlapping the provider element', () => {
    // Element is 20px from the top edge, 14px from the bottom edge, 4px from
    // the left edge and 8px from the right edge.
    rectMock.mockReturnValue(makeRect(4, 20, 1012, 734));
    const onInsetsChange = jest.fn<InsetChangeNativeCallback>();
    mountProvider(onInsetsChange);
    expect(lastMetrics(onInsetsChange).insets).toEqual({
      top: WINDOW_INSETS.top - 20,
      bottom: WINDOW_INSETS.bottom - 14,
      left: WINDOW_INSETS.left - 4,
      right: WINDOW_INSETS.right - 8,
    });
  });

  it('reports window insets and frame for a full-viewport provider', () => {
    rectMock.mockReturnValue(makeRect(0, 0, WINDOW_WIDTH, WINDOW_HEIGHT));
    const onInsetsChange = jest.fn<InsetChangeNativeCallback>();
    mountProvider(onInsetsChange);
    expect(lastMetrics(onInsetsChange)).toEqual({
      insets: WINDOW_INSETS,
      frame: { x: 0, y: 0, width: WINDOW_WIDTH, height: WINDOW_HEIGHT },
      verticalCornerAdaptedInsets: WINDOW_INSETS,
      horizontalCornerAdaptedInsets: WINDOW_INSETS,
    });
  });

  it('updates metrics when the provider element resizes', () => {
    rectMock.mockReturnValue(makeRect(0, 0, WINDOW_WIDTH, WINDOW_HEIGHT));
    const onInsetsChange = jest.fn<InsetChangeNativeCallback>();
    mountProvider(onInsetsChange);
    rectMock.mockReturnValue(makeRect(0, 100, WINDOW_WIDTH, 668));
    triggerResizeObservers();
    const expectedInsets = {
      top: 0,
      bottom: WINDOW_INSETS.bottom,
      left: WINDOW_INSETS.left,
      right: WINDOW_INSETS.right,
    };
    expect(lastMetrics(onInsetsChange)).toEqual({
      insets: expectedInsets,
      frame: { x: 0, y: 100, width: WINDOW_WIDTH, height: 668 },
      verticalCornerAdaptedInsets: expectedInsets,
      horizontalCornerAdaptedInsets: expectedInsets,
    });
  });

  it('updates metrics on window resize', () => {
    rectMock.mockReturnValue(makeRect(0, 0, WINDOW_WIDTH, WINDOW_HEIGHT));
    const onInsetsChange = jest.fn<InsetChangeNativeCallback>();
    mountProvider(onInsetsChange);
    // The window grows and the provider element grows with it.
    setWindowDimensions(1280, 800);
    rectMock.mockReturnValue(makeRect(0, 0, 1280, 800));
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(lastMetrics(onInsetsChange)).toEqual({
      insets: WINDOW_INSETS,
      frame: { x: 0, y: 0, width: 1280, height: 800 },
      verticalCornerAdaptedInsets: WINDOW_INSETS,
      horizontalCornerAdaptedInsets: WINDOW_INSETS,
    });
  });

  it('does not update metrics on a position-only change (known limitation)', () => {
    rectMock.mockReturnValue(makeRect(0, 100, 200, 300));
    const onInsetsChange = jest.fn<InsetChangeNativeCallback>();
    mountProvider(onInsetsChange);
    const callCount = onInsetsChange.mock.calls.length;
    // The element moves up by 80px without resizing, e.g. because an
    // ancestor scrolled or a sibling collapsed. This is intentionally not
    // observed to keep scrolling free of measurement work; metrics catch up
    // on the next resize or env() change.
    rectMock.mockReturnValue(makeRect(0, 20, 200, 300));
    act(() => {
      document.dispatchEvent(new Event('scroll'));
    });
    expect(onInsetsChange).toHaveBeenCalledTimes(callCount);
  });

  it('falls back to window metrics when ResizeObserver is not available', () => {
    delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    rectMock.mockReturnValue(makeRect(20, 30, 200, 300));
    const onInsetsChange = jest.fn<InsetChangeNativeCallback>();
    mountProvider(onInsetsChange);
    expect(lastMetrics(onInsetsChange)).toEqual({
      insets: WINDOW_INSETS,
      frame: { x: 0, y: 0, width: WINDOW_WIDTH, height: WINDOW_HEIGHT },
      verticalCornerAdaptedInsets: WINDOW_INSETS,
      horizontalCornerAdaptedInsets: WINDOW_INSETS,
    });

    // Window metrics still update on window resize.
    setWindowDimensions(800, 600);
    mockWindowInsets({ top: 20, bottom: 10, left: 0, right: 0 });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    const resizedInsets = { top: 20, bottom: 10, left: 0, right: 0 };
    expect(lastMetrics(onInsetsChange)).toEqual({
      insets: resizedInsets,
      frame: { x: 0, y: 0, width: 800, height: 600 },
      verticalCornerAdaptedInsets: resizedInsets,
      horizontalCornerAdaptedInsets: resizedInsets,
    });
  });

  it('builds equal landscape side insets for three device geometries', () => {
    const devices = [
      { width: 360, height: 740, radius: 42 },
      { width: 390, height: 844, radius: 56 },
      { width: 430, height: 932, radius: 64 },
    ];

    for (const device of devices) {
      const landscapeWidth = device.height;
      const landscapeHeight = device.width;
      setWindowDimensions(landscapeWidth, landscapeHeight);
      mockWindowInsets({ top: 0, bottom: 0, left: 0, right: 0 });
      rectMock.mockReturnValue(makeRect(0, 0, landscapeWidth, landscapeHeight));

      const metrics = measureWebMetrics({
        probe: document.createElement('div'),
        providerElement: document.createElement('div'),
        canMeasureProviderElement: true,
        cornerRadius: device.radius,
      });

      expect(metrics.frame).toEqual({
        x: 0,
        y: 0,
        width: landscapeWidth,
        height: landscapeHeight,
      });
      expect(metrics.horizontalCornerAdaptedInsets?.left).toBe(
        metrics.horizontalCornerAdaptedInsets?.right,
      );
      expect(metrics.horizontalCornerAdaptedInsets?.left).toBeGreaterThan(0);
      expect(metrics.verticalCornerAdaptedInsets?.top).toBeGreaterThan(0);
      expect(metrics.verticalCornerAdaptedInsets?.bottom).toBeGreaterThan(0);
    }
  });

  it('suppresses duplicate reports from coincident resize and observer events', () => {
    rectMock.mockReturnValue(makeRect(0, 0, WINDOW_WIDTH, WINDOW_HEIGHT));
    const onInsetsChange = jest.fn<InsetChangeNativeCallback>();
    mountProvider(onInsetsChange);
    const callCount = onInsetsChange.mock.calls.length;

    act(() => {
      triggerResizeObservers();
      window.dispatchEvent(new Event('resize'));
    });

    expect(onInsetsChange).toHaveBeenCalledTimes(callCount);
  });

  it('keeps landscape side insets symmetric after a rotation through the mounted provider', () => {
    setWindowDimensions(390, 844);
    mockWindowInsets({ top: 47, bottom: 34, left: 0, right: 0 });
    rectMock.mockReturnValue(makeRect(0, 0, 390, 844));
    const onInsetsChange = jest.fn<InsetChangeNativeCallback>();
    mountProvider(onInsetsChange);

    setWindowDimensions(844, 390);
    mockWindowInsets({ top: 0, bottom: 21, left: 0, right: 0 });
    rectMock.mockReturnValue(makeRect(0, 0, 844, 390));
    const callsAfterPortrait = onInsetsChange.mock.calls.length;

    act(() => {
      window.dispatchEvent(new Event('resize'));
      triggerResizeObservers();
    });

    expect(onInsetsChange).toHaveBeenCalledTimes(callsAfterPortrait + 1);
    const horizontal =
      lastMetrics(onInsetsChange).horizontalCornerAdaptedInsets;
    expect(horizontal).toBeDefined();
    expect(horizontal?.left).toBe(horizontal?.right);
    expect(horizontal?.left).toBeGreaterThan(0);
    expect(lastMetrics(onInsetsChange).frame).toEqual({
      x: 0,
      y: 0,
      width: 844,
      height: 390,
    });
  });
});
