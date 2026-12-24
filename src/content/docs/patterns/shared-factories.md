---
title: Shared Factories
description: Publish factory helpers on GitHub and reuse them across multiple repositories and teams.
---

[Factory helpers](/patterns/factory-helpers/) become most useful when you move them into a **separate repository**
and import them by URL in every project that needs them.
There is no registry to publish to: a GitHub repository and a version tag are enough.

## How it works

1. Create a repository with your factories (e.g. `github.com/my-org/k8s-platform`).
2. Export functions built on [`cloudticon/k8s`](/patterns/base-primitive/) or [`k8s-factories`](/patterns/high-level-factories/).
3. Tag releases with semver (`v1.0.0`, `v1.1.0`, …).
4. Import by URL in any other repository, pinned to a tag.

```text
my-org/
  k8s-platform/          ← shared factory repo (on GitHub)
    web-service.ct
    database.ct
  billing-service/       ← consumer repo
    main.ct              ← imports from k8s-platform
  user-service/          ← another consumer
    main.ct
```

## Step 1 — Create the shared factory repo

`web-service.ct` renders a Deployment, a Service and, when a host is given, an Ingress:

```ts file="github.com/my-org/k8s-platform@v1.0.0/web-service.ct"
import { defineFactory, deployment, ingress, service, z } from "github.com/cloudticon/k8s@v1.36.2";

export const webService = defineFactory(
  z.object({
    name: z.string(),
    image: z.string(),
    replicas: z.number().optional().describe("Number of pods (default 2)."),
    port: z.number().optional().describe("Port the container listens on (default 8080)."),
    ingressHost: z.string().optional().describe("Host name; without it no Ingress is rendered."),
  }),
  (input) => {
    const { name } = input;
    const labels = { "app.kubernetes.io/name": name };

    deployment({
      name,
      labels,
      replicas: input.replicas ?? 2,
      selector: { matchLabels: labels },
      template: {
        metadata: { labels },
        spec: {
          containers: [
            {
              name,
              image: input.image,
              ports: [{ name: "http", containerPort: input.port ?? 8080 }],
              resources: {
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

    if (input.ingressHost) {
      ingress({
        name,
        labels,
        rules: [
          {
            host: input.ingressHost,
            http: {
              paths: [
                {
                  path: "/",
                  pathType: "Prefix",
                  backend: { service: { name, port: { number: 80 } } },
                },
              ],
            },
          },
        ],
      });
    }
  },
);
```

`defineFactory` checks the options at every call: a misspelled one stops the render with [`invalid-input`](/ct/diagnostics/).

`database.ct` builds on `k8s-factories` instead of the plain Kubernetes fields:

```ts file="github.com/my-org/k8s-platform@v1.0.0/database.ct"
import { defineFactory, z } from "github.com/cloudticon/k8s@v1.36.2";
import { app, env, probe } from "github.com/cloudticon/k8s-factories@v1.1.0";

export const postgres = defineFactory(
  z.object({
    name: z.string(),
    version: z.string(),
    storage: z.string().optional().describe("Size of the volume (default 10Gi)."),
  }),
  ({ name, version, storage }) =>
    app.stateful({
      name,
      image: `postgres:${version}`,
      runAsUser: 999,
      ports: { postgres: 5432 },
      env: {
        PGDATA: "/var/lib/postgresql/data/pgdata",
        POSTGRES_PASSWORD: env.secret(name, "password"),
      },
      probes: probe.exec(["pg_isready", "-U", "postgres"]),
      resources: "medium",
      storage: { "/var/lib/postgresql/data": storage ?? "10Gi" },
    }),
);
```

## Step 2 — Tag a release

```bash
cd k8s-platform
git tag v1.0.0
git push origin v1.0.0
```

Do not move a tag after you pushed it. Consumers who want a guarantee pin the commit and a hash of the files with [`ct lock`](/ct/lock-and-vendor/).

## Step 3 — Import in other repositories

`billing-service/main.ct`:

```ts ct="billing-service"
import { postgres } from "github.com/my-org/k8s-platform@v1.0.0/database";
import { webService } from "github.com/my-org/k8s-platform@v1.0.0/web-service";

webService({
  name: "billing-api",
  image: "ghcr.io/my-org/billing:2.1.4",
  replicas: 3,
  ingressHost: "billing.example.com",
});

postgres({ name: "billing-db", version: "16", storage: "50Gi" });
```

`user-service/main.ct`:

```ts ct="user-service"
import { webService } from "github.com/my-org/k8s-platform@v1.0.0/web-service";

webService({
  name: "user-api",
  image: "ghcr.io/my-org/user-service:1.0.0",
  ingressHost: "users.example.com",
});
```

Both repositories get the same labels, names, resources and Ingress.

To see what a package offers without opening its code, run [`ct explain`](/ct/cmd-explain/):

```bash
ct explain github.com/my-org/k8s-platform@v1.0.0/web-service webService
```

## Upgrading across repos

When the platform team releases `v1.1.0`, change the tag in the import:

```ts ct="upgrade"
import { webService } from "github.com/my-org/k8s-platform@v1.1.0/web-service";

webService({
  name: "user-api",
  image: "ghcr.io/my-org/user-service:1.0.0",
  ingressHost: "users.example.com",
});
```

Then look at what changes in the cluster before you apply it, with [`ct diff`](/ct/cmd-diff/):

```bash
ct diff user-service . -n users --context staging
```

## Multiple platform packages

Large organizations can split factories by domain:

```text
my-org/
  k8s-platform-core/      ← web services, workers
  k8s-platform-data/      ← databases, caches, queues
```

```ts ct="multiple-packages"
import { webService } from "github.com/my-org/k8s-platform-core@v2.0.0/web-service";
import { postgres } from "github.com/my-org/k8s-platform-data@v1.3.0/database";

webService({ name: "billing-api", image: "ghcr.io/my-org/billing:2.1.4" });
postgres({ name: "billing-db", version: "16" });
```

Each package then has its own versions and its own owners.

## Versioning best practices

| Rule | Why |
| --- | --- |
| Tag every release with semver | Consumers pin to an exact version — no surprises. |
| Never break required fields in a patch release | `v1.0.1` must be a drop-in replacement for `v1.0.0`. |
| Add new optional fields in minor releases | `v1.1.0` can add `ingressAnnotations`. |
| Bump major for breaking changes | `v2.0.0` can rename or remove fields. |
| Treat a renamed object as a breaking change | A new `metadata.name` makes ct create one object and prune the other. |
| Keep a changelog focused on inputs and outputs | Consumers care about options and manifests, not internal diffs. |

## Testing shared factories

Factories run inside ct, so test them with ct: render a small project and compare the result with a file in the repository.

```text
k8s-platform/
  web-service.ct
  main.ct                ← test project, calls the factories
  expected.yaml          ← its rendered output
```

```ts ct="package-test"
import { webService } from "./web-service";

webService({ name: "internal", image: "nginx:1.29" });
webService({ name: "public", image: "nginx:1.29", ingressHost: "test.example.com" });
```

```bash
ct template test . > expected.yaml          # once, and after each intended change
ct template test . | diff expected.yaml -   # in CI
```

The same input always renders the same output, so every difference is a real change. Here `expected.yaml` has two Deployments and two Services, but only one Ingress, for `public`.

Run this in CI before you tag a release.
