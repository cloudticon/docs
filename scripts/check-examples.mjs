// Renders every ct example of the documentation with the ct binary.
//
//   node scripts/check-examples.mjs [--root <repository>] [page or directory…]
//
// CT_BIN is the binary to use (default: `ct` on PATH).
//
// Every ```ts / ```typescript block in src/content/docs carries exactly one of:
//
//   ct="<name>"        a file of the example project <name> of this page. The
//                      file is file="<path>", main.ct by default. Blocks with
//                      the same name on a page make one project. A json or yaml
//                      block with values can carry it too.
//   file="github.com/<owner>/<repo>@<version>/<file>"
//                      a file of an invented package. It goes to the ct cache
//                      of all examples on the page, not to a project.
//   skip="<reason>"    not part of a project: dev.ct, a type signature, a
//                      planned API. Not a way around an example that fails.
//
// error="<code>" next to ct="…" means that the render has to fail with exactly
// this diagnostic code.
//
// In MDX, `export const ct…Code = /* ct="hero" */ `…`` uses the same syntax.
//
// Files that a page does not show are in
// tests/examples/<page without extension>/<name>/…; files of an invented
// package are there under github.com/<owner>/<repo>@<version>/.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_FILE = /^(github\.com\/[^/]+\/[^@]+@[^/]+)\/(.+)$/;
const MARKERS = new Set(["ct", "file", "error", "skip"]);

const args = process.argv.slice(2);
let root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rootFlag = args.indexOf("--root");
if (rootFlag !== -1) {
  const [, value] = args.splice(rootFlag, 2);
  if (!value) usage("--root needs a directory");
  root = path.resolve(value);
}
const ct = process.env.CT_BIN || "ct";
const docsDir = path.join(root, "src/content/docs");
const fixturesDir = path.join(root, "tests/examples");

let failures = 0;
let checked = 0;

function usage(message) {
  console.error(`check-examples: ${message}`);
  process.exit(2);
}

function report(where, name, result, detail) {
  console.log(`${where}${name ? ` [${name}]` : ""}: ${result}`);
  if (detail) console.log(detail.replace(/^/gm, "    "));
}

function fail(where, name, message) {
  failures++;
  report(where, name, "FAIL", message);
}

function listFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
}

/** Resolves the page arguments; without arguments, every page. */
function selectPages(allPages) {
  if (args.length === 0) return allPages;
  const selected = new Set();
  for (const arg of args) {
    if (arg.startsWith("-")) usage(`unknown flag ${arg}`);
    const matches = [root, process.cwd(), docsDir]
      .map((base) => path.resolve(base, arg))
      .map((p) => allPages.filter((page) => page === p || page.startsWith(p + path.sep)))
      .find((pages) => pages.length > 0);
    if (!matches) usage(`no documentation page at ${arg}`);
    for (const page of matches) selected.add(page);
  }
  return allPages.filter((page) => selected.has(page));
}

function parseMarkers(meta) {
  const markers = {};
  for (const [, key, value] of meta.matchAll(/(?:^|\s)([A-Za-z]+)="([^"]*)"/g)) {
    if (MARKERS.has(key)) markers[key] = value;
  }
  return markers;
}

/** Code blocks of a page: { line, code, markers, required }. */
function extractBlocks(page, source) {
  const blocks = [];
  const lines = source.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const open = lines[i].match(/^([\s>]*)(`{3,}|~{3,})\s*([^\s`]*)([^`]*)$/);
    if (!open) continue;
    const [, indent, fence, lang, meta] = open;
    const start = i++;
    const code = [];
    const isClose = (line) => {
      const text = line.replace(/^[\s>]*/, "").trimEnd();
      return text.length >= fence.length && text === fence[0].repeat(text.length);
    };
    for (; i < lines.length && !isClose(lines[i]); i++) {
      const common = [...lines[i]].findIndex((c, n) => n >= indent.length || c !== indent[n]);
      code.push(common === -1 ? "" : lines[i].slice(common));
    }
    blocks.push({
      line: start + 1,
      code: code.join("\n") + "\n",
      markers: parseMarkers(meta),
      required: /^(ts|typescript)$/i.test(lang),
    });
  }

  if (page.endsWith(".mdx")) {
    for (const start of source.matchAll(/^export const (ct\w*Code)\b/gm)) {
      const line = source.slice(0, start.index).split("\n").length;
      const literal = source
        .slice(start.index + start[0].length)
        .match(/^\s*=\s*(?:\/\*(.*?)\*\/\s*)?`((?:\\[^]|[^\\`])*)`/);
      if (!literal || /(^|[^\\])(\\\\)*\$\{/.test(literal[2])) {
        blocks.push({ line, problem: `${start[1]} has to be one template literal without \${…}` });
        continue;
      }
      blocks.push({
        line,
        code: literal[2].replace(/\\([`$\\{])/g, "$1") + "\n",
        markers: parseMarkers(literal[1] ?? ""),
        required: true,
      });
    }
  }
  return blocks;
}

function markerProblem({ ct: name, file, error, skip }) {
  const isPackage = name === undefined && file !== undefined;
  const kinds = [name !== undefined, isPackage, skip !== undefined].filter(Boolean).length;
  if (kinds === 0) return 'no marker: add ct="<name>", file="github.com/…" or skip="<reason>"';
  if (kinds > 1) return 'use one of ct="…", file="github.com/…" and skip="…"';
  if (name !== undefined && !/^[\w-]+$/.test(name)) return `bad example name "${name}"`;
  if (isPackage && !PACKAGE_FILE.test(file))
    return `file="${file}" without ct="…" has to be github.com/<owner>/<repo>@<version>/<file>`;
  if (name !== undefined && file !== undefined && PACKAGE_FILE.test(file))
    return `file="${file}" belongs to a package: remove ct="${name}"`;
  if (file !== undefined && (path.isAbsolute(file) || file.split("/").includes("..")))
    return `file="${file}" leaves the example`;
  if (error !== undefined && (name === undefined || !error)) return 'error="<code>" needs ct="…"';
  if (skip !== undefined && !skip.trim()) return "skip needs a reason";
  return undefined;
}

/** Collects the example projects and the invented packages of a page. */
function readPage(page) {
  const id = path.relative(docsDir, page).replace(/\.mdx?$/, "");
  const where = path.relative(root, page);
  const projects = new Map();
  const packages = [];
  for (const block of extractBlocks(page, fs.readFileSync(page, "utf8"))) {
    const at = `${where}:${block.line}`;
    if (!block.problem && !block.required && block.markers.ct === undefined) continue;
    const problem = block.problem ?? markerProblem(block.markers);
    if (problem) {
      fail(at, "", problem);
      continue;
    }
    const { ct: name, file, error, skip } = block.markers;
    if (skip !== undefined) {
      report(at, "", `skip: ${skip}`);
    } else if (name === undefined) {
      packages.push({ at, file, code: block.code });
    } else {
      const project = projects.get(name) ?? { at, name, files: new Map() };
      projects.set(name, project);
      const target = file ?? "main.ct";
      if (project.files.has(target)) fail(at, name, `the page shows ${target} of this example twice`);
      project.files.set(target, block.code);
      if (error !== undefined) project.error = error;
    }
  }
  return { id, projects, packages };
}

/** Adds the files of tests/examples; reports the ones no example uses. */
function addFixtures(pages, checkAll) {
  const byLength = [...pages].sort((a, b) => b.id.length - a.id.length);
  for (const file of listFiles(fixturesDir)) {
    const relative = path.relative(fixturesDir, file).split(path.sep).join("/");
    const page = byLength.find((p) => relative.startsWith(`${p.id}/`));
    if (!page && !checkAll) continue;
    const [name, ...rest] = page ? relative.slice(page.id.length + 1).split("/") : [];
    const project = page?.projects.get(name);
    const target = rest.join("/");
    const where = path.relative(root, file);
    if (!project || !target) {
      fail(where, "", "no example of the documentation uses this file");
    } else if (project.files.has(target) || page.packages.some((p) => p.file === target)) {
      fail(where, name, `the page already shows ${target}`);
    } else {
      project.files.set(target, fs.readFileSync(file, "utf8"));
    }
  }
}

function runCt(project, dir, cacheDir, extra) {
  const result = spawnSync(
    ct,
    ["template", "example", dir, "--error-format", "json", ...extra],
    { encoding: "utf8", env: { ...process.env, CT_CACHE_DIR: cacheDir }, maxBuffer: 1 << 28 },
  );
  if (result.error) usage(`cannot run ${ct}: ${result.error.message} (set CT_BIN)`);
  if (result.status === 0) return { codes: [], output: "" };
  let codes = ["(no diagnostics)"];
  try {
    codes = JSON.parse(result.stderr.slice(result.stderr.indexOf("{"))).errors.map((e) => e.code);
  } catch {
    // The output below shows what ct printed instead.
  }
  return { codes, output: result.stderr.trim() };
}

function checkProject(page, project, workDir, cacheDir) {
  checked++;
  if (!project.files.has("main.ct")) {
    fail(project.at, project.name, "the example has no main.ct");
    return;
  }
  const dir = fs.mkdtempSync(path.join(workDir, "project-"));
  const invented = new Set();
  const write = (target, code) => {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, code);
  };
  try {
    const all = [...page.packages.map((p) => [p.file, p.code]), ...project.files];
    for (const [file, code] of all) {
      const pkg = file.match(PACKAGE_FILE)?.[1];
      if (!pkg) {
        write(path.join(dir, file), code);
        continue;
      }
      if (!invented.has(pkg) && fs.existsSync(path.join(cacheDir, pkg))) {
        fail(project.at, project.name, `${pkg} is a real package, not an invented one`);
        return;
      }
      invented.add(pkg);
      write(path.join(cacheDir, file), code);
    }

    // values.json is always the base; a values-<env> file goes on top of it.
    const overlays = [...project.files.keys()].filter((f) => /^values-[^/]+\.(json|ya?ml)$/.test(f));
    const runs = [[], ...overlays.map((f) => ["-f", path.join(dir, f)])].map((extra) =>
      runCt(project, dir, cacheDir, extra),
    );
    const codes = [...new Set(runs.flatMap((run) => run.codes))];
    const output = [...new Set(runs.map((run) => run.output))].filter(Boolean).join("\n");
    if (project.error === undefined) {
      if (codes.length > 0) fail(project.at, project.name, output);
      else report(project.at, project.name, "ok");
    } else if (codes.length === 1 && codes[0] === project.error) {
      report(project.at, project.name, `ok, fails with ${project.error}`);
    } else {
      const got = codes.length > 0 ? codes.join(", ") : "a successful render";
      fail(project.at, project.name, `expected ${project.error}, got ${got}\n${output}`.trim());
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    for (const pkg of invented) fs.rmSync(path.join(cacheDir, pkg), { recursive: true, force: true });
  }
}

const allPages = listFiles(docsDir).filter((file) => /\.mdx?$/.test(file));
if (allPages.length === 0) usage(`no pages in ${docsDir}`);
const pages = selectPages(allPages).map(readPage);
addFixtures(pages, args.length === 0);

// One package cache for the whole run: every library is downloaded once.
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "ct-examples-"));
try {
  const cacheDir = path.join(workDir, "cache");
  for (const page of pages) {
    const sources = [...page.projects.values()].flatMap((p) => [...p.files.values()]);
    for (const { at, file } of page.packages) {
      const pkg = file.match(PACKAGE_FILE)[1];
      if (![...sources, ...page.packages.map((p) => p.code)].some((code) => code.includes(`"${pkg}`)))
        fail(at, "", `no example on this page imports ${pkg}`);
    }
    for (const project of page.projects.values()) checkProject(page, project, workDir, cacheDir);
  }
} finally {
  fs.rmSync(workDir, { recursive: true, force: true });
}

console.log(`\n${checked} examples rendered, ${failures} failures`);
process.exitCode = failures > 0 ? 1 : 0;
