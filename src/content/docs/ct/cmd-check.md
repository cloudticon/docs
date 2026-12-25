---
title: ct check
description: Render and validate a project with every values file, without printing manifests and without a cluster.
---

Render and validate a project with every values file. `ct check` prints no manifests and needs no cluster, so run it after every change and in CI.

```bash
ct check
```

## Usage

```text
ct check [dir] [flags]
```

| Argument | Required | Description |
| --- | --- | --- |
| `dir` | no | Project directory (default: current directory). |

## Flags

| Flag | Short | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--name` | — | `string` | *(directory name)* | Release name for `Release.name` |
| `--namespace` | `-n` | `string` | `default` | Namespace for `Release.namespace` and namespaced objects |
| `--values` | `-f` | `stringArray` | — | Values file on top of the project's values file. Repeatable. Checks only this combination |
| `--set` | — | `stringArray` | — | Override a value (e.g. `--set replicas=5`) |
| `--set-string` | — | `stringArray` | — | Override a value, always as a string |
| `--validate` | — | `bool` | `true` | Check objects against the Kubernetes API schema |
| `--locked` | — | `bool` | `false` | Fail unless `ct.lock` pins exactly the imported packages |
| `--offline` | — | `bool` | `false` | Never download packages: use `vendor/` or the package cache only |

## What is checked

Without `-f`, ct checks the project's values file alone, and then that file with each `values-*.json`, `values-*.yaml` and `values-*.yml` of the project on top. Each combination is one variant.

With `-f`, ct checks only the combination you give.

## Example

This project is wrong on purpose. `values-prod.json` sets `replicas` to a string, which gives the code `invalid-value`:

```ts ct="shop" error="invalid-value"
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

`values.json`, `values-dev.json` and `values-prod.json`:

```json ct="shop" file="values.json"
{ "image": "ghcr.io/acme/shop:1.4.0", "replicas": 1 }
```

```json ct="shop" file="values-dev.json"
{ "image": "ghcr.io/acme/shop:main" }
```

```json ct="shop" file="values-prod.json"
{ "replicas": "3" }
```

```bash
ct check
```

```text
values.json       ok
values-dev.json   ok
values-prod.json  1 problem
Error: 1 of 3 variants failed
values-prod.json: main.ct:5:11: Deployment "shop" (namespace "default"): spec.replicas: Invalid value: expected an integer, got string [invalid-value]
```

The lines per variant go to stdout, the errors to stderr. The exit code is 1 when any variant has a problem, otherwise 0.

Check one combination:

```bash
ct check . -f values-prod.json --set replicas=3
```

```text
values-prod.json  ok
```

## JSON output

With `--error-format json`, `ct check` prints one document to stdout and nothing to stderr:

```bash
ct check . -f values-prod.json --error-format json
```

```json
{
  "ok": false,
  "release": "shop",
  "namespace": "default",
  "variants": [
    {
      "name": "values-prod.json",
      "files": [
        "values.json",
        "values-prod.json"
      ],
      "ok": false,
      "errors": [
        {
          "code": "invalid-value",
          "message": "Invalid value: expected an integer, got string",
          "file": "main.ct",
          "line": 5,
          "column": 11,
          "resource": "Deployment \"shop\" (namespace \"default\")",
          "path": "spec.replicas"
        }
      ]
    }
  ]
}
```

`files` lists the layers of the variant, lowest first.

## In CI

```bash
ct check --locked
```

`--locked` also fails when `ct.lock` is missing, incomplete or written by another version of ct. See [Pin and vendor packages](/ct/lock-and-vendor/).

## What it cannot check

`ct check` uses the Kubernetes types built into ct. It does not know what is in your cluster: admission policies, existing objects, installed CRDs. For that, use [`ct diff`](/ct/cmd-diff/).

If your cluster is newer than your ct and a valid field is reported as `unknown-field`, pass `--validate=false`.

## See also

- [Values](/ct/values/) — how the layers merge
- [Diagnostics and exit codes](/ct/diagnostics/) — what each code means
- [`ct template`](/ct/cmd-template/) — print the manifests
