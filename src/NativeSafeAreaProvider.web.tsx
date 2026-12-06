/* eslint-env browser */

import * as React from 'react';
import { View } from 'react-native';
import type { Metrics, NativeSafeAreaProviderProps } from './SafeArea.types';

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
    let reportedMetrics: Metrics | null = null;
    const onEnd = () => {
      const { paddingTop, paddingBottom, paddingLeft, paddingRight } =
        window.getComputedStyle(element);

      const windowInsets = {
        top: paddingTop ? parseInt(paddingTop, 10) : 0,
        bottom: paddingBottom ? parseInt(paddingBottom, 10) : 0,
        left: paddingLeft ? parseInt(paddingLeft, 10) : 0,
        right: paddingRight ? parseInt(paddingRight, 10) : 0,
      };

      let insets = windowInsets;
      let frame = {
        x: 0,
        y: 0,
        width: document.documentElement.offsetWidth,
        height: document.documentElement.offsetHeight,
      };

      if (canMeasureProviderElement) {
        // Match the native implementations: report the provider view's frame
        // in viewport coordinates and clamp the window insets to the part
        // overlapping the provider view.
        const rect = providerElement.getBoundingClientRect();

        // Scrolling can move the provider beyond the viewport edges.
        // Those offsets must not increase the window's safe area insets.
        insets = {
          top: overlapInset(windowInsets.top, rect.top),
          bottom: overlapInset(
            windowInsets.bottom,
            window.innerHeight - rect.bottom,
          ),
          left: overlapInset(windowInsets.left, rect.left),
          right: overlapInset(
            windowInsets.right,
            window.innerWidth - rect.right,
          ),
        };
        frame = {
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
        };
      }

      const nextMetrics = { insets, frame };
      if (
        reportedMetrics != null &&
        areMetricsEqual(reportedMetrics, nextMetrics)
      ) {
        return;
      }
      reportedMetrics = nextMetrics;
      // @ts-ignore: missing properties
      onInsetsChange({ nativeEvent: nextMetrics });
    };
    element.addEventListener(getSupportedTransitionEvent(), onEnd);
    window.addEventListener('resize', onEnd);
    // Scroll events don't bubble, but capturing them catches scrolling of
    // any ancestor of the provider as well as document/window scrolling.
    window.addEventListener('scroll', onEnd, true);
    onEnd();

    let resizeObserver: ResizeObserver | null = null;
    if (canMeasureProviderElement) {
      // ResizeObserver only observes size changes, so scroll listeners above
      // cover position-only changes. Both paths go through the same metric
      // comparison to avoid reporting the same change twice in one frame.
      resizeObserver = new ResizeObserver(onEnd);
      resizeObserver.observe(providerElement);
    }

    return () => {
      element.removeEventListener(getSupportedTransitionEvent(), onEnd);
      window.removeEventListener('resize', onEnd);
      window.removeEventListener('scroll', onEnd, true);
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

function overlapInset(inset: number, distance: number): number {
  return Math.min(inset, Math.max(0, inset - distance));
}

function areMetricsEqual(a: Metrics, b: Metrics): boolean {
  return (
    a.insets.top === b.insets.top &&
    a.insets.right === b.insets.right &&
    a.insets.bottom === b.insets.bottom &&
    a.insets.left === b.insets.left &&
    a.frame.x === b.frame.x &&
    a.frame.y === b.frame.y &&
    a.frame.width === b.frame.width &&
    a.frame.height === b.frame.height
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
