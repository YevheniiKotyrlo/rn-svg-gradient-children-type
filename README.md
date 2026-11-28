# react-native-svg: `LinearGradient` and `RadialGradient` refuse a single `Stop` and `ReactNode` children

`repro.mjs` downloads react-native-svg at a commit (the head of `main` unless one is named) and type-checks `cases.tsx` against its `src` with TypeScript's API, under the compiler options of the repository's own `tsconfig.json`, `react-native-svg` mapped to `src` as that file maps it:

1. a `LinearGradient` and a `RadialGradient` of one `Stop`;
2. a component handing its `ReactNode` children on to a `LinearGradient` and to a `RadialGradient`;
3. controls: each gradient with two stops, and a `G` of one child.

`sh ./run.sh` installs TypeScript 5.9.2, `@types/react` 19.3.0 and React Native 0.80.3, the versions react-native-svg's `yarn.lock` pins, and runs it. It exits 1 while a case of 1 or 2 fails to type-check, 0 once every case type-checks, and 2 when a step fails, a control among them.
