---
title: ct apply
description: Render manifests and apply them to a Kubernetes cluster with server-side apply, ownership checks and pruning.
---

Render, validate and apply a release in one step, and prune the objects it no longer renders.

```bash
ct apply my-release . --namespace production
```

## Usage

```text
ct apply <name> <dir|repo> [flags]
```

| Argument | Required | Description |
| --- | --- | --- |
| `name` | yes | Release name used for labels and inventory tracking. |
| `dir\|repo` | yes | Local project directory or git source (for example `github.com/acme/my-app@v1.0.0`). |

Without a terminal, `--context` is required. See [Choosing the cluster](/ct/cli-overview/#choosing-the-cluster).

## Flags

| Flag | Short | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--namespace` | `-n` | `string` | — | Target namespace for resources |
| `--context` | — | `string` | *(current)* | Kubeconfig context to use |
| `--dry-run` | — | `bool` | `false` | Check every object with the API server and print the plan, without writing anything |
| `--create-namespace` | — | `bool` | `false` | Create the target namespace if it does not exist |
| `--values` | `-f` | `stringArray` | — | Values file on top of the project's values file. Repeatable |
| `--set` | — | `stringArray` | — | Override a value (e.g. `--set replicas=5`) |
| `--set-string` | — | `stringArray` | — | Override a value, always as a string (e.g. `--set-string image.tag=1.10`) |
| `--adopt` | — | `bool` | `false` | Take over existing objects that this release does not own |
| `--force-conflicts` | — | `bool` | `false` | Take over fields that another field manager owns |
| `--prune-namespaces` | — | `bool` | `false` | Prune Namespaces the release no longer renders |
| `--prune-crds` | — | `bool` | `false` | Prune CustomResourceDefinitions the release no longer renders |
| `--output` | `-o` | `string` | *(none)* | Print the applied manifests as `yaml` or `json` |
| `--validate` | — | `bool` | `true` | Check objects against the Kubernetes API schema first |
| `--locked` | — | `bool` | `false` | Fail unless `ct.lock` pins exactly the imported packages |
| `--offline` | — | `bool` | `false` | Never download packages: use `vendor/` or the package cache only |
| `--no-cache` | — | `bool` | `false` | Download the remote source and imported packages again |

The project's values file is always the base, and `-f` files go on top of it. See [Values](/ct/values/).

## Dry run

```bash
ct apply web . --namespace prod --context production --dry-run
```

```text
create v1 ConfigMap prod/cfg
change apps/v1 Deployment prod/web
none   v1 ServiceAccount prod/web
prune  v1 Service prod/old
Plan: 1 to create, 1 to change, 1 to prune, 1 unchanged.
dry run: nothing was written to the cluster
```

The API server checks every object, admission included, but saves nothing. The plan goes to stderr. For a diff of each object, use [`ct diff`](/ct/cmd-diff/).

## How it works

```text
ct apply <name> <dir|repo>
  │
  ├─ Resolve source (local path or git source)
  ├─ Load and merge values (same as ct template)
  ├─ Render and validate main.ct
  ├─ Create the namespace (with --create-namespace)
  ├─ Lock the release (a Lease in the release namespace)
  ├─ Load the release inventory and find orphaned objects (old - new)
  │
  ├─ Server-side apply the rendered objects
  ├─ Delete orphaned objects that the release owns
  └─ Save the inventory and release the lock
```

Rendering and validation problems stop the command before it changes anything.

## Release inventory and pruning

For each release, `ct apply` keeps a list of its objects in the ConfigMap `ct-inventory-<name>` in the release namespace. An object that you remove from the code is deleted on the next apply.

Pruning is careful:

- ct deletes an object only if it still belongs to the release and is the same object that ct applied. Anything else is reported as `left in place`.
- Namespaces and CustomResourceDefinitions are kept, because deleting one deletes everything in it. Pass `--prune-namespaces` or `--prune-crds` to prune them.
- A render with no objects fails with `empty-render` instead of pruning the whole release. To remove a release, use [`ct delete`](/ct/cmd-delete/).

## Objects that already exist

ct marks every object it applies with the label `ct.cloudticon.com/instance` and the annotation `ct.cloudticon.com/release-namespace`. When an object exists without the mark of this release, apply stops:

```text
Error: main.ct:4:1: Deployment "web" (namespace "prod"): the object already exists and was not created by this release [not-owned]
  hint: ct takes over existing objects only on request: pass --adopt if this release should own it, or rename the object
```

Use `--adopt` when you move an object to ct on purpose, for example from Helm or from a manual `kubectl apply`. Check it first with `ct diff --adopt`.

## Field conflicts

ct applies with its own field manager per release, `ct-<name>`, and does not force. If another tool or person set a field that your code sets too, apply stops with `field-conflict`:

```text
Error: main.ct:4:1: Deployment "web" (namespace "prod"): fields owned by another field manager (kubectl-edit): … [field-conflict]
  hint: another tool or person set these fields; pass --force-conflicts to take them over, or stop setting them in the code
```

Leave out fields that something else controls, for example `replicas` when a HorizontalPodAutoscaler scales the Deployment. Use `--force-conflicts` to take the fields back.

## One run at a time

While `ct apply` or `ct delete` runs, it holds the Lease `ct-release-<name>` in the release namespace. A second run on the same release fails with `release-locked` and exit code 3, so CI can retry. A run that crashed blocks others for at most 2 minutes.

The kubeconfig user needs `get`, `create`, `update` and `delete` on `leases` in the API group `coordination.k8s.io`.

## Examples

Apply a local project to a named cluster:

```bash
ct apply my-release . --namespace development --context staging
```

Create the namespace if needed:

```bash
ct apply my-release . --namespace development --create-namespace
```

Override values:

```bash
ct apply my-release . -f values-staging.json --set replicas=2
```

Apply from a git repository:

```bash
ct apply my-release github.com/acme/my-app@v1.0.0 --namespace staging
```

Download a branch again before applying it:

```bash
ct apply my-release github.com/acme/my-app@main --namespace staging --no-cache
```

Print the applied manifests:

```bash
ct apply my-release . --output yaml
```

## See also

- [`ct diff`](/ct/cmd-diff/) — see the changes first
- [`ct template`](/ct/cmd-template/) — render without applying
- [Diagnostics and exit codes](/ct/diagnostics/) — what each error code means
