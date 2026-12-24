---
title: ct dev
description: Run live development workflows directly on cluster workloads — port forwarding, file sync, logs, and terminal.
---

Run live development workflows directly on cluster workloads from `dev.ct` (DevSpace-inspired flow).

`ct dev` executes `dev.ct`, applies rendered resources, then starts development features such as port forwarding, logs, file sync, and terminal according to your dev targets.

```bash
ct dev
```

## Usage

```text
ct dev [flags]
```

Without a terminal, `--context` is required. See [Choosing the cluster](/ct/cli-overview/#choosing-the-cluster).

## Flags

| Flag | Type | Default | Description |
| --- | --- | --- | --- |
| `--env-file` | `string` | `".env"` | Path to `.env` file (empty string to skip) |
| `--context` | `string` | *(current)* | Kubeconfig context to use |
| `--name` | `string` | `"dev"` | Release name used for labels and inventory |
| `--create-namespace` | `bool` | `true` | Create the namespace if it does not exist |
| `--confine-sync` | `bool` | `false` | Sync only files that are inside the project directory, also through links |
| `--delete` | `bool` | `false` | Delete resources from the last dev inventory and exit |

## Examples

Start dev mode (looks for `dev.ct` in current directory):

```bash
ct dev
```

Use a custom env file:

```bash
ct dev --env-file .env.dev
```

Skip env file loading entirely:

```bash
ct dev --env-file ""
```

Use a specific kubeconfig context:

```bash
ct dev --context staging
```

Start named dev session (multiple sessions in one namespace):

```bash
ct dev --name dev-alice
```

Cleanup previously deployed dev resources:

```bash
ct dev --delete --name dev-alice --context staging
```

## How it works

```text
ct dev
  │
  ├─ Load .env + system environment (.env wins)
  ├─ Bundle + execute dev.ct → extract config + dev targets
  ├─ Deep merge config.values with the project's values file
  ├─ Render main.ct with merged values
  ├─ Resolve dev target selectors from rendered resources
  ├─ Patch workloads (remove probes, override command/env/replicas)
  ├─ Inject release labels (managed-by + instance)
  ├─ Create the namespace if it does not exist
  ├─ Apply manifests to cluster (Server-Side Apply)
  ├─ Save release inventory
  │
  └─ Start in parallel:
       ├─ Port forwarding (per target, with reconnect)
       ├─ File sync — local → container (tar + exec, fsnotify)
       └─ Terminal of the first target with .terminal,
          or colored logs of every target when none has one
```

### Conflicts with other releases

`ct dev` takes back fields that another tool changed, for example `replicas` set by an autoscaler. It does not take over objects of another release: those fail with `not-owned`. To work on a release that was installed with `ct apply`, pass its name with `--name`.

### Cleanup dev environment

When `--delete` is used, `ct dev` runs cleanup flow only:

```text
ct dev --delete
  │
  ├─ Execute dev.ct to resolve namespace
  ├─ Load inventory for release (--name, default: dev)
  ├─ Delete resources from inventory
  └─ Delete inventory ConfigMap
```

## Dev API reference

The `dev.ct` file uses four global functions to configure development mode. See the full API documentation:

- [`dev()`](/ct-dev/dev-function/) — declare dev targets
- [`config()`](/ct-dev/config-function/) — set namespace and overlay values
- [`env()` & `prompt()`](/ct-dev/helpers/) — environment variables and interactive prompts
- [CT Dev Overview](/ct-dev/overview/) — full dev mode documentation

## See also

- [`ct apply`](/ct/cmd-apply/) — apply without dev features
- [Diagnostics and exit codes](/ct/diagnostics/) — what each error code means
- [`ct template`](/ct/cmd-template/) — render manifests only
