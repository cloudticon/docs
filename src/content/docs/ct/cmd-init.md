---
title: ct init
description: Create a new CT project with main.ct, values.json and instructions for AI coding agents.
---

Create a new project that renders right away.

```bash
ct init my-app
```

```text
Initialized ct project in my-app/ (main.ct, values.json, AGENTS.md, CLAUDE.md, .gitattributes)
Next: ct check my-app
```

## Usage

```text
ct init [dir] [flags]
```

| Argument | Required | Description |
| --- | --- | --- |
| `dir` | no | Project directory (default: current directory). |

## Flags

| Flag | Short | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--dir` | `-d` | `string` | `"."` | Project directory, the same as the argument |
| `--force` | — | `bool` | `false` | Overwrite an existing `main.ct` and `values.json` |

## Generated files

```text
my-app/
  main.ct         # the Kubernetes objects, in TypeScript
  values.json     # settings, read in the code as Values.<key>
  AGENTS.md       # instructions for AI coding agents
  CLAUDE.md       # imports AGENTS.md for Claude Code
  .gitattributes  # highlights .ct files as TypeScript on GitHub
```

There is no `tsconfig.json`, no `package.json` and no `node_modules`.

`main.ct` deploys one web application with a [factory](/patterns/high-level-factories/):

```ts ct="init"
import { app } from "github.com/cloudticon/k8s-factories@v1.1.0";

// app.web registers a Deployment and a Service, plus a PodDisruptionBudget when
// replicas > 1. Set scaling instead of replicas for a HorizontalPodAutoscaler.
// Pods must run as a non-root user, so the image has to support that.
// Drop down to primitives from github.com/cloudticon/k8s for anything else.
app.web({
  name: Values.name,
  image: Values.image,
  ports: { http: Values.port },
  replicas: Values.replicas,
});
```

`values.json` holds its settings:

```json ct="init" file="values.json"
{
  "name": "web-app",
  "image": "nginxinc/nginx-unprivileged:1.27",
  "port": 8080,
  "replicas": 2
}
```

`AGENTS.md` describes the work loop, the commands, the exit codes and the diagnostic codes, so an agent can work on the project without other documentation.

## Existing files

`ct init` does not overwrite your work:

- If `main.ct` or `values.json` exists, the command stops. `--force` replaces both.
- An existing `AGENTS.md`, `CLAUDE.md` or `.gitattributes` is always kept, also with `--force`.

## What's next

1. Validate the project with [`ct check`](/ct/cmd-check/).
2. Edit `main.ct` and `values.json`. See [Values](/ct/values/).
3. Print the manifests with [`ct template`](/ct/cmd-template/).
4. Pin the imported packages with [`ct lock`](/ct/lock-and-vendor/).
5. Preview with [`ct diff`](/ct/cmd-diff/) and deploy with [`ct apply`](/ct/cmd-apply/).
