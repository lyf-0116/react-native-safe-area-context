import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from '../SafeAreaContext';
import { SafeAreaView } from '../SafeAreaView.web';
import { getWebCornerAdaptedInsets } from '../WebCornerAdaptation';
import type { CornerAdaptation, EdgeInsets, Metrics } from '../SafeArea.types';

interface MatrixCase {
  name: string;
  width: number;
  height: number;
  radius: number;
  insets: EdgeInsets;
  axis: CornerAdaptation;
}

const MATRIX_CASES: MatrixCase[] = [
  {
    name: 'compact-landscape',
    width: 740,
    height: 360,
    radius: 42,
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    axis: 'horizontal',
  },
  {
    name: 'standard-landscape',
    width: 844,
    height: 390,
    radius: 56,
    insets: { top: 0, right: 0, bottom: 21, left: 0 },
    axis: 'horizontal',
  },
  {
    name: 'large-landscape',
    width: 932,
    height: 430,
    radius: 64,
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    axis: 'horizontal',
  },
  {
    name: 'compact-portrait-vertical',
    width: 360,
    height: 740,
    radius: 42,
    insets: { top: 24, right: 0, bottom: 20, left: 0 },
    axis: 'vertical',
  },
  {
    name: 'standard-portrait-vertical',
    width: 390,
    height: 844,
    radius: 56,
    insets: { top: 47, right: 0, bottom: 34, left: 0 },
    axis: 'vertical',
  },
  {
    name: 'large-portrait-vertical',
    width: 430,
    height: 932,
    radius: 64,
    insets: { top: 54, right: 0, bottom: 36, left: 0 },
    axis: 'vertical',
  },
];

const HookReader = ({ axis }: { axis: CornerAdaptation }) => {
  const insets = useSafeAreaInsets({ cornerAdaptation: axis });
  hookValue.current = insets;
  return null;
};

const hookValue: { current: EdgeInsets | null } = { current: null };

type AppliedPaddingStyle = {
  paddingTop: number;
  paddingRight: number;
  paddingBottom: number;
  paddingLeft: number;
};

describe('SafeAreaView.web corner adaptation', () => {
  it('applies exactly the insets returned by the hook across the matrix', () => {
    for (const testCase of MATRIX_CASES) {
      hookValue.current = null;
      const cornerInsets = getWebCornerAdaptedInsets({
        insets: testCase.insets,
        layout: {
          frame: {
            x: 0,
            y: 0,
            width: testCase.width,
            height: testCase.height,
          },
          viewportWidth: testCase.width,
          viewportHeight: testCase.height,
          cornerRadius: testCase.radius,
        },
      });
      const metrics: Metrics = {
        insets: testCase.insets,
        frame: {
          x: 0,
          y: 0,
          width: testCase.width,
          height: testCase.height,
        },
        verticalCornerAdaptedInsets: cornerInsets.vertical,
        horizontalCornerAdaptedInsets: cornerInsets.horizontal,
      };

      const { unmount } = render(
        <SafeAreaProvider initialMetrics={metrics}>
          <HookReader axis={testCase.axis} />
          <SafeAreaView
            testID={`card-${testCase.name}`}
            cornerAdaptation={testCase.axis}
          />
        </SafeAreaProvider>,
      );

      const card = screen.getByTestId(`card-${testCase.name}`);
      const style = StyleSheet.flatten(card.props.style) as AppliedPaddingStyle;
      const expectedInsets = cornerInsets[testCase.axis];
      const hookInsets: EdgeInsets = hookValue.current ?? expectedInsets;

      expect(hookInsets).toEqual(expectedInsets);
      expect(style.paddingTop).toBe(expectedInsets.top);
      expect(style.paddingRight).toBe(expectedInsets.right);
      expect(style.paddingBottom).toBe(expectedInsets.bottom);
      expect(style.paddingLeft).toBe(expectedInsets.left);
      expect(style.paddingLeft - hookInsets.left).toBe(0);
      expect(style.paddingRight - hookInsets.right).toBe(0);
      expect(style.paddingTop - hookInsets.top).toBe(0);
      expect(style.paddingBottom - hookInsets.bottom).toBe(0);

      if (testCase.axis === 'horizontal' && testCase.width > testCase.height) {
        expect(style.paddingLeft).toBe(style.paddingRight);
        expect(hookInsets.left).toBe(hookInsets.right);
      }

      unmount();
    }
  });

  it('keeps custom initial corner metrics on the public hook and container shape', () => {
    hookValue.current = null;
    const customHorizontal: EdgeInsets = {
      top: 1,
      right: 23,
      bottom: 4,
      left: 23,
    };
    const customVertical: EdgeInsets = {
      top: 17,
      right: 0,
      bottom: 19,
      left: 0,
    };
    const metrics: Metrics = {
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
      frame: { x: 0, y: 0, width: 844, height: 390 },
      verticalCornerAdaptedInsets: customVertical,
      horizontalCornerAdaptedInsets: customHorizontal,
    };

    render(
      <SafeAreaProvider initialMetrics={metrics}>
        <HookReader axis="horizontal" />
        <SafeAreaView testID="custom-card" cornerAdaptation="horizontal" />
      </SafeAreaProvider>,
    );

    const style = StyleSheet.flatten(
      screen.getByTestId('custom-card').props.style,
    ) as AppliedPaddingStyle;
    expect(hookValue.current).toEqual(customHorizontal);
    expect(style.paddingLeft).toBe(23);
    expect(style.paddingRight).toBe(23);
    expect(style.paddingTop).toBe(1);
    expect(style.paddingBottom).toBe(4);
  });
});
