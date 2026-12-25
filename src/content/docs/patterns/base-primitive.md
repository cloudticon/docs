---
title: Base Primitive – resource()
description: The resource() function defines a typed factory for any Kubernetes kind, including custom resources.
---

`resource()` is the foundational primitive of the `cloudticon/k8s` package.
It defines a **factory for one Kubernetes kind**. The factories of built-in kinds, such as `deployment` and `service`, are made with it, and you use it for custom resources.

`resource()` does not create the CustomResourceDefinition. The CRD comes from the operator that owns it and must be installed in the cluster.

## Minimal example

```ts ct="cache"
import { resource, z } from "github.com/cloudticon/k8s@v1.36.2";

const cache = resource("infra.example.com/v1", "Cache", {
  spec: {
    image: z.string(),
    size: z.enum(["small", "medium", "large"]).optional(),
  },
});

cache({ name: "redis", image: "redis:7.4", size: "small" });
```

Calling `cache` registers the object, and ct renders it:

```yaml
apiVersion: infra.example.com/v1
kind: Cache
metadata:
  labels:
    app.kubernetes.io/managed-by: ct
    ct.cloudticon.com/instance: my-app
  name: redis
spec:
  image: redis:7.4
  size: small
```

`name`, `namespace`, `labels` and `annotations` go to `metadata`; the other arguments go to `spec`.

## Signature

```ts skip="type signature"
resource(apiVersion: string, kind: string, options: ResourceOpts)
```

| Option | Type | Description |
| --- | --- | --- |
| `spec` | fields described with `z` | Fields rendered under `spec`. |
| `topLevel` | fields described with `z` | Fields next to `metadata`, for kinds such as ConfigMap (`data`). |
| `scope` | `"Namespaced"` \| `"Cluster"` | Default `"Namespaced"`. Objects of a `"Cluster"` kind get no namespace. |
| `status` | fields described with `z` | State written by the controller. ct does not check it. |
| `shortNames` | `string[]` | Metadata of the factory; it does not change the manifest. |

All options are optional. Give `spec`, `topLevel` or both.

```ts ct="top-level"
import { resource, z } from "github.com/cloudticon/k8s@v1.36.2";

const tier = resource("infra.example.com/v1", "Tier", {
  scope: "Cluster",
  topLevel: { weight: z.number() },
});

tier({ name: "gold", weight: 100 });
```

## Describing fields: `z`

`z` is a small schema builder in `cloudticon/k8s`. It looks similar to the Zod library, but it is not Zod and has only these types:

| Schema | Accepts |
| --- | --- |
| `z.string()` | a string |
| `z.number()` | an integer |
| `z.boolean()` | `true` or `false` |
| `z.intOrString()` | an integer or a string, e.g. a port or `"25%"` |
| `z.enum(["a", "b"])` | one of the listed strings |
| `z.array(item)` | a list |
| `z.record(value)` | an object with any keys |
| `z.object({ … })` | an object with exactly these fields |
| `z.unknown()` | anything |

Each has `.optional()`, `.default(value)` and `.describe(text)`. A field with `.default(value)` may be left out, but the value is **not** written to the manifest: the API server fills in the default that the CRD has.

## When mistakes are caught

- **In the editor**, TypeScript types from `resource()` underline a wrong field or type.
- **At render**, ct checks each object against the schema. ct itself does not check TypeScript types, it only removes them.

This example is wrong on purpose and fails with the code `invalid-value`:

```ts ct="wrong-type" error="invalid-value"
import { resource, z } from "github.com/cloudticon/k8s@v1.36.2";

const cache = resource("infra.example.com/v1", "Cache", {
  spec: { image: z.string() },
});

cache({ name: "redis", image: 7 });
```

```text
Error: main.ct:7:6: Cache "redis": spec.image: expected a string, got a number [invalid-value]
  hint: convert it in code with String(...), quote it in the values file, or pass it with --set-string
```

`ct template`, `ct check`, `ct diff` and `ct apply` all run this check, before anything reaches the cluster. The codes are described in [Diagnostics](/ct/diagnostics/).

## `spec` vs `status`

| Concern | `spec` | `status` |
| --- | --- | --- |
| Author | You, in `main.ct` | Controller / operator |
| Content | Desired state | Observed state |
| In the rendered manifest | Yes | No |

Golden rule: **users write `spec`, controllers write `status`**.

## API versions

The version in `apiVersion` must be one the installed CRD serves. While a CRD serves two versions, define a factory for each:

```ts ct="versions"
import { resource, z } from "github.com/cloudticon/k8s@v1.36.2";

const cacheV1 = resource("infra.example.com/v1", "Cache", {
  spec: { image: z.string() },
});
const cacheV2 = resource("infra.example.com/v2", "Cache", {
  spec: { engine: z.object({ image: z.string() }) },
});

cacheV1({ name: "sessions", image: "redis:7.4" });
cacheV2({ name: "queue", engine: { image: "redis:7.4" } });
```

## Generate factories from a CRD

For a CRD you did not write, generate the module instead of typing the fields by hand:

```bash
ct gen crd ./crds -o resources --import github.com/cloudticon/k8s@v1.36.2
```

## Built-in kinds

`cloudticon/k8s` has a factory for each kind of the built-in groups such as `v1`, `apps/v1`, `batch/v1` and `networking.k8s.io/v1`. Their arguments are the fields of the Kubernetes API, without shortcuts: a Deployment needs its `selector` and `template`.

```ts ct="built-in"
import { deployment, service } from "github.com/cloudticon/k8s@v1.36.2";

const labels = { app: "web" };

deployment({
  name: "web",
  replicas: 2,
  selector: { matchLabels: labels },
  template: {
    metadata: { labels },
    spec: {
      containers: [{ name: "web", image: "nginx:1.29", ports: [{ name: "http", containerPort: 80 }] }],
    },
  },
});

service({
  name: "web",
  selector: labels,
  ports: [{ port: 80, targetPort: "http" }],
});
```

The tag names the Kubernetes version: `v1.36.2` has the kinds of Kubernetes 1.36. `ct explain Deployment.spec` shows the fields of a kind.

If you do not want to write `selector` and `template` for every app, use the [High-level Factories](/patterns/high-level-factories/) or build your own [Factory Helpers](/patterns/factory-helpers/).
