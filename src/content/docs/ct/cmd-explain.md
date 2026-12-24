---
title: ct explain
description: Look up the fields of a Kubernetes kind, or the exports of a package and the options of its factories, without a cluster.
---

Look up what you can write in `main.ct`: the fields of a built-in Kubernetes kind, or the exports of a package and the options of its factories.

```bash
ct explain Deployment.spec.strategy
ct explain github.com/cloudticon/k8s-factories@v1.1.0 app.web
```

## Usage

```text
ct explain <Kind>[.<field>...] | <package> [<export>] [flags]
```

| Argument | Required | Description |
| --- | --- | --- |
| `Kind[.field...]` | one of the two | A built-in kind, optionally with a path to a field. |
| `package` | one of the two | A package address, written as in an import. |
| `export` | no | An export of the package. Use a dot for a member: `app.web`. |

## Flags

| Flag | Short | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--api-version` | — | `string` | *(newest stable)* | `apiVersion` of the kind when it is served under several, e.g. `autoscaling/v1` |
| `--output` | `-o` | `string` | `text` | Output format: `text` or `json` |

## Fields of a kind

```bash
ct explain Deployment.spec.strategy
```

```text
KIND:       Deployment
VERSION:    apps/v1

FIELD: spec.strategy <DeploymentStrategy>

DESCRIPTION:
    strategy to use to replace existing Deployment pods with new ones.

FIELDS:
  rollingUpdate  <RollingUpdateDeployment>
    rollingUpdate config params. Present only if type = RollingUpdate.

  type  <string>
    type of deployment. Can be "Recreate" or "RollingUpdate". Default is RollingUpdate.
```

The fields come from the same Kubernetes types that ct validates against, so no cluster and no network is needed. Required fields are marked `-required-`.

Kinds are case-insensitive, and list indexes are ignored. You can paste the path from an error message:

```bash
ct explain "deployment.spec.template.spec.containers[0]"
```

A wrong name gives exit code 2 and the closest match:

```bash
ct explain Deployment.spec.replcas
```

```text
Error: spec.replcas: Deployment.spec has no field "replcas" [unknown-field]
  hint: did you mean "replicas" (`ct explain Deployment.spec.replicas`)? fields of Deployment.spec: minReadySeconds, paused, progressDeadlineSeconds, replicas, revisionHistoryLimit, scheduling, selector, strategy, template
```

Custom resources are not covered.

## Exports of a package

```bash
ct explain github.com/cloudticon/k8s-factories@v1.1.0
```

The list below is shortened:

```text
PACKAGE:    github.com/cloudticon/k8s-factories@v1.1.0
SOURCE:     /home/me/.ct/cache/github.com/cloudticon/k8s-factories@v1.1.0

EXPORTS:
  app                     object    /home/me/.ct/cache/github.com/cloudticon/k8s-factories@v1.1.0/app.ct:352
    app.web               factory   /home/me/.ct/cache/github.com/cloudticon/k8s-factories@v1.1.0/app.ct:203
    app.worker            factory   /home/me/.ct/cache/github.com/cloudticon/k8s-factories@v1.1.0/app.ct:248
...
  expose                  object    /home/me/.ct/cache/github.com/cloudticon/k8s-factories@v1.1.0/expose.ct:75
    expose.http           factory   /home/me/.ct/cache/github.com/cloudticon/k8s-factories@v1.1.0/expose.ct:39
    expose.ingress        factory   /home/me/.ct/cache/github.com/cloudticon/k8s-factories@v1.1.0/expose.ct:55
```

| Kind of export | Meaning |
| --- | --- |
| `factory` | A function that describes its input. ct can list its options. |
| `function` | Any other function. |
| `object` | A value with functions among its members. |
| `constant` | Everything else. |

TypeScript types are not listed, because they do not exist at runtime.

## Options of a factory

```bash
ct explain github.com/cloudticon/k8s-factories@v1.1.0 app.web
```

Also shortened:

```text
PACKAGE:    github.com/cloudticon/k8s-factories@v1.1.0
EXPORT:     app.web <factory>
SOURCE:     /home/me/.ct/cache/github.com/cloudticon/k8s-factories@v1.1.0/app.ct:203

OPTIONS:
  NAME              TYPE                       REQUIRED  DEFAULT  DESCRIPTION
  name              string                     yes       -        -
  image             string                     yes       -        -
  command           string[]                   no        -        -
  args              string[]                   no        -        -
  ports             map[string]integer         no        -        Named container ports: `{ http: 3000 }`. The Service exposes the same names.
...
  replicas          integer                    no        -        Fixed number of pods (default 1); not together with scaling.
  scaling           object                     no        -        HPA and PDB instead of fixed replicas.
  scaling.min       integer                    yes       -        -
  scaling.max       integer                    yes       -        -
```

`REQUIRED` is about the object that holds the option: `scaling.min` is required only when you set `scaling`.

For an export that is not a factory, ct prints the file and line of its definition. Read the signature there:

```bash
ct explain github.com/cloudticon/k8s@v1.36.2 deployment
```

```text
PACKAGE:    github.com/cloudticon/k8s@v1.36.2
EXPORT:     deployment <function>
SOURCE:     /home/me/.ct/cache/github.com/cloudticon/k8s@v1.36.2/resources/apps/v1.ts:1479
```

The package comes from the package cache and is downloaded only when it is not there. If `ct.lock` in the current directory pins it, ct reads the pinned copy.

## JSON output

`-o json` prints one document, for tools and AI agents:

```bash
ct explain Deployment.spec.strategy -o json
ct explain github.com/cloudticon/k8s-factories@v1.1.0 app.web -o json
```

## See also

- [Factories](/patterns/high-level-factories/) — a guide to `k8s-factories`
- [Diagnostics and exit codes](/ct/diagnostics/) — errors that point to `ct explain`
