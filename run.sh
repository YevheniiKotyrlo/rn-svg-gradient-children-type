#!/bin/sh
# Installs TypeScript, React's types and React Native at the versions react-native-svg's yarn.lock pins, then runs
# repro.mjs: exit 1 while the defect shows, 0 once fixed, 2 when a step fails.
npm install --no-audit --no-fund --loglevel=error >/dev/null || exit 2
node repro.mjs "$@"
