---
title: "dev()"
description: Declare a dev target — a workload to develop against on a Kubernetes cluster.
---

The `dev()` function declares a **dev target** — a Kubernetes workload you want to develop against.
Each call registers a target that CT will patch, port-forward, sync files to, and optionally attach a terminal.

## Signature

```ts skip="type signature"
function dev(name: string, options: DevTargetOptions): void
```

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | yes | Workload name. If the name matches a resource from `main.ct`, the selector is resolved automatically. |
| `options` | `DevTargetOptions` | yes | Target configuration object. |

Returns `void` — the call registers the target internally; there is no return value.

## DevTargetOptions

```ts skip="type signature"
interface DevTargetOptions {
  selector?:   Record<string, string>;
  container?:  string;
  sync?:       SyncRule[];
  ports?:      (number | [number, number])[];
  terminal?:   string;
  probes?:     boolean;
  replicas?:   number;
  env?:        EnvVar[];
  workingDir?: string;
  image?:      string;
  command?:    string[];
}
```

### Fields

#### `selector`

```ts skip="type signature"
selector?: Record<string, string>
```

Manual label selector used to find pods. When omitted, CT automatically extracts `spec.selector.matchLabels` from the Deployment/StatefulSet/DaemonSet/ReplicaSet named `name` in your rendered `main.ct` output.

A `Job` normally needs it, because Kubernetes generates the selector of a Job only in the cluster: pass the labels of its pod template. Also use this for external resources not defined in `main.ct` (operators, shared databases, etc.):

```ts skip="dev.ct"
dev("postgres", {
  selector: { "cnpg.io/cluster": "postgres" },
  ports: [[5432, 5432]],
});
```

#### `container`

```ts skip="type signature"
container?: string
```

Name of the container to target inside the pod. Defaults to the **first container** in the pod spec.
Use this when a pod has multiple containers (e.g. sidecars) and you want to patch a specific one.

```ts skip="dev.ct"
dev("api", {
  container: "app",
  command: ["npm", "run", "dev"],
});
```

#### `sync`

```ts skip="type signature"
sync?: SyncRule[]
```

File sync rules — stream file changes from your local machine into the running container.
See [`SyncRule`](#syncrule) below.

```ts skip="dev.ct"
dev("api", {
  sync: [{
    from: "./src",
    to: "/app/src",
    exclude: ["/node_modules", "/.git", "*.log"],
  }],
});
```

#### `ports`

```ts skip="type signature"
ports?: (number | [number, number])[]
```

Port forwarding rules. Each entry is either:

- A single `number` — same port for both local and remote (e.g. `9229` → `localhost:9229 → container:9229`).
- A tuple `[local, remote]` — different local and remote ports.

Ports are forwarded with **automatic reconnect** when pods restart.

```ts skip="dev.ct"
dev("api", {
  ports: [
    [3000, 8080],   // localhost:3000 → container:8080
    9229,            // localhost:9229 → container:9229 (same port)
  ],
});
```

#### `terminal`

```ts skip="type signature"
terminal?: string
```

Shell command to execute in an attached terminal session. Only **one target** can have a terminal — the first target with `.terminal` set gets attached. When a terminal is active, log streaming is disabled (terminal takes over stdout).

```ts skip="dev.ct"
dev("api", {
  terminal: "npm install && bash",
});
```

If `workingDir` is also set, the terminal command is prefixed with `cd <workingDir> &&`.

#### `probes`

```ts skip="type signature"
probes?: boolean  // default: false
```

Whether to keep startup, readiness and liveness probes on the workload. Default is `false` — probes are **removed** during dev mode to prevent Kubernetes from restarting your dev container while you're working.

```ts skip="dev.ct"
dev("api", {
  probes: true, // keep probes active
});
```

#### `replicas`

```ts skip="type signature"
replicas?: number
```

Override the replica count for the workload. Useful for scaling down to a single replica during development.

```ts skip="dev.ct"
dev("api", {
  replicas: 1,
});
```

#### `env`

```ts skip="type signature"
env?: EnvVar[]
```

Add or override environment variables on the target container. See [`EnvVar`](#envvar) below.

```ts skip="dev.ct"
dev("api", {
  env: [
    { name: "NODE_OPTIONS", value: "" },
    { name: "DEBUG", value: "app:*" },
  ],
});
```

#### `workingDir`

```ts skip="type signature"
workingDir?: string
```

Override the container's working directory. Also affects the terminal command — if both `terminal` and `workingDir` are set, the terminal session starts with `cd <workingDir>`.

```ts skip="dev.ct"
dev("api", {
  workingDir: "/app",
  terminal: "bash",
  // effective terminal command: cd "/app" && bash
});
```

#### `image`

```ts skip="type signature"
image?: string
```

Override the container image. Useful when the production image is too minimal for development (e.g. missing shell, node, etc.).

```ts skip="dev.ct"
dev("api", {
  image: "node:20-bookworm",
  command: ["npm", "run", "dev"],
});
```

#### `command`

```ts skip="type signature"
command?: string[]
```

Override the container entrypoint command. Replaces `spec.containers[].command` on the patched workload.

```ts skip="dev.ct"
dev("api", {
  command: ["npm", "run", "dev"],
});
```

---

## Sub-types

### SyncRule

```ts skip="type signature"
interface SyncRule {
  from:      string;    // local directory path (relative to project root)
  to:        string;    // absolute path inside the container
  exclude?:  string[];  // glob patterns to exclude
  polling?:  boolean;   // use polling instead of fsnotify (default: false)
}
```

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `from` | `string` | yes | Local directory to sync from (relative to project root). |
| `to` | `string` | yes | Absolute path inside the container to sync to. |
| `exclude` | `string[]` | no | Glob patterns to exclude from sync (e.g. `/node_modules`, `/.git`). |
| `polling` | `boolean` | no | Use polling mode instead of fsnotify. Useful for network filesystems or Docker Desktop volumes. Default: `false`. |

Sync sends `tar` archives through the Kubernetes exec API; it does not need `kubectl`, but the container needs `tar`:

- **Initial sync** — full directory tar streamed on startup.
- **Incremental sync** — fsnotify watches for changes, 300ms debounce, only changed files are synced.

### PortRule

```ts skip="type signature"
// As passed to dev():
type PortInput = number | [local: number, remote: number];

// Parsed internally:
interface PortRule {
  local:  number;
  remote: number;
}
```

When a single number is passed, both `local` and `remote` are set to that value.

### EnvVar

```ts skip="type signature"
interface EnvVar {
  name:   string;  // environment variable name
  value:  string;  // environment variable value
}
```

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | yes | Environment variable name. Must be non-empty. |
| `value` | `string` | yes | Environment variable value. Can be empty string. |

---

## Selector resolution

When you write `dev("api", { ... })` **without** a `selector`, CT automatically:

1. Finds the workload named `"api"` in the rendered `main.ct` output.
2. Extracts `spec.selector.matchLabels` from the Deployment / StatefulSet / DaemonSet / ReplicaSet.
3. Uses those labels to find running pods.

Supported workload kinds: `Deployment`, `StatefulSet`, `DaemonSet`, `ReplicaSet`, `Job`.

CT patches a `Job` like the other kinds, but a Job normally has no `spec.selector.matchLabels` in `main.ct`, so pass `selector` with the labels of its pod template. Without it `ct dev` stops with an error.

For external resources, pass `selector` explicitly too.

## Workload patching

For each dev target, CT patches the rendered workload before applying to the cluster:

| What | Behavior |
| --- | --- |
| Probes | Removed unless `probes: true` |
| Replicas | Overridden if `replicas` is set |
| Command | Replaced if `command` is set |
| Env | Merged/overridden if `env` is set |
| Image | Replaced if `image` is set |
| Working directory | Replaced if `workingDir` is set |

All patches target the container specified by `container` (or the first container by default).

## Full example

```ts skip="dev.ct"
dev("api", {
  replicas: 1,
  image: "node:20-bookworm",
  command: ["npm", "run", "dev"],
  workingDir: "/app",
  env: [
    { name: "NODE_OPTIONS", value: "--inspect=0.0.0.0:9229" },
    { name: "DEBUG", value: "app:*" },
  ],
  sync: [
    { from: "./", to: "/app", exclude: ["/node_modules", "/.git", "/dist"] },
  ],
  ports: [
    [3000, 8080],
    9229,
  ],
  terminal: "npm install && bash",
  probes: false,
});
```
