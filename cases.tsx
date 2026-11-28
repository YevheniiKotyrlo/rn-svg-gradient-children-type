// The cases repro.mjs type-checks against react-native-svg's sources, each an export of its own.
import * as React from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { G, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

// What TypeScript reads as each gradient's `children`.
export type LinearGradientChildren = ComponentProps<typeof LinearGradient>['children'];
export type RadialGradientChildren = ComponentProps<typeof RadialGradient>['children'];

// A gradient of one stop, valid SVG, painted in that stop's colour.
export const linearGradientOneStop = (
  <LinearGradient id="a">
    <Stop offset="0" stopColor="red" />
  </LinearGradient>
);

export const radialGradientOneStop = (
  <RadialGradient id="b">
    <Stop offset="0" stopColor="red" />
  </RadialGradient>
);

// A component that hands its `ReactNode` children on to a gradient.
export function LinearGradientHost({ id, children }: { readonly id: string; readonly children: ReactNode }) {
  return <LinearGradient id={id}>{children}</LinearGradient>;
}

export function RadialGradientHost({ id, children }: { readonly id: string; readonly children: ReactNode }) {
  return <RadialGradient id={id}>{children}</RadialGradient>;
}

// Controls: two stops, and a G of one child.
export const linearGradientTwoStops = (
  <LinearGradient id="c">
    <Stop offset="0" stopColor="red" />
    <Stop offset="1" stopColor="blue" />
  </LinearGradient>
);

export const radialGradientTwoStops = (
  <RadialGradient id="d">
    <Stop offset="0" stopColor="red" />
    <Stop offset="1" stopColor="blue" />
  </RadialGradient>
);

export const gOneChild = (
  <G>
    <Rect width="10" height="10" />
  </G>
);
