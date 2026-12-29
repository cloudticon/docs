---
title: Install
description: Install, update, and verify CT — all supported methods, platforms, and troubleshooting.
---

## Install methods

### Official installer (recommended)

```bash
curl -fsSL https://cloudticon.com/install.sh | sudo sh
```

The script detects your OS and architecture, downloads the matching binary, and places it in `/usr/local/bin/ct`.

Helm's [chart-testing](https://github.com/helm/chart-testing) is also called `ct`. If the installer finds another program at that path, it stops and changes nothing. To keep both, install Cloudticon ct in another directory:

```bash
curl -fsSL https://cloudticon.com/install.sh | sudo CT_INSTALL_DIR=/opt/cloudticon/bin sh
```

Both programs keep the name `ct`, so the one whose directory comes first in `PATH` runs. To replace the other program, use `CT_FORCE=1` instead of `CT_INSTALL_DIR`.

### Via `go install`

If you already have a Go toolchain (1.27+; Go 1.21 and newer downloads the required version itself):

```bash
go install github.com/cloudticon/ct/cmd/ct@latest
```

The binary lands in `$GOPATH/bin` (usually `~/go/bin`). Make sure it is in your `PATH`.

### Build from source

```bash
git clone https://github.com/cloudticon/ct.git
cd ct
go build -o ct ./cmd/ct
sudo mv ct /usr/local/bin/
```

## Update

Re-run the same install command you used originally — the installer overwrites the existing binary:

```bash
curl -fsSL https://cloudticon.com/install.sh | sudo sh
```

For `go install`, simply run the command again — Go fetches the latest tag:

```bash
go install github.com/cloudticon/ct/cmd/ct@latest
```

## Uninstall

Remove the binary and the local cache:

```bash
sudo rm "$(which ct)"
rm -rf ~/.ct
```

## From zero to dev in 60 seconds

### 1. Scaffold a project

```bash
ct init my-app
cd my-app
```

This creates a minimal project:

```text
my-app/
  main.ct         # resource definitions (TypeScript syntax)
  values.json     # configurable values
  AGENTS.md       # instructions for AI coding agents
  CLAUDE.md       # imports AGENTS.md
  .gitattributes  # marks .ct files as TypeScript
```

### 2. Define your workload

Edit `main.ct` — a few lines of TypeScript replace a hundred lines of YAML:

```ts ct="my-app"
import { app, expose, probe } from "github.com/cloudticon/k8s-factories@v1.1.0";

const api = app.web({
  name: "api",
  image: Values.image,
  replicas: Values.replicas,
  ports: { http: Values.port },
  probes: probe.http("/health"),
  resources: "small",
});

expose.ingress({
  name: "api",
  hosts: [Values.host],
  routes: { "/": api },
});
```

`Values` is what `values.json` declares:

```json ct="my-app" file="values.json"
{
  "image": "ghcr.io/acme/api:1.4.2",
  "replicas": 3,
  "port": 3000,
  "host": "api.example.com"
}
```

`app.web` and `expose.ingress` come from [k8s-factories](/patterns/high-level-factories/). The pods run as a non-root user, so the image has to support that. For full control over every field, use the primitives from [`github.com/cloudticon/k8s`](/patterns/base-primitive/).

### 3. Preview rendered manifests

Check the project first. `ct check` renders and validates it with every values file and needs no cluster:

```bash
ct check
```

```text
values.json  ok
```

Then print the manifests. The first argument is the release name:

```bash
ct template my-app . --namespace default
```

CT bundles `main.ct`, evaluates it against `values.json`, validates every object against the Kubernetes API types, and prints YAML to stdout — **17 lines of CT become 117 lines of YAML**. Review the output before touching the cluster.

<details>
<summary><strong>Show generated YAML</strong></summary>

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  labels:
    app.kubernetes.io/managed-by: ct
    ct.cloudticon.com/instance: my-app
  name: api
  namespace: default
spec:
  maxUnavailable: 1
  selector:
    matchLabels:
      app: api
---
apiVersion: v1
kind: Service
metadata:
  labels:
    app: api
    app.kubernetes.io/managed-by: ct
    ct.cloudticon.com/instance: my-app
  name: api
  namespace: default
spec:
  ports:
    - name: http
      port: 3000
      targetPort: http
  selector:
    app: api
---
apiVersion: apps/v1
kind: Deployment
metadata:
  labels:
    app: api
    app.kubernetes.io/managed-by: ct
    ct.cloudticon.com/instance: my-app
  name: api
  namespace: default
spec:
  replicas: 3
  selector:
    matchLabels:
      app: api
  strategy:
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
    type: RollingUpdate
  template:
    metadata:
      labels:
        app: api
    spec:
      containers:
        - image: ghcr.io/acme/api:1.4.2
          livenessProbe:
            failureThreshold: 3
            httpGet:
              path: /health
              port: http
            periodSeconds: 20
            timeoutSeconds: 3
          name: api
          ports:
            - containerPort: 3000
              name: http
          readinessProbe:
            failureThreshold: 3
            httpGet:
              path: /health
              port: http
            periodSeconds: 10
            timeoutSeconds: 3
          resources:
            limits:
              memory: 256Mi
            requests:
              cpu: 50m
              memory: 128Mi
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop:
                - ALL
          startupProbe:
            failureThreshold: 24
            httpGet:
              path: /health
              port: http
            periodSeconds: 5
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  labels:
    app.kubernetes.io/managed-by: ct
    ct.cloudticon.com/instance: my-app
  name: api
  namespace: default
spec:
  rules:
    - host: api.example.com
      http:
        paths:
          - backend:
              service:
                name: api
                port:
                  number: 3000
            path: /
            pathType: Prefix
```

</details>

### 4. Start developing on-cluster

Create a `dev.ct` file to configure your dev loop:

```ts skip="dev.ct: configures ct dev, renders nothing"
config({
  namespace: "my-app-dev",
});

dev("api", {
  command: ["npm", "run", "dev"],
  sync: [{ from: "./src", to: "/app/src" }],
  ports: [[3000, 3000]],
  terminal: "bash",
});
```

Then run it against a development cluster:

```bash
ct dev --context my-dev-cluster
```

In a terminal, `--context` is optional and the current kubeconfig context is the default. Without a terminal (CI, coding agents) it is required.

CT applies your resources, patches the workload for development (removes probes, overrides command), and starts:

- **File sync** — local changes stream into the container instantly.
- **Port forwarding** — `localhost:3000` hits your running app.
- **Terminal** — drops you into the container shell.
- **Log streaming** — colored output from all dev targets, only when no target sets `terminal`.

Edit code locally, see it live on the cluster — no image rebuilds, no redeploys. See [CT Dev](/ct-dev/overview/) for the full config reference.

### 5. Apply to a cluster (optional)

When ready for a clean deploy without dev mode, look at the changes first:

```bash
ct diff my-app . --namespace default --context my-cluster
```

Then apply them:

```bash
ct apply my-app . --namespace default --context my-cluster
```

`ct apply` uses server-side apply and removes objects that disappeared from the code — no `kubectl` pipe needed. See [`ct diff`](/ct/cmd-diff/) and [`ct apply`](/ct/cmd-apply/).

## Shell completion

`ct completion` generates the script for `bash`, `zsh`, `fish` or `powershell`. For the current bash session:

```bash
source <(ct completion bash)
```

`ct completion bash --help` (or `zsh`, `fish`, `powershell`) shows how to load it for every session.

## Troubleshooting

### `ct: command not found`

1. Restart your shell session or run `source ~/.bashrc` / `source ~/.zshrc`.
2. Check whether the binary exists:

   ```bash
   ls -l /usr/local/bin/ct
   ```

3. If you used `go install`, make sure `$GOPATH/bin` is in `PATH`:

   ```bash
   export PATH="$PATH:$(go env GOPATH)/bin"
   ```

### Permission denied during install

Run the installer with `sudo`:

```bash
curl -fsSL https://cloudticon.com/install.sh | sudo sh
```

If your system policy blocks `sudo`, install via `go install` or build from source into a directory you own.

### Installer hangs or times out

- Verify network access: `curl -I https://raw.githubusercontent.com`.
- Check corporate proxy / VPN settings.
- Try downloading the binary manually from the [GitHub releases](https://github.com/cloudticon/ct/releases) page.

### URL imports fail after install

CT downloads `github.com/…` imports with `git` at render time. If they fail with the `import` diagnostic:

- Check that `git` is installed and can reach the repository over HTTPS.
- Check that the version after `@` is an existing tag or branch. A commit SHA does not work there; [`ct lock`](/ct/lock-and-vendor/) pins imports to commits.
- Download the packages again, ignoring the cache in `~/.ct/cache`:

```bash
ct template my-app . --no-cache
```

## Next steps

- **[CLI Reference](/ct/cli-reference/)** — full command and flag guide.
- **[CT VS Code](/ct-vscode/overview/)** — editor integration and IntelliSense.
- **[K8s Factories](/patterns/base-primitive/)** — reusable resource helpers.
- **[CT Dev](/ct-dev/overview/)** — live development mode on a cluster.
