---
title: Examples
description: From a single custom resource to a full app — four levels of writing main.ct.
---

Each example is a complete `main.ct`. Render it with `ct template my-app .`.

## Level 1: Minimal

One custom resource, with a factory made by [`resource()`](/patterns/base-primitive/):

```ts ct="minimal"
import { resource, z } from "github.com/cloudticon/k8s@v1.36.2";

const cache = resource("infra.example.com/v1", "Cache", {
  spec: {
    image: z.string(),
    size: z.enum(["small", "medium", "large"]).optional(),
  },
});

cache({
  name: "redis",
  image: "redis:7.4",
  size: "small",
});
```

## Level 2: Your own factory

A function that renders a Deployment and a Service with your naming and defaults:

```ts ct="own-factory"
import { deployment, service } from "github.com/cloudticon/k8s@v1.36.2";

function createApi(name: string, image: string, replicas = 2) {
  const app = `app-${name}`;
  const labels = { "app.kubernetes.io/name": app };

  deployment({
    name: app,
    labels,
    replicas,
    selector: { matchLabels: labels },
    template: {
      metadata: { labels },
      spec: {
        containers: [
          {
            name: "api",
            image,
            ports: [{ name: "http", containerPort: 8080 }],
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
    name: app,
    labels,
    selector: labels,
    ports: [{ port: 80, targetPort: "http" }],
  });
}

createApi("billing", "ghcr.io/acme/billing:2.1.4");
createApi("users", "ghcr.io/acme/users:1.0.0", 3);
```

[Factory Helpers](/patterns/factory-helpers/) shows how to check the options of such a function.

## Level 3: Shared package

Extract factories to a separate GitHub repo and import them by URL:

```ts ct="shared-package"
import { webService } from "github.com/my-org/k8s-platform@v1.0.0/web-service";

webService({
  name: "billing",
  image: "ghcr.io/my-org/billing:2.1.4",
  replicas: 3,
  ingressHost: "billing.example.com",
});
```

`my-org/k8s-platform` stands for your own repository. [Shared Factories](/patterns/shared-factories/) has its code and the full walkthrough: creating the repo, tagging releases, importing it in several services.

## Level 4: High-level library (`k8s-factories`)

For common apps you do not have to write factories. `app.*` and `expose.*` from [`k8s-factories`](/patterns/high-level-factories/) cover them:

```ts ct="k8s-factories"
import { app, expose, probe } from "github.com/cloudticon/k8s-factories@v1.1.0";

const api = app.web({
  name: "api",
  image: Values.images.api,
  ports: { http: 8080 },
  probes: probe.http("/health"),
  resources: "small",
  scaling: { min: 2, max: 5 },
});

const web = app.web({
  name: "web",
  image: Values.images.web,
  ports: { http: 3000 },
  resources: "small",
});

app.worker({
  name: "worker",
  image: Values.images.api,
  args: ["worker"],
  singleton: true,
});

expose.http({
  name: "shop",
  hosts: [Values.host],
  gateway: { name: "public", namespace: "gateway" },
  routes: { "/": web, "/api": api },
});
```

```json ct="k8s-factories" file="values.json"
{
  "host": "shop.example.com",
  "images": {
    "api": "ghcr.io/acme/shop-api:2.0.0",
    "web": "ghcr.io/acme/shop-web:2.0.0"
  }
}
```

This renders three Deployments, two Services, an autoscaler and a PodDisruptionBudget for `api`, and one `HTTPRoute`.
