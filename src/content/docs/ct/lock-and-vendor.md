---
title: Pin and vendor packages
description: Pin imported packages with ct lock, copy them into the repository with ct vendor, render without a network, and fix version-conflict errors.
---

A `main.ct` imports packages by URL, for example `github.com/cloudticon/k8s@v1.38.1`. `ct lock` pins each of them to an exact commit and content hash. `ct vendor` copies them into your repository, so a render needs no network at all.

```bash
ct lock                      # pin: writes ct.lock
ct vendor                    # copy: writes vendor/
ct check --locked --offline  # prove that the package renders from the repository alone
```

## Why pin

A branch such as `@master` moves, and a tag can be moved. Without a lock, two machines can render different manifests from the same `main.ct`. With `ct.lock` committed next to `main.ct`, everyone uses the same files, and a dependency only changes when somebody changes the lock.

## Lock the imports

The examples on this page use a project with two files and a values file:

```ts ct="web"
// main.ct
import { service } from "github.com/cloudticon/k8s@v1.38.1";
import "./config.ct";

service({ name: "web", selector: { app: "web" }, ports: [{ port: 80 }] });
```

```ts ct="web" file="config.ct"
// config.ct
import { configMap } from "github.com/cloudticon/k8s@v1.38.1";

configMap({ name: "web", data: { LOG_LEVEL: Values.logLevel } });
```

```json ct="web" file="values.json"
{ "logLevel": "info" }
```

Run `ct lock` in the project directory, or pass the directory as an argument (`ct lock ./deploy`):

```bash
ct lock
```

```text
wrote ct.lock with 1 package(s)
```

It resolves every package that `main.ct` imports, including packages imported by other packages, and writes `ct.lock`:

```json
{
  "lockVersion": 1,
  "ct": "v0.1.0",
  "packages": [
    {
      "url": "https://github.com/cloudticon/k8s@v1.38.1",
      "commit": "c7d58c59fa64ee4225864e2514d38473de2e890a",
      "hash": "sha256:7ae4165af9f97095dc20de52c4201c6e6286187333592bfdef98325196af588e"
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `lockVersion` | Format of the file: `2` when a pin has a `selected` version, otherwise `1`. |
| `ct` | The ct version that wrote the lock. |
| `url` | The import, normalized to https. |
| `commit` | The commit the version pointed to when it was locked. |
| `hash` | A hash of the package's files. |
| `selected` | Only when the package is imported at several versions: the one that is used. See [Fix a version conflict](#fix-a-version-conflict). |

Commit `ct.lock`.

### Update the pins

`ct lock` keeps the pins it already has and only adds or drops what changed in your imports. To resolve every version again, for example to move `@master` to its latest commit, use `--update`:

```bash
ct lock --update
```

Do this in its own commit and read the diff of `ct.lock`.

## What a lock changes

Once `ct.lock` exists, `ct template`, `ct check`, `ct apply` and `ct dev` use the pinned commits and compare every package with its hash. An import that is not in the lock yet still resolves the usual way.

Add `--locked` to require an exact match:

```bash
ct check --locked
```

`--locked` fails when:

- there is no `ct.lock`,
- an import is not pinned,
- a pin is no longer used by any import,
- the lock was written by another version of ct.

The ct version counts because another ct may render the same sources differently. After you upgrade ct, run `ct lock`, compare the rendered output and commit the new lock. `ct vendor`, [`ct render`](/ct/render-and-releases/) and [`ct build`](/ct/ctrelease-controller/) always check the version, also without the flag.

## Copy packages into the repository

```bash
ct vendor
```

```text
vendored 1 package(s) into vendor
```

The project now holds its dependencies:

```text
main.ct
config.ct
values.json
ct.lock
vendor/
  .ct-vendor
  github.com/cloudticon/k8s@v1.38.1/
```

Commit `vendor/`. From now on the project resolves packages **only** from there. After you add an import, run `ct lock` and `ct vendor` again. Do not edit files inside `vendor/`: ct compares them with the lock and stops on a difference.

### Copy a package to another directory

With `-o`, ct copies the package together with its dependencies. This is how a package gets into a [GitOps repository](/ct/render-and-releases/):

```bash
ct vendor ./deploy -o ../gitops/vendor/github.com/acme/app/deploy
```

Only what a render needs is copied: `main.ct` and the local files it imports, `values.*` and `values-*` files at the top of the package, and `ct.lock`. Application sources and `.env` files stay behind.

The lock covers only the dependencies. ct notices a change inside the copied `vendor/`, but not in the package's own files: an edit to the copied `main.ct` or `values.json` still renders with `ct render --locked --offline`. So do not edit the copy. Change the source package, run `ct vendor` with `-o` again, and review the result in a pull request.

ct replaces only directories that it wrote itself. If the target holds anything else, `ct vendor` refuses and changes nothing.

## Work without a network

`--offline` makes ct fail instead of downloading. Packages then come from one of two places:

| Source | How to fill it |
| --- | --- |
| `vendor/` in the project | `ct vendor`, then commit the directory |
| The package cache | Any earlier render or `ct lock` with a network |

The cache is in `~/.ct/cache/`. Set `CT_CACHE_DIR` to use another directory, for example one that your CI keeps between runs:

```bash
export CT_CACHE_DIR="$PWD/.ct-cache"
ct lock
ct check --locked --offline
```

A package that is in neither place fails:

```bash
ct template web . --offline
```

```text
Error: 2 problems
config.ct:2:27: package github.com/cloudticon/k8s@v1.38.1 at commit c7d58c59fa64ee4225864e2514d38473de2e890a is not in the cache [import]
    2 | import { configMap } from "github.com/cloudticon/k8s@v1.38.1";
  hint: run `ct vendor`, or render once without --offline to fill the cache
main.ct:2:25: package github.com/cloudticon/k8s@v1.38.1 at commit c7d58c59fa64ee4225864e2514d38473de2e890a is not in the cache [import]
    2 | import { service } from "github.com/cloudticon/k8s@v1.38.1";
  hint: run `ct vendor`, or render once without --offline to fill the cache
```

## Fix a version conflict

A render loads one version of each package. If `config.ct` still imports `v1.37.1` while `main.ct` imports `v1.38.1`, an unlocked render stops with the code `version-conflict`:

```ts ct="conflict" file="config.ct" error="version-conflict"
// config.ct
import { configMap } from "github.com/cloudticon/k8s@v1.37.1";

configMap({ name: "web", data: { LOG_LEVEL: Values.logLevel } });
```

```bash
ct template web .
```

```text
Error: package github.com/cloudticon/k8s is imported at 2 versions: v1.37.1 (by main package), v1.38.1 (by main package) [version-conflict]
  hint: run `ct lock` to select one version for the whole project, or import the same version everywhere
```

The message names who asks for each version. `main package` is your own project; otherwise it is the URL of the package that contains the import.

There are two ways to fix it:

1. **Import the same version everywhere.** Best when both imports are in your own files.
2. **Run `ct lock`.** Use this when one of the imports is inside a package you do not control. ct selects the highest version that anything in the project asks for and uses it for every import.

After `ct lock` the same project renders, and the lock shows the choice in `selected`:

```json
{
  "lockVersion": 2,
  "ct": "v0.1.0",
  "packages": [
    {
      "url": "https://github.com/cloudticon/k8s@v1.37.1",
      "commit": "c7d58c59fa64ee4225864e2514d38473de2e890a",
      "hash": "sha256:7ae4165af9f97095dc20de52c4201c6e6286187333592bfdef98325196af588e",
      "selected": "v1.38.1"
    },
    {
      "url": "https://github.com/cloudticon/k8s@v1.38.1",
      "commit": "c7d58c59fa64ee4225864e2514d38473de2e890a",
      "hash": "sha256:7ae4165af9f97095dc20de52c4201c6e6286187333592bfdef98325196af588e"
    }
  ]
}
```

### A branch next to a tag

ct cannot tell whether a branch is newer than a tag, so `ct lock` does not choose between them. With `@release-1.37` in `config.ct` and `@v1.38.1` in `main.ct`:

```text
Error: package github.com/cloudticon/k8s is imported at 2 versions that cannot be ordered: release-1.37 (by main package), v1.38.1 (by main package) [version-conflict]
  hint: use one version of github.com/cloudticon/k8s everywhere: a branch and a tag are not compared
```

The same happens with two different branches, and with tags that do not start with `v`. Import one version everywhere, preferably a `v` tag.

## Errors

| Code | Meaning | Fix |
| --- | --- | --- |
| `version-conflict` | One package is imported at several versions. | Import one version everywhere, or run `ct lock` to select the highest tag. |
| `lock-mismatch` | `ct.lock` is missing, an import is not pinned or not vendored, or a pin is unused. | `ct lock`, then `ct vendor` if you vendor. |
| `package-hash-mismatch` | The files of a package differ from the lock. | `ct vendor` again to restore a vendored copy, or `ct lock --update` to accept new content. |
| `ct-version-mismatch` | Another ct version wrote `ct.lock`. | Install that version, or run `ct lock` with yours. |
| `import` | A package cannot be downloaded, or is not available offline. | Check the URL and your git access, or run `ct vendor`. |

## Typical setups

| Situation | What to do |
| --- | --- |
| Local development | Run `ct lock` once, commit `ct.lock`, work as usual. |
| CI with a network | `ct check --locked` |
| CI without a network | Commit `vendor/`, then `ct check --locked --offline`. |
| GitOps repository | `ct vendor` with `-o`, then `ct render --locked --offline`. |
| Upgrade dependencies | Change the versions in the imports or run `ct lock --update`, review, then `ct vendor`. |
| Upgrade ct | Install it, run `ct lock`, compare the rendered output, commit. |

## See also

- [Render Release files](/ct/render-and-releases/) — use a vendored package in a GitOps repository
- [Build images and use CtRelease](/ct/ctrelease-controller/) — ship a locked package as an image
- [`ct template`](/ct/cmd-template/) — render manifests to stdout
