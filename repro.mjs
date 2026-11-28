// Downloads react-native-svg at a commit (main's head unless one is named) and type-checks cases.tsx against its
// sources with TypeScript's API, under the compiler options of the repository's own tsconfig.json, `react-native-svg`
// mapped to its `src` as that file maps it.
// Exits 1 while a gradient of one Stop, or one handed `ReactNode` children, fails to type-check, 0 once every case
// type-checks, 2 when a step fails: the download, the resolution of react-native-svg's sources, a control case (two
// stops, a G of one child) or an error in cases.tsx outside the cases.
// SIGINT, SIGTERM, SIGHUP, SIGQUIT and SIGBREAK end the run 2 whenever they come.
// The sources are unpacked below a folder made in the working directory, so their imports resolve to its
// node_modules, and the folder is removed once the run ends.
// Usage: node repro.mjs [<commit> | a folder holding react-native-svg's sources to read instead]
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import ts from 'typescript';

const here = process.cwd();
/** @type {string | undefined} */
let work;

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT', 'SIGBREAK']) {
  process.on(signal, () => {
    console.error(`SUMMARY: interrupted by ${signal}; exit 2`);
    if (work) rmSync(work, { recursive: true, force: true });
    process.exit(2);
  });
}

const gradientCases = ['linearGradientOneStop', 'radialGradientOneStop', 'LinearGradientHost', 'RadialGradientHost'];
const controlCases = ['linearGradientTwoStops', 'radialGradientTwoStops', 'gOneChild'];

/**
 * @param {string | undefined} argument
 * @param {string} folder
 */
async function sources(argument, folder) {
  if (argument && existsSync(argument)) return { root: path.resolve(argument), commit: `the sources in ${argument}` };
  let commit = argument;
  if (!commit) {
    // main's head, from the repository's smart HTTP ref advertisement.
    const refs = await fetch('https://github.com/software-mansion/react-native-svg.git/info/refs?service=git-upload-pack');
    if (!refs.ok) throw new Error(`reading main's head: HTTP ${refs.status}`);
    commit = /([0-9a-f]{40}) refs\/heads\/main\b/.exec(await refs.text())?.[1];
    if (!commit) throw new Error('the ref advertisement names no commit for main');
  }
  const response = await fetch(`https://codeload.github.com/software-mansion/react-native-svg/tar.gz/${commit}`);
  if (!response.ok) throw new Error(`downloading ${commit}: HTTP ${response.status}`);
  untar(gunzipSync(Buffer.from(await response.arrayBuffer())), folder);
  return { root: path.join(folder, `react-native-svg-${commit}`), commit };
}

/**
 * Writes a tar archive's regular files below a folder, reading pax path records and GNU long names.
 * @param {Buffer} archive
 * @param {string} folder
 */
function untar(archive, folder) {
  /** @type {string | null} */
  let longName = null;
  for (let at = 0; at + 512 <= archive.length;) {
    const header = archive.subarray(at, at + 512);
    if (header.every((byte) => byte === 0)) break;
    /** @param {number} start @param {number} length */
    const field = (start, length) => header.subarray(start, start + length).toString('utf8').replace(/\0.*$/s, '');
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const type = field(156, 1) || '0';
    const body = archive.subarray(at + 512, at + 512 + size);
    const prefix = field(345, 155);
    const name = longName ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
    longName = null;
    if (type === 'x') longName = /\d+ path=([^\n]*)\n/.exec(body.toString('utf8'))?.[1] ?? null;
    else if (type === 'L') longName = body.toString('utf8').replace(/\0.*$/s, '');
    else if ((type === '0' || type === '7') && !name.split('/').includes('..')) {
      const file = path.join(folder, name);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, body);
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
}

/** @param {string} name */
function versionOf(name) {
  return JSON.parse(readFileSync(path.join(here, 'node_modules', name, 'package.json'), 'utf8')).version;
}

/** @param {ts.Diagnostic} diagnostic */
function show(diagnostic) {
  return `TS${diagnostic.code} ${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n').replace(/\n/g, '\n    ')}`;
}

async function main() {
  work = mkdtempSync(path.join(here, '.work-'));
  const { root, commit } = await sources(process.argv[2], work);
  const casesFile = path.join(work, 'cases.tsx');
  copyFileSync(path.join(here, 'cases.tsx'), casesFile);

  // The repository's own tsconfig.json, its `react-native-svg` path mapped to the downloaded src.
  const { config, error } = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
  if (error) throw new Error(`reading tsconfig.json: ${ts.flattenDiagnosticMessageText(error.messageText, '\n')}`);
  const compilerOptions = { ...config.compilerOptions, types: [], paths: { 'react-native-svg': [path.join(root, 'src')] } };
  const { options, errors } = ts.convertCompilerOptionsFromJson(compilerOptions, root);
  if (errors.length > 0) throw new Error(`converting tsconfig.json's options: ${errors.map(show).join('; ')}`);
  const program = ts.createProgram([casesFile], { ...options, noEmit: true });

  console.log(`node ${process.version} on ${process.platform} ${os.release()}; typescript ${ts.version}, @types/react ${versionOf('@types/react')}, react-native ${versionOf('react-native')}; react-native-svg ${commit}`);
  for (const element of ['LinearGradient', 'RadialGradient']) {
    const file = path.join(root, 'src', 'elements', `${element}.tsx`);
    if (!program.getSourceFile(file)) throw new Error(`react-native-svg resolved to no ${path.relative(root, file)}`);
  }

  const source = program.getSourceFile(casesFile);
  if (!source) throw new Error('cases.tsx is not in the program');
  const checker = program.getTypeChecker();
  /** @type {Map<string, ts.Node>} */
  const declarations = new Map();
  for (const statement of source.statements) {
    if (ts.isTypeAliasDeclaration(statement) || ts.isFunctionDeclaration(statement)) {
      if (statement.name) declarations.set(statement.name.text, statement);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) declarations.set(declaration.name.text, declaration);
      }
    }
  }
  for (const alias of ['LinearGradientChildren', 'RadialGradientChildren']) {
    const node = declarations.get(alias);
    if (!node) throw new Error(`cases.tsx declares no ${alias}`);
    const type = checker.getTypeAtLocation(node);
    if (type.flags & ts.TypeFlags.Any) throw new Error(`${alias} reads as any, so react-native-svg's types did not resolve`);
    console.log(`${alias} = ${checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation)}`);
  }

  const diagnostics = [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)];
  /** @param {string} name */
  const within = (name) => {
    const node = declarations.get(name);
    if (!node) throw new Error(`cases.tsx declares no ${name}`);
    return diagnostics.filter((diagnostic) => diagnostic.start !== undefined && diagnostic.start >= node.getStart(source) && diagnostic.start < node.getEnd());
  };
  /** @param {string} name */
  const report = (name) => {
    const found = within(name);
    const { line } = source.getLineAndCharacterOfPosition((declarations.get(name) ?? source).getStart(source));
    console.log(`cases.tsx:${line + 1} ${name}: ${found.length === 0 ? 'no error' : `${found.length} error(s)`}`);
    for (const diagnostic of found) {
      const at = source.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
      console.log(`  cases.tsx(${at.line + 1},${at.character + 1}): ${show(diagnostic)}`);
    }
    return found.length;
  };

  console.log('');
  const failing = gradientCases.filter((name) => report(name) > 0);
  const controlsFailing = controlCases.filter((name) => report(name) > 0);
  const named = new Set([...gradientCases, ...controlCases, 'LinearGradientChildren', 'RadialGradientChildren']);
  const elsewhere = diagnostics.filter((diagnostic) => ![...named].some((name) => within(name).includes(diagnostic)));
  for (const diagnostic of elsewhere) {
    const at = source.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
    console.log(`cases.tsx(${at.line + 1},${at.character + 1}) outside the cases: ${show(diagnostic)}`);
  }
  console.log('');

  if (elsewhere.length > 0 || controlsFailing.length > 0) {
    console.log(`SUMMARY: the check could not run: ${[...controlsFailing.map((name) => `the control ${name} fails`), ...(elsewhere.length > 0 ? [`${elsewhere.length} error(s) outside the cases`] : [])].join(', ')}; exit 2`);
    process.exitCode = 2;
  } else if (failing.length > 0) {
    console.log(`SUMMARY: ${failing.join(', ')} ${failing.length === 1 ? 'fails' : 'fail'} to type-check, while a gradient of two stops and a G of one child pass; exit 1`);
    process.exitCode = 1;
  } else {
    console.log('SUMMARY: a gradient of one Stop and one handed ReactNode children type-check as a G of one child does; exit 0');
    process.exitCode = 0;
  }
}

main()
  .catch((error) => {
    console.error(`SUMMARY: the check could not run: ${error instanceof Error ? error.message : String(error)}; exit 2`);
    process.exitCode = 2;
  })
  .finally(() => {
    if (work) rmSync(work, { recursive: true, force: true });
  });
