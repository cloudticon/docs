---
title: ct delete
description: Delete a release from Kubernetes using the inventory saved by ct apply.
---

Delete the objects of a release, based on the inventory that `ct apply` saved.

```bash
ct delete my-release --namespace production
```

## Usage

```text
ct delete <name> [flags]
```

| Argument | Required | Description |
| --- | --- | --- |
| `name` | yes | Release name to delete. |

Without a terminal, `--context` is required. See [Choosing the cluster](/ct/cli-overview/#choosing-the-cluster).

## Flags

| Flag | Short | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--namespace` | `-n` | `string` | — | Namespace that contains the release inventory |
| `--context` | — | `string` | *(current)* | Kubeconfig context to use |
| `--dry-run` | — | `bool` | `false` | List what would be deleted, without changing the cluster |
| `--delete-namespaces` | — | `bool` | `false` | Also delete the release's Namespaces |
| `--delete-crds` | — | `bool` | `false` | Also delete the release's CustomResourceDefinitions |

## Examples

List what would be deleted, in deletion order:

```bash
ct delete my-release --namespace production --dry-run
```

Delete a release from a named cluster:

```bash
ct delete my-release --namespace staging --context staging
```

Delete the release together with the Namespaces that its `main.ct` registers:

```bash
ct delete my-release --namespace production --delete-namespaces
```

## How it works

```text
ct delete <name>
  │
  ├─ Connect to the cluster and lock the release
  ├─ Load the release inventory ConfigMap: ct-inventory-<name>
  ├─ Delete the objects that still belong to the release
  │    ├─ objects that are already gone are skipped
  │    └─ objects of another release or tool are left in place
  └─ Delete the inventory ConfigMap
```

`ct delete` does not need the source directory or repository. It reads the last saved inventory of the release.

### What is kept

- An object that no longer carries the release's label, or that someone deleted and created again, stays in the cluster. ct reports it as `left in place`, with the reason.
- Namespaces and CustomResourceDefinitions stay unless you pass `--delete-namespaces` or `--delete-crds`: deleting one deletes everything in it. Kept objects stay in the inventory, so you can run `ct delete` again later with the flag.

## See also

- [`ct apply`](/ct/cmd-apply/) — apply and update the release inventory
- [`ct list`](/ct/cmd-list/) — find the releases in a cluster
