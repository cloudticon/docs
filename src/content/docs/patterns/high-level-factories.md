---
title: High-level Factories
description: Run apps on Kubernetes with app.*, expose.* and createPlatform from k8s-factories.
---

`k8s-factories` is a library on top of [`cloudticon/k8s`](/patterns/base-primitive/).
One call describes an app; the library renders its Deployment, Service, probes, autoscaling and hardened security settings.

## Quick start

```ts ct="quick-start"
import { app, expose, probe } from "github.com/cloudticon/k8s-factories@v1.1.0";

const api = app.web({
  name: "api",
  image: Values.image,
  ports: { http: 3000 },
  probes: probe.http("/health"),
  resources: "small",
});

expose.ingress({
  name: "api",
  hosts: [Values.host],
  routes: { "/": api },
});
```

```json ct="quick-start" file="values.json"
{
  "image": "ghcr.io/acme/api:1.4.0",
  "host": "api.example.com"
}
```

This renders a `Deployment`, a `Service` and an `Ingress`:

```bash
ct template my-app .
```

Always import a tag. `@v1.1.0` renders the same library code next month; `@master` does not promise that.

## Which factory to use

| Factory | Use it for | Renders |
| --- | --- | --- |
| `app.web` | HTTP services | Deployment (rolling update without downtime), Service for its `ports`; HPA and PodDisruptionBudget with `scaling`; PodDisruptionBudget with `replicas` above 1 |
| `app.worker` | Background processes | Deployment; Service only when it has `ports` |
| `app.job` | One-off tasks, e.g. migrations | Job |
| `app.cron` | Scheduled tasks | CronJob, overlapping runs forbidden by default |
| `app.stateful` | Processes with their own disk | StatefulSet with a volume claim per path in `storage`, headless Service |

```ts ct="all-apps"
import { app, probe } from "github.com/cloudticon/k8s-factories@v1.1.0";

const image = "ghcr.io/acme/shop:2.0.0";

app.web({
  name: "web",
  image,
  ports: { http: 3000 },
  probes: probe.http("/health"),
  resources: "medium",
  scaling: { min: 2, max: 8, cpu: 75 },
});

app.worker({ name: "worker", image, args: ["worker"], singleton: true });

app.job({ name: "migrate", image, args: ["migrate"], activeDeadlineSeconds: 900 });

app.cron({
  name: "cleanup",
  image,
  args: ["cleanup"],
  schedule: "0 3 * * *",
  timeZone: "Etc/UTC",
});

app.stateful({
  name: "redis",
  image: "redis:7.4",
  runAsUser: 999,
  ports: { redis: 6379 },
  probes: probe.tcp("redis"),
  storage: { "/data": "1Gi" },
});
```

- `scaling` replaces `replicas`: setting both is an error. It needs `resources` with requests, because the HPA measures use against them.
- `singleton: true` runs exactly one pod and stops the old one before it starts the new one.
- `storage` takes a size, or `{ size, storageClass, accessMode }`.

## Options every app takes

| Option | Value |
| --- | --- |
| `name`, `image` | Strings, required |
| `command`, `args` | Lists of strings; by default the image's own |
| `ports` | Port name → number, e.g. `{ http: 3000 }`. The Service exposes the same names and numbers |
| `env`, `envFrom` | [Environment variables](#environment-variables) |
| `probes` | [Probes](#probes) |
| `resources` | `"small"`, `"medium"`, `"large"` or `{ requests, limits }` |
| `volumes` | [Mount path → volume](#volumes) |
| `labels`, `annotations`, `podAnnotations` | String → string |
| `imagePullSecrets`, `serviceAccount` | Names of existing objects |
| `runAsUser`, `fsGroup`, `securityContext` | [Security defaults](#security-defaults) |
| `metrics` | `{ port, path }` to scrape; needs a [platform](#set-defaults-once-createplatform) with `monitoring` |
| `patch` | [Any other Kubernetes field](#fields-the-factories-do-not-have-patch) |

`ct explain` prints every option of a factory with its type:

```bash
ct explain github.com/cloudticon/k8s-factories@v1.1.0 app.web
```

See [`ct explain`](/ct/cmd-explain/) for how to list the exports of any package.

The resource presets set a memory limit and no CPU limit:

| Preset | Requests | Limits |
| --- | --- | --- |
| `small` | 50m CPU, 128Mi memory | 256Mi memory |
| `medium` | 250m CPU, 256Mi memory | 512Mi memory |
| `large` | 500m CPU, 512Mi memory | 1Gi memory |

## A misspelled option stops the render

A factory accepts only the options it knows. This example is wrong on purpose; it fails with the code `invalid-input`:

```ts ct="typo" error="invalid-input"
import { app } from "github.com/cloudticon/k8s-factories@v1.1.0";

app.web({ name: "web", image: "nginx:1.29", replcas: 3 });
```

```text
Error: main.ct:3:8: replcas: unknown field "replcas" [invalid-input]
    at invalidInput (github.com/cloudticon/k8s@v1.36.2/schema.ts:230:23)
    at checkFields (github.com/cloudticon/k8s@v1.36.2/schema.ts:157:10)
    at checkValue (github.com/cloudticon/k8s@v1.36.2/schema.ts:133:16)
    at checkInput (github.com/cloudticon/k8s@v1.36.2/schema.ts:99:15)
    at github.com/cloudticon/k8s@v1.36.2/schema.ts:109:48
    at main.ct:3:8
  hint: did you mean "replicas"?
```

A missing required option and a value of the wrong type fail the same way. The check runs when ct renders the package, so `ct check` catches it in CI. The full list of codes is in [Diagnostics](/ct/diagnostics/).

## Environment variables

```ts ct="env"
import { app, config, env, secret } from "github.com/cloudticon/k8s-factories@v1.1.0";

const settings = config("api-settings", { LOG_LEVEL: "info", CACHE_TTL: 300 });
const db = secret("db", { keys: ["DATABASE_URL"] });

app.web({
  name: "api",
  image: "ghcr.io/acme/api:1.4.0",
  ports: { http: 3000 },
  env: {
    NODE_ENV: "production",
    DATABASE_URL: db.key("DATABASE_URL"),
    SMTP_PASSWORD: env.secret("smtp", "password"),
    POD_NAME: env.field("metadata.name"),
  },
  envFrom: [settings, env.secretRef("api-extra")],
});
```

- `config()` renders a ConfigMap with a hash of its content in the name. A changed value gives a new name, so the pods restart with it.
- `secret()` refers to a Secret that already exists and renders nothing by default. `db.key("…")` accepts only the names in `keys`.
- `env.secret`, `env.config` and `env.field` take one value; `env.secretRef` and `env.configRef` take a whole object for `envFrom`.
- A variable set to `null` is left out.

## Probes

| Helper | Sets |
| --- | --- |
| `probe.http("/health")` | Startup, readiness and liveness: HTTP GET on the port named `http` |
| `probe.tcp("redis")` | Startup, readiness and liveness: a TCP connection |
| `probe.exec(["cat", "/tmp/alive"])` | Startup and liveness: a command that exits with 0 |

The second argument of `probe.http` is another port name or number. A port name must be one of the app's `ports`. For different paths, write the probes as Kubernetes has them:

```ts ct="probes"
import { app } from "github.com/cloudticon/k8s-factories@v1.1.0";

app.web({
  name: "api",
  image: "ghcr.io/acme/api:1.4.0",
  ports: { http: 3000 },
  probes: {
    readiness: { httpGet: { path: "/ready", port: "http" }, periodSeconds: 5 },
    liveness: { httpGet: { path: "/healthz", port: "http" }, initialDelaySeconds: 20 },
  },
});
```

## Volumes

`volumes` maps a mount path to a volume:

```ts ct="volumes"
import { app, vol } from "github.com/cloudticon/k8s-factories@v1.1.0";

app.worker({
  name: "reports",
  image: "ghcr.io/acme/reports:1.0.0",
  volumes: {
    "/tmp": vol.emptyDir("1Gi"),
    "/etc/reports": vol.config("reports-config"),
    "/etc/tls": vol.secret("reports-tls"),
    "/data": vol.claim("reports-data"),
  },
});
```

`vol.*` refers to a ConfigMap, Secret or PersistentVolumeClaim that already exists. To have claims created, use `app.stateful` with `storage`.

## Routing: `expose.http` and `expose.ingress`

`expose.http` renders an `HTTPRoute` of the Gateway API, `expose.ingress` an `Ingress`. Both take `hosts` and `routes`, a map from path prefix to app:

```ts ct="routing"
import { app, expose } from "github.com/cloudticon/k8s-factories@v1.1.0";

const web = app.web({ name: "web", image: "ghcr.io/acme/web:3.1.0", ports: { http: 3000 } });
const api = app.web({
  name: "api",
  image: "ghcr.io/acme/api:1.4.0",
  ports: { http: 8080, hooks: 8081 },
});

expose.http({
  name: "shop",
  hosts: ["shop.example.com"],
  gateway: { name: "public", namespace: "gateway" },
  routes: {
    "/": web,
    "/api": api,
    "/webhooks": { app: api, port: "hooks" },
  },
});

expose.ingress({
  name: "shop-internal",
  hosts: ["shop.internal.example.com"],
  className: "nginx",
  tlsSecret: "shop-internal-tls",
  annotations: { "cert-manager.io/cluster-issuer": "letsencrypt" },
  routes: { "/": web },
});
```

A route that names only the app uses the first of its port names in alphabetical order. The Gateway, its TLS certificate and the Ingress controller belong to the cluster; the library does not create them.

`routes` is a plain object, so a conditional route is a conditional spread:

```ts ct="conditional-route"
import { app, expose } from "github.com/cloudticon/k8s-factories@v1.1.0";

const web = app.web({ name: "web", image: "ghcr.io/acme/web:3.1.0", ports: { http: 3000 } });
const admin = app.web({ name: "admin", image: "ghcr.io/acme/admin:3.1.0", ports: { http: 3000 } });

expose.ingress({
  name: "shop",
  hosts: ["shop.example.com"],
  routes: {
    "/": web,
    ...(Values.exposeAdmin ? { "/admin": admin } : {}),
  },
});
```

```json ct="conditional-route" file="values.json"
{
  "exposeAdmin": false
}
```

### Limit who can connect

`policy.allow` renders a `NetworkPolicy`: only the listed apps and namespaces reach the target. Include the namespace of your Gateway or Ingress controller, or its traffic is dropped too.

```ts ct="policy"
import { app, policy } from "github.com/cloudticon/k8s-factories@v1.1.0";

const worker = app.worker({ name: "worker", image: "ghcr.io/acme/worker:1.0.0" });
const api = app.web({ name: "api", image: "ghcr.io/acme/api:1.4.0", ports: { http: 8080 } });

policy.allow(worker, { namespace: "gateway" }).to(api, "http");
```

## Set defaults once: `createPlatform`

`createPlatform` keeps the choices that depend on the cluster in one place and returns `app` with your defaults applied:

```ts ct="platform" file="platform.ct"
import { createPlatform } from "github.com/cloudticon/k8s-factories@v1.1.0";
import { externalSecrets, serviceMonitor } from "github.com/cloudticon/k8s-factories@v1.1.0/adapters";

export const { app } = createPlatform({
  gateway: { name: "public", namespace: "gateway" },
  secrets: externalSecrets({ store: { name: "vault" } }),
  monitoring: serviceMonitor({ interval: "30s" }),
  defaults: {
    imagePullSecrets: ["ghcr"],
    resources: "small",
  },
});
```

```ts ct="platform"
import { expose, secret } from "github.com/cloudticon/k8s-factories@v1.1.0";
import { app } from "./platform";

const db = secret("db", {
  template: {
    DATABASE_URL: (k) => `postgres://${k.username}:${k.password}@postgres:5432/app`,
  },
});

const api = app.web({
  name: "api",
  image: "ghcr.io/acme/api:1.4.0",
  ports: { http: 3000 },
  env: { DATABASE_URL: db.key("DATABASE_URL") },
  metrics: { port: "http" },
});

expose.http({ name: "app", hosts: ["app.example.com"], routes: { "/": api } });
```

| Option | Effect |
| --- | --- |
| `gateway` | The Gateway of every `expose.http` without its own `gateway` |
| `secrets` | What delivers each `secret()`: `externalSecrets(…)` or `infisical(…)`; without it the Secret must already exist |
| `monitoring` | What scrapes apps with `metrics`: `serviceMonitor(…)`; without it nothing |
| `defaults` | Options merged under every app's own options |

`template` builds a value from other keys of the stored secret. It needs a source set in `secrets`.

The example renders a Deployment, a Service, an `ExternalSecret`, an `HTTPRoute` and a `ServiceMonitor`. The cluster needs the CRDs of the last three.

Import `app` from your platform file, not from the library: the library's `app` does not know your defaults. To use one platform in many repositories, publish it as a [shared package](/patterns/shared-factories/).

## Security defaults

Pods run with `runAsNonRoot` and the `RuntimeDefault` seccomp profile; containers drop all capabilities and cannot escalate privileges.

- An image whose `USER` is a name, not a number, needs `runAsUser`.
- `app.stateful` sets `fsGroup` (your `runAsUser`, otherwise 1000), so the process can write to its volume.
- An image that must run as root needs `securityContext: false`, which turns all of this off.

## Fields the factories do not have: `patch`

`patch` merges any Kubernetes field into the result. It has four parts: `workload` (for example the Deployment), `pod`, `container` and `service`.

```ts ct="patch"
import { app } from "github.com/cloudticon/k8s-factories@v1.1.0";

app.web({
  name: "api",
  image: "ghcr.io/acme/api:1.4.0",
  ports: { http: 3000 },
  patch: {
    workload: { revisionHistoryLimit: 3 },
    pod: { terminationGracePeriodSeconds: 60 },
    container: { lifecycle: { preStop: { exec: { command: ["sleep", "5"] } } } },
    service: { sessionAffinity: "ClientIP" },
  },
});
```

In `workload` and `service` the fields of `spec` go at the top level. `null` removes a field. The factory does not check what is inside a part; ct checks the finished object against the Kubernetes API, so a misspelled field there is still an error (`unknown-field`).

For your own factories, see [Factory Helpers](/patterns/factory-helpers/) and [Shared Factories](/patterns/shared-factories/).
