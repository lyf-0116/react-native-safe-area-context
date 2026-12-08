/* eslint-env browser */

import * as React from 'react';
import { View } from 'react-native';
import {
  estimateWebCornerRadius,
  getWebCornerAdaptedInsets,
  type WebCornerRadiusInput,
} from './WebCornerAdaptation';
import type {
  EdgeInsets,
  Metrics,
  NativeSafeAreaProviderProps,
  Rect,
} from './SafeArea.types';

const CSSTransitions: Record<string, string> = {
  WebkitTransition: 'webkitTransitionEnd',
  Transition: 'transitionEnd',
  MozTransition: 'transitionend',
  MSTransition: 'msTransitionEnd',
  OTransition: 'oTransitionEnd',
};

export function NativeSafeAreaProvider({
  children,
  style,
  onInsetsChange,
  ref,
}: NativeSafeAreaProviderProps) {
  const viewRef = React.useRef<View>(null);

  const setRef = React.useCallback(
    (view: View | null) => {
      viewRef.current = view;

      if (typeof ref === 'function') {
        return ref(view);
      } else if (ref != null) {
        ref.current = view;
      }
    },
    [ref],
  );

  React.useEffect(() => {
    // Skip for SSR.
    if (typeof document === 'undefined') {
      return;
    }

    // On react-native-web the view ref is the underlying DOM element.
    const providerElement = viewRef.current as unknown as HTMLElement | null;
    // When the provider element cannot be measured or observed, insets and
    // frame stay based on the window instead of the provider view.
    const canMeasureProviderElement =
      typeof ResizeObserver !== 'undefined' &&
      providerElement != null &&
      typeof providerElement.getBoundingClientRect === 'function';

    const element = createContextElement();
    document.body.appendChild(element);
    let lastReportedMetrics: Metrics | null = null;
    const onEnd = () => {
      const nextMetrics = measureWebMetrics({
        probe: element,
        providerElement,
        canMeasureProviderElement,
      });

      // Resize, orientation change and the transition end can arrive in the
      // same layout frame. Suppress an unchanged report so consumers perform
      // at most one context update for one measured result.
      if (
        lastReportedMetrics != null &&
        areMetricsEqual(lastReportedMetrics, nextMetrics)
      ) {
        return;
      }
      lastReportedMetrics = nextMetrics;

      // @ts-ignore: missing properties
      onInsetsChange({ nativeEvent: nextMetrics });
    };
    element.addEventListener(getSupportedTransitionEvent(), onEnd);
    window.addEventListener('resize', onEnd);
    onEnd();

    let resizeObserver: ResizeObserver | null = null;
    if (canMeasureProviderElement) {
      // Note this only observes size changes. Position-only changes (an
      // ancestor scrolling or a layout shift that moves the element without
      // resizing it) are not re-reported until the next resize or env()
      // change. This matches the native implementations, which are driven
      // by layout and inset change events, and keeps scrolling free of
      // per-frame measurement work.
      resizeObserver = new ResizeObserver(onEnd);
      resizeObserver.observe(providerElement);
    }

    return () => {
      element.removeEventListener(getSupportedTransitionEvent(), onEnd);
      window.removeEventListener('resize', onEnd);
      resizeObserver?.disconnect();
      element.remove();
    };
  }, [onInsetsChange]);

  return (
    <View ref={setRef} style={style}>
      {children}
    </View>
  );
}

export interface MeasureWebMetricsOptions {
  probe: HTMLElement;
  providerElement: HTMLElement | null;
  canMeasureProviderElement: boolean;
  cornerRadius?: WebCornerRadiusInput;
  window?: Window;
}

export function measureWebMetrics({
  probe,
  providerElement,
  canMeasureProviderElement,
  cornerRadius,
  window: measuredWindow = window,
}: MeasureWebMetricsOptions): Metrics {
  const computedStyle = measuredWindow.getComputedStyle(probe);
  const windowInsets: EdgeInsets = {
    top: parseCssPixel(computedStyle.paddingTop),
    bottom: parseCssPixel(computedStyle.paddingBottom),
    left: parseCssPixel(computedStyle.paddingLeft),
    right: parseCssPixel(computedStyle.paddingRight),
  };

  let insets = windowInsets;
  let frame: Rect = {
    x: 0,
    y: 0,
    width: measuredWindow.document.documentElement.offsetWidth,
    height: measuredWindow.document.documentElement.offsetHeight,
  };

  if (canMeasureProviderElement && providerElement != null) {
    // Match the native implementations: report the provider view's frame in
    // viewport coordinates and clamp the window insets to the part overlapping
    // the provider view.
    const rect = providerElement.getBoundingClientRect();

    // Scrolling can move the provider beyond the viewport edges. Those offsets
    // must not increase the window's safe area insets.
    insets = {
      top: overlapInset(windowInsets.top, rect.top),
      bottom: overlapInset(
        windowInsets.bottom,
        measuredWindow.innerHeight - rect.bottom,
      ),
      left: overlapInset(windowInsets.left, rect.left),
      right: overlapInset(
        windowInsets.right,
        measuredWindow.innerWidth - rect.right,
      ),
    };
    frame = {
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
    };
  }

  const resolvedCornerRadius =
    cornerRadius ?? getDefaultWebCornerRadius(measuredWindow);
  const cornerInsets = getWebCornerAdaptedInsets({
    insets,
    layout: {
      frame,
      viewportWidth: measuredWindow.innerWidth,
      viewportHeight: measuredWindow.innerHeight,
      cornerRadius: resolvedCornerRadius,
    },
  });

  return {
    insets,
    frame,
    verticalCornerAdaptedInsets: cornerInsets.vertical,
    horizontalCornerAdaptedInsets: cornerInsets.horizontal,
  };
}

function parseCssPixel(value: string): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function overlapInset(inset: number, distanceFromViewportEdge: number): number {
  return Math.min(inset, Math.max(0, inset - distanceFromViewportEdge));
}

function getDefaultWebCornerRadius(measuredWindow: Window): number | undefined {
  const shortEdge = Math.min(
    measuredWindow.innerWidth,
    measuredWindow.innerHeight,
  );

  let coarsePointer = false;
  try {
    coarsePointer =
      measuredWindow.matchMedia?.('(pointer: coarse)').matches ?? false;
  } catch {
    coarsePointer = false;
  }

  // Desktop browser windows do not have phone-style display corners. Keep
  // their corner variants equal to the regular env() insets unless explicit
  // geometry is supplied to the measurement helper or a phone viewport is used.
  if (!coarsePointer && shortEdge > 500) {
    return undefined;
  }
  return estimateWebCornerRadius(
    measuredWindow.innerWidth,
    measuredWindow.innerHeight,
  );
}

function areEdgeInsetsEqual(a: EdgeInsets, b: EdgeInsets): boolean {
  return (
    a.top === b.top &&
    a.right === b.right &&
    a.bottom === b.bottom &&
    a.left === b.left
  );
}

function areRectsEqual(a: Rect, b: Rect): boolean {
  return (
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  );
}

function areOptionalEdgeInsetsEqual(
  a: EdgeInsets | undefined,
  b: EdgeInsets | undefined,
): boolean {
  if (a === b) {
    return true;
  }
  if (a == null || b == null) {
    return false;
  }
  return areEdgeInsetsEqual(a, b);
}

function areMetricsEqual(a: Metrics, b: Metrics): boolean {
  return (
    areEdgeInsetsEqual(a.insets, b.insets) &&
    areRectsEqual(a.frame, b.frame) &&
    areOptionalEdgeInsetsEqual(
      a.verticalCornerAdaptedInsets,
      b.verticalCornerAdaptedInsets,
    ) &&
    areOptionalEdgeInsetsEqual(
      a.horizontalCornerAdaptedInsets,
      b.horizontalCornerAdaptedInsets,
    )
  );
}

let _supportedTransitionEvent: string | null | undefined = null;
function getSupportedTransitionEvent(): string {
  if (_supportedTransitionEvent != null) {
    return _supportedTransitionEvent;
  }
  const element = document.createElement('invalidtype');

  _supportedTransitionEvent = CSSTransitions.Transition;
  for (const key in CSSTransitions) {
    if (element.style[key as keyof CSSStyleDeclaration] !== undefined) {
      _supportedTransitionEvent = CSSTransitions[key];
      break;
    }
  }
  return _supportedTransitionEvent as string;
}

type CssEnv = 'constant' | 'env';

let _supportedEnv: CssEnv | null = null;
function getSupportedEnv(): CssEnv {
  if (_supportedEnv !== null) {
    return _supportedEnv;
  }
  const { CSS } = window;
  if (
    CSS &&
    CSS.supports &&
    CSS.supports('top: constant(safe-area-inset-top)')
  ) {
    _supportedEnv = 'constant';
  } else {
    _supportedEnv = 'env';
  }
  return _supportedEnv;
}

function getInset(side: string): string {
  return `${getSupportedEnv()}(safe-area-inset-${side})`;
}

function createContextElement(): HTMLElement {
  const element = document.createElement('div');
  const { style } = element;
  style.position = 'fixed';
  style.left = '0';
  style.top = '0';
  style.width = '0';
  style.height = '0';
  style.zIndex = '-1';
  style.overflow = 'hidden';
  style.visibility = 'hidden';
  // Bacon: Anything faster than this and the callback will be invoked too early with the wrong insets
  style.transitionDuration = '0.05s';
  style.transitionProperty = 'padding';
  style.transitionDelay = '0s';
  style.paddingTop = getInset('top');
  style.paddingBottom = getInset('bottom');
  style.paddingLeft = getInset('left');
  style.paddingRight = getInset('right');
  return element;
}
