---
title: Factory Helpers
description: Build your own app-level factories on top of cloudticon/k8s and check their options.
---

## Why factory helpers

The factories of [`cloudticon/k8s`](/patterns/base-primitive/) take the plain fields of the Kubernetes API.
A factory helper wraps them to encode **naming conventions**, **labels** and **resource limits**, so every team gets the same manifests without copying them.

Before you write one, check whether [`k8s-factories`](/patterns/high-level-factories/) already has it.

## A helper is a function

Put the function in its own file:

```ts ct="web-stack" file="web-stack.ct"
import { deployment, service } from "github.com/cloudticon/k8s@v1.36.2";

export function webStack(opts: {
  name: string;
  image: string;
  replicas?: number;
  port?: number;
}) {
  const labels = { "app.kubernetes.io/name": opts.name };

  deployment({
    name: opts.name,
    labels,
    replicas: opts.replicas ?? 1,
    selector: { matchLabels: labels },
    template: {
      metadata: { labels },
      spec: {
        containers: [
          {
            name: opts.name,
            image: opts.image,
            ports: [{ name: "http", containerPort: opts.port ?? 8080 }],
          },
        ],
      },
    },
  });

  service({
    name: opts.name,
    labels,
    selector: labels,
    ports: [{ port: 80, targetPort: "http" }],
  });
}
```

and call it from `main.ct`:

```ts ct="web-stack"
import { webStack } from "./web-stack";

webStack({ name: "shop", image: "ghcr.io/acme/shop:2.0.0" });
webStack({ name: "blog", image: "ghcr.io/acme/blog:1.3.0", replicas: 2, port: 3000 });
```

Each call renders one Deployment and one Service with the same labels and names.

## Check the options: `defineFactory`

The types in `opts` help only in an editor. ct removes them before it runs the code, so a misspelled option of `webStack` would be ignored without a word. `defineFactory` checks the options each time the function is called:

```ts ct="create-api" file="create-api.ct"
import { defineFactory, deployment, service, z } from "github.com/cloudticon/k8s@v1.36.2";

const quantities = z.object({ cpu: z.string().optional(), memory: z.string().optional() });

export const createApi = defineFactory(
  z.object({
    name: z.string(),
    image: z.string(),
    replicas: z.number().optional().describe("Number of pods (default 2)."),
    resources: z
      .object({ requests: quantities.optional(), limits: quantities.optional() })
      .optional(),
  }),
  (opts) => {
    const name = `app-${opts.name}`;
    const labels = { "app.kubernetes.io/name": name };

    deployment({
      name,
      labels,
      replicas: opts.replicas ?? 2,
      selector: { matchLabels: labels },
      template: {
        metadata: { labels },
        spec: {
          containers: [
            {
              name: "api",
              image: opts.image,
              ports: [{ name: "http", containerPort: 8080 }],
              resources: opts.resources ?? {
                requests: { cpu: "100m", memory: "128Mi" },
                limits: { memory: "512Mi" },
              },
            },
          ],
        },
      },
    });

    service({
      name,
      labels,
      selector: labels,
      ports: [{ port: 80, targetPort: "http" }],
    });
  },
);
```

```ts ct="create-api"
import { createApi } from "./create-api";

createApi({ name: "billing", image: "ghcr.io/acme/billing:2.1.4", replicas: 3 });
```

The next project uses the same `create-api.ct` and is wrong on purpose. It fails with the code `invalid-input`, at the line that made the mistake:

```ts ct="create-api-typo" error="invalid-input"
import { createApi } from "./create-api";

createApi({ name: "billing", image: "ghcr.io/acme/billing:2.1.4", replica: 3 });
```

```text
Error: main.ct:3:10: replica: unknown field "replica" [invalid-input]
    at invalidInput (github.com/cloudticon/k8s@v1.36.2/schema.ts:230:23)
    at checkFields (github.com/cloudticon/k8s@v1.36.2/schema.ts:157:10)
    at checkValue (github.com/cloudticon/k8s@v1.36.2/schema.ts:133:16)
    at checkInput (github.com/cloudticon/k8s@v1.36.2/schema.ts:99:15)
    at github.com/cloudticon/k8s@v1.36.2/schema.ts:109:48
    at main.ct:3:10
  hint: did you mean "replicas"?
```

Set defaults in the function, as above with `opts.replicas ?? 2`. `.default(value)` in a schema only documents the value; it does not fill it in.

In a [shared package](/patterns/shared-factories/), `defineFactory` also lets [`ct explain`](/ct/cmd-explain/) list the options of your factory.

## Composition patterns

- **One helper per domain**: `network.ct`, `storage.ct`, `runtime.ct`.
- **Return what the caller needs**, for example the name of the Service. A call to `deployment()` already registers the object, you do not have to return it.
- **Accept small inputs.** Pass the fields the helper uses, not the whole `Values` object.
- **Keep labels and annotations** inside the helper, not at every call.

## Anti-patterns

- Setting a namespace inside a helper. Leave it to `-n`.
- Different naming conventions across helper files.
- Business logic mixed into the code that builds resources.
- Repeating shared labels at every call.

## Suggested package layout

```text
deploy/
  main.ct
  values.json
  factories/
    api.ct
    networking.ct
  labels.ct
  naming.ct
```

Keep factories small. To use them from several repositories, see
[Shared Factories](/patterns/shared-factories/).
