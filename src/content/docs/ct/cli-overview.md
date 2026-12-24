---
title: CLI Overview
description: Every ct command, the global flags, the --context rule for clusters, common workflows, and troubleshooting.
---

`ct` is one static binary. It renders Kubernetes manifests from `main.ct`, validates them, and applies them to a cluster.

```bash
ct init my-app                     # create a project
ct check my-app                    # render and validate, no cluster needed
ct diff my-app ./my-app -n staging --context staging    # preview
ct apply my-app ./my-app -n staging --context staging   # apply
```

To install it, see [Install](/home/install/).

## Commands

| Command | What it does | Needs a cluster |
| --- | --- | --- |
| [`ct init`](/ct/cmd-init/) | Create a new project | no |
| [`ct check`](/ct/cmd-check/) | Render and validate the project with every values file | no |
| [`ct template`](/ct/cmd-template/) | Render manifests to stdout | no |
| [`ct explain`](/ct/cmd-explain/) | Show the fields of a Kubernetes kind or the options of a package's factories | no |
| [`ct types`](/ct/cmd-types/) | Generate TypeScript definitions for editors | no |
| [`ct diff`](/ct/cmd-diff/) | Show what `ct apply` would create, change and prune | yes |
| [`ct apply`](/ct/cmd-apply/) | Render, apply and prune a release | yes |
| [`ct list`](/ct/cmd-list/) | List releases | yes |
| [`ct delete`](/ct/cmd-delete/) | Delete a release | yes |
| [`ct dev`](/ct/cmd-dev/) | Develop against workloads in a cluster | yes |
| [`ct lock`](/ct/lock-and-vendor/) | Pin every imported package in `ct.lock` | no |
| [`ct vendor`](/ct/lock-and-vendor/) | Copy the pinned packages into the repository | no |
| [`ct render`](/ct/render-and-releases/) | Render Release files for Flux or Argo CD | no |
| [`ct build`](/ct/ctrelease-controller/) | Build a package image for the CtRelease controller | no |
| `ct gen` | Generate typed `resource()` modules from CRDs or a Kubernetes release | no |
| `ct completion` | Generate a shell completion script | no |

`ct help <command>` and `ct <command> --help` print the flags and an example. `ct --version` prints the version.

## Global flags

| Flag | Short | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--error-format` | — | `string` | `text` | How to print errors: `text`, or `json` for tools and AI agents |
| `--help` | `-h` | `bool` | `false` | Show help for the command |
| `--version` | `-v` | `bool` | `false` | Print the version (`ct` itself only) |

[Diagnostics and exit codes](/ct/diagnostics/) describes the JSON format.

## Choosing the cluster

Without a terminal, `ct apply`, `ct delete`, `ct diff` and `ct dev` require `--context`. That covers CI jobs, scripts with redirected input and AI agents: they have to name the cluster instead of using whichever context happens to be current.

```bash
ct apply my-app . -n production < /dev/null
```

```text
Error: --context is required when stdin is not a terminal; no cluster was changed. contexts in the kubeconfig: production, staging (current: staging) [usage]
  hint: usage: ct apply <name> <dir|repo> [flags]; example: ct apply my-app . -n production ; ct apply my-app . -n production --dry-run; see `ct apply --help`
```

The command stops with exit code 2 before it contacts a cluster. The rule also covers `ct apply --dry-run` and `ct delete --dry-run`.

- **In a terminal** `--context` is optional. ct uses the current context and first prints its name and API server.
- **Inside a cluster** (a pod with a service account) `--context` is not needed.
- **`ct list`** never requires it, because it only reads.

## Workflows

### Create a project and render it

```bash
ct init my-app
cd my-app
ct check
ct template my-app . --namespace production
```

### Several environments

The project's `values.json` is always the base. Each environment has a file with only its differences:

```bash
ct template my-app . -f values-staging.json --namespace staging
ct template my-app . -f values-prod.json --namespace production
```

`ct check` validates the base and every `values-*` file in one run. See [Values](/ct/values/).

### Preview, then apply

```bash
ct diff my-app . -f values-prod.json --namespace production --context production
ct apply my-app . -f values-prod.json --namespace production --context production
```

### CI

```bash
ct check --locked
ct apply my-app . -f values-prod.json --namespace production --context production --locked
```

`--locked` fails unless `ct.lock` pins exactly the packages that the project imports. See [Pin and vendor packages](/ct/lock-and-vendor/).

### Deploy from a git repository

```bash
ct template my-app github.com/acme/my-app@v1.0.0 --namespace staging
ct apply my-app github.com/acme/my-app@v1.0.0 --namespace staging --context staging
```

The version is a tag or a branch. For a branch, add `--no-cache` to download its latest commit.

### GitOps

To commit rendered manifests for Flux or Argo CD, use [`ct render`](/ct/render-and-releases/). It writes one directory per release and leaves pruning to the GitOps tool.

### Remove a release

```bash
ct delete my-app --namespace production --context production --dry-run
ct delete my-app --namespace production --context production
```

### Dev loop with cleanup

```bash
ct dev --context staging --env-file .env.staging --name dev-alice
ct dev --delete --context staging --name dev-alice
```

## Troubleshooting

### `ct: command not found`

- Run the installer again.
- Check that `PATH` includes the install location.
- Restart the shell session.

### An import fails to download

- Check the repository URL and the tag or branch in the import.
- Check your network and git access. Private repositories need git credentials for https, for example from `gh auth setup-git`.
- Pass `--no-cache` to `ct template`, `ct diff` or `ct apply` to download the packages again.

### `no key "…" in Values`

The code reads a key that no values file declares. Fix the typo, or declare the key. An optional key is declared as `null`. See [Values](/ct/values/#optional-keys).

### `async/await is not supported`

Rendering is synchronous and has no network access. Remove `async` and `await`, and pass external data in as values.

### Manifests differ between environments

- Keep one base values file and small `values-*` files on top of it.
- Commit `ct.lock`, so every machine renders with the same packages.
- Use the same release name on every apply. A new name is a new release with its own inventory.

## Good habits

- Run `ct check` after every change, locally and in CI.
- Import packages by tag, not by branch.
- Run `ct diff` before `ct apply` on a cluster that matters.
- Split a large `main.ct` into files and import them with relative paths.
