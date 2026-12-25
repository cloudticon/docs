---
title: ct template
description: Render and validate main.ct, then print the Kubernetes manifests as YAML or JSON.
---

Render `main.ct`, validate the result, and print the manifests to stdout.

```bash
ct template my-release . --namespace production
```

## Usage

```text
ct template <name> <dir|repo> [flags]
```

| Argument | Required | Description |
| --- | --- | --- |
| `name` | yes | Release name used for `Release.name` and injected labels. |
| `dir\|repo` | yes | Local project directory or git source (for example `github.com/acme/my-app@v1.0.0`). |

## Flags

| Flag | Short | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--namespace` | `-n` | `string` | — | Default namespace for resources |
| `--output` | `-o` | `string` | `"yaml"` | Output format: `yaml` or `json` |
| `--values` | `-f` | `stringArray` | — | Values file (JSON or YAML) on top of the project's values file. Repeatable |
| `--set` | — | `stringArray` | — | Override a value (e.g. `--set replicas=5`) |
| `--set-string` | — | `stringArray` | — | Override a value, always as a string (e.g. `--set-string image.tag=1.10`) |
| `--validate` | — | `bool` | `true` | Check objects against the Kubernetes API schema before output |
| `--locked` | — | `bool` | `false` | Fail unless `ct.lock` pins exactly the imported packages |
| `--offline` | — | `bool` | `false` | Never download packages: use `vendor/` or the package cache only |
| `--no-cache` | — | `bool` | `false` | Download the remote source and imported packages again |

## Example

```ts ct="web"
import { deployment } from "github.com/cloudticon/k8s@v1.36.2";

const labels = { app: Release.name };

deployment({
  name: Release.name,
  replicas: Values.replicas,
  selector: { matchLabels: labels },
  template: {
    metadata: { labels },
    spec: { containers: [{ name: "web", image: Values.image }] },
  },
});
```

`values.json`:

```json ct="web" file="values.json"
{ "image": "ghcr.io/acme/shop:1.4.0", "replicas": 1 }
```

```bash
ct template shop . --namespace production
```

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  labels:
    app.kubernetes.io/managed-by: ct
    ct.cloudticon.com/instance: shop
  name: shop
  namespace: production
spec:
  replicas: 1
  selector:
    matchLabels:
      app: shop
  template:
    metadata:
      labels:
        app: shop
    spec:
      containers:
        - image: ghcr.io/acme/shop:1.4.0
          name: web
```

The same sources and values always give the same bytes, on every machine.

## Values

The project's own values file is always the base: the first of `values.json`, `values.yaml` and `values.yml` that exists. Files given with `-f` go on top of it, and `--set` comes last. Reading a key that none of them declares is an error.

```bash
ct template my-release . --namespace production -f values-prod.json --set replicas=5
```

See [Values](/ct/values/) for the merge rules and optional keys.

## Validation

ct checks every object before it prints anything: unknown fields, wrong types, removed API versions, selectors that do not match the pod labels, duplicate objects and more. If there is a problem, nothing goes to stdout and the exit code is 1. See [Diagnostics and exit codes](/ct/diagnostics/).

To validate every environment at once, use [`ct check`](/ct/cmd-check/).

## Remote sources

The source can be a git repository, with a tag or a branch:

```bash
ct template my-release github.com/acme/my-app@v1.0.0 --namespace staging
```

A directory inside the repository goes after the version:

```bash
ct template my-release github.com/acme/my-app@v1.0.0/deploy --namespace staging
```

Downloads are cached in `~/.ct/cache/`. A branch moves, so download it again with `--no-cache`:

```bash
ct template my-release github.com/acme/my-app@main --namespace staging --no-cache
```

## More examples

Render as JSON:

```bash
ct template my-release . --namespace production --output json
```

Pipe the output to kubectl:

```bash
ct template my-release . --namespace production | kubectl apply -f -
```

kubectl does not know the release, so it does not prune. [`ct apply`](/ct/cmd-apply/) does.

## How it works

```text
ct template <name> <dir|repo>
  │
  ├─ Resolve source (local path or git source)
  ├─ Load the project's values file, -f files and --set overrides
  ├─ Bundle main.ct (TS → JS, resolve URL imports)
  ├─ Execute the bundle in the embedded JavaScript runtime
  ├─ Collect the registered objects and set their namespace
  ├─ Validate them (unless --validate=false)
  ├─ Inject release labels:
  │    app.kubernetes.io/managed-by=ct
  │    ct.cloudticon.com/instance=<name>
  │
  └─ Print manifests to stdout (YAML or JSON)
```

Types are removed when `main.ct` is bundled, not checked. Your editor shows type errors; ct validates the rendered objects.

## See also

- [`ct check`](/ct/cmd-check/) — validate without printing
- [`ct apply`](/ct/cmd-apply/) — render and apply in one step
- [`ct render`](/ct/render-and-releases/) — render files for Flux or Argo CD
