---
title: Diagnostics and exit codes
description: The exit codes of ct, the format of its errors, and the meaning of every diagnostic code.
---

Every error that ct reports is a diagnostic: a message with a stable code and, when it is known, the place in your code and a hint. Scripts and AI agents can match on the exit code and the diagnostic code.

## Exit codes

| Exit code | Meaning | What to do |
| --- | --- | --- |
| 0 | Success | — |
| 1 | The `.ct` code, values, manifests, lock or Release files are wrong, or the cluster refused one of the objects | Fix what the diagnostic points at |
| 2 | Wrong use of ct: arguments, flags, unknown command | Fix the call. The hint shows the usage line and an example |
| 3 | Cluster error: no connection, a failed login, `namespace-not-found`, `release-locked` | Check the cluster, the kubeconfig and `--context` |

When the cluster refuses a single object during `ct apply` or `ct diff`, the diagnostic points at the line that registered it and the exit code is 1. That includes `forbidden`, `not-owned`, `field-conflict` and a change to an immutable field. Match on the diagnostic code to tell these apart.

## Read a diagnostic

This example is wrong on purpose. The container has `port` instead of `ports`, which gives the code `unknown-field`:

```ts ct="web" error="unknown-field"
import { deployment } from "github.com/cloudticon/k8s@v1.36.2";

const labels = { app: "web" };

deployment({
  name: "web",
  selector: { matchLabels: labels },
  template: {
    metadata: { labels },
    spec: {
      containers: [
        {
          name: "web",
          image: "ghcr.io/acme/web:1.4.0",
          port: [{ containerPort: 8080 }],
        },
      ],
    },
  },
});
```

```bash
ct template web . --namespace shop
```

```text
Error: main.ct:5:11: Deployment "web" (namespace "shop"): spec.template.spec.containers[0].port: unknown field [unknown-field]
  hint: check the field name and nesting with `ct explain Deployment.spec.template.spec.containers`; if your cluster is newer than this ct build, pass --validate=false
```

The parts are, in order:

- `main.ct:5:11` is the call that registered the object,
- the object and the path of the field,
- the message and, in brackets, the code,
- a hint.

ct reports all validation problems of a render at once.

### JSON

`--error-format json` prints the same diagnostics to stderr as JSON. The exit code does not change.

```bash
ct template web . --namespace shop --error-format json
```

```json
{
  "errors": [
    {
      "code": "unknown-field",
      "message": "unknown field",
      "file": "main.ct",
      "line": 5,
      "column": 11,
      "resource": "Deployment \"web\" (namespace \"shop\")",
      "path": "spec.template.spec.containers[0].port",
      "hint": "check the field name and nesting with `ct explain Deployment.spec.template.spec.containers`; if your cluster is newer than this ct build, pass --validate=false"
    }
  ]
}
```

Only `code` and `message` are always present. An error thrown by code also has a `stack`. [`ct check`](/ct/cmd-check/#json-output) prints its own document to stdout.

## Code and values

| Code | Meaning |
| --- | --- |
| `syntax` | The source does not parse. |
| `import` | An import cannot be resolved or downloaded, or is not available offline. |
| `import-outside-package` | An import leaves its package: `../`, an absolute path, a symlink out, or an unsupported file type. |
| `async-not-supported` | The code uses `async` or `await`. Rendering is synchronous. |
| `runtime` | The code threw an error. |
| `timeout` | The render ran longer than 1 minute. |
| `memory-limit` | The render used more than 1 GiB of additional memory. |
| `values` | A values file is missing or invalid, or a `--set` cannot be parsed. |
| `unknown-values-key` | The code read a key that no values file or `--set` declares. See [Values](/ct/values/#undeclared-keys-are-errors). |
| `invalid-input` | A factory rejected its arguments, for example an unknown option. |

This call is wrong on purpose too. `app.web` has no option `replica`, which gives `invalid-input`:

```ts ct="factory" error="invalid-input"
import { app } from "github.com/cloudticon/k8s-factories@v1.1.0";

app.web({
  name: "web",
  image: "ghcr.io/acme/web:1.4.0",
  ports: { http: 8080 },
  replica: 2,
});
```

The error points at your call, and [`ct explain`](/ct/cmd-explain/#options-of-a-factory) lists the options that exist. The stack is shortened here:

```text
Error: main.ct:3:8: replica: unknown field "replica" [invalid-input]
...
    at main.ct:3:8
  hint: did you mean "replicas"?
```

## Manifests

| Code | Meaning |
| --- | --- |
| `duplicate-resource` | Two objects have the same kind, namespace and name. |
| `invalid-resource` | An object is not a valid Kubernetes object. |
| `unknown-kind` | The kind is not known, or the cluster has no CRD for it. |
| `unknown-field` | The schema has no such field. |
| `invalid-value` | A value has the wrong type or is not allowed, or an immutable field would change. |
| `missing-field` | A required field is missing. |

ct validates built-in kinds against the Kubernetes types it was built with. A custom resource is checked against its schema when the factory that wrote it brings one; otherwise only its metadata is checked.

## Cluster

| Code | Meaning | Fix |
| --- | --- | --- |
| `namespace-not-found` | The target namespace does not exist. | Pass `--create-namespace`, or render a Namespace in `main.ct`. |
| `forbidden` | The cluster refused access. | Check `--context` and the RBAC of the user. |
| `not-owned` | The object exists and does not belong to this release. | Pass [`--adopt`](/ct/cmd-apply/#objects-that-already-exist) if this release should own it. |
| `field-conflict` | Another field manager owns fields that the code sets. | Stop setting them, or pass [`--force-conflicts`](/ct/cmd-apply/#field-conflicts). |
| `empty-render` | The render has no objects, and applying it would prune the whole release. | Fix the directory or the values. To remove a release, use [`ct delete`](/ct/cmd-delete/). |
| `release-locked` | Another ct run is working on the release. | Wait and retry. |

## Packages and lock

| Code | Meaning |
| --- | --- |
| `version-conflict` | One package is imported at several versions. |
| `lock-mismatch` | `ct.lock` is missing or does not match the imports. |
| `package-hash-mismatch` | The files of a package differ from `ct.lock`. |
| `ct-version-mismatch` | Another version of ct wrote `ct.lock`. |

[Pin and vendor packages](/ct/lock-and-vendor/#errors) lists the fixes.

## GitOps and package images

| Code | Meaning |
| --- | --- |
| `invalid-release` | A Release file is not valid, or two releases render to the same directory. |
| `secret-data` | `ct render` found a Secret with `data` or `stringData`. |
| `render-output-too-large` | The rendered result of a package image is larger than 4 MiB after compression. |

See [Render Release files](/ct/render-and-releases/) and [Build images and use CtRelease](/ct/ctrelease-controller/).

## Other

| Code | Meaning |
| --- | --- |
| `usage` | ct was called with wrong arguments or flags. The exit code is 2. |
| `error` | Anything else. |

## See also

- [`ct check`](/ct/cmd-check/) — find problems before you apply
- [CLI Overview](/ct/cli-overview/) — global flags and troubleshooting
