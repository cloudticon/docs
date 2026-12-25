---
title: Render Release files
description: Turn Release files into plain Kubernetes manifests with ct render, commit them, and let Flux or Argo CD apply them.
---

`ct render` reads Release files and writes plain YAML that you commit to a GitOps repository. Flux or Argo CD applies it. Nothing from ct runs in the cluster.

```bash
ct render releases/ -o rendered/ --locked --offline
```

Use it when you want to see the exact manifests in a pull request before they reach a cluster. If you would rather not commit manifests, see [Build images and use CtRelease](/ct/ctrelease-controller/).

## Usage

```text
ct render <release file|dir> -o <dir> [flags]
```

| Flag | Short | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--output` | `-o` | `string` | *(required)* | Directory to write the rendered releases to |
| `--locked` | — | `bool` | `false` | Fail unless every package's `ct.lock` pins exactly its imports |
| `--offline` | — | `bool` | `false` | Never download packages: use `vendor/` or the package cache only |
| `--annotate-source` | — | `bool` | `false` | Annotate every object with the `main.ct` position that created it |

## Repository layout

The package lives with the application. The GitOps repository holds a vendored copy of it, the Release files and the rendered output:

```text
gitops/
  releases/prod/
    app.yaml                             # Release: what to render
    values-prod.yaml                     # values for this cluster
  vendor/github.com/acme/app/deploy/     # written by ct vendor
  rendered/prod/app/                     # written by ct render
```

People edit `releases/`. Do not edit `vendor/` or `rendered/` by hand.

## Example from an empty directory

### 1. Create a package

```bash
mkdir -p app/deploy gitops/releases/prod
```

Save this as `app/deploy/main.ct`:

```ts ct="app"
import { deployment, service } from "github.com/cloudticon/k8s@v1.38.1";

const labels = { "app.kubernetes.io/name": Release.name };

deployment({
  name: Release.name,
  replicas: Values.replicas,
  selector: { matchLabels: labels },
  template: {
    metadata: { labels },
    spec: {
      containers: [
        { name: "app", image: Values.image, ports: [{ containerPort: 8080 }] },
      ],
    },
  },
});

service({
  name: Release.name,
  selector: labels,
  ports: [{ port: 80, targetPort: 8080 }],
});
```

And this as `app/deploy/values.json`:

```json ct="app" file="values.json"
{ "image": "ghcr.io/acme/app:1.4.0", "replicas": 1 }
```

Check the package and pin its imports:

```bash
ct check ./app/deploy
ct lock ./app/deploy
```

```text
values.json  ok
wrote app/deploy/ct.lock with 1 package(s)
```

### 2. Copy it into the GitOps repository

```bash
cd gitops
ct vendor ../app/deploy -o vendor/github.com/acme/app/deploy
```

```text
vendored the package and 1 dependency(ies) into vendor/github.com/acme/app/deploy
```

[Pin and vendor packages](/ct/lock-and-vendor/) explains what is copied and why.

### 3. Write a Release

Save this as `releases/prod/app.yaml`:

```yaml
apiVersion: ct.cloudticon.com/v1alpha1
kind: Release
metadata:
  name: app
  namespace: app
spec:
  package: ../../vendor/github.com/acme/app/deploy
  values: [values-prod.yaml]
```

And the values for this cluster as `releases/prod/values-prod.yaml`:

```yaml
replicas: 3
```

### 4. Render

```bash
ct render releases/ -o rendered/ --locked --offline
```

```text
rendered 1 release(s) into rendered/
```

The output mirrors the location of the Release file, so `releases/prod/app.yaml` becomes `rendered/prod/app/`:

```text
rendered/prod/app/
  apps-v1-Deployment-app.yaml
  kustomization.yaml
  v1-Service-app.yaml
```

There is one file per object. The Deployment has the image from the package and the replicas from `values-prod.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  annotations:
    ct.cloudticon.com/package: ../../vendor/github.com/acme/app/deploy
    ct.cloudticon.com/package-hash: sha256:1a55522a4218660a2d3b42bc643811eb73f421009e1ab0b42a985734e365f530
    ct.cloudticon.com/release: app/app
  name: app
  namespace: app
spec:
  replicas: 3
  selector:
    matchLabels:
      app.kubernetes.io/name: app
  template:
    metadata:
      labels:
        app.kubernetes.io/name: app
    spec:
      containers:
        - image: ghcr.io/acme/app:1.4.0
          name: app
          ports:
            - containerPort: 8080
```

Commit `releases/`, `vendor/` and `rendered/` together.

## Release file reference

| Field | Required | Description |
| --- | --- | --- |
| `apiVersion` | yes | `ct.cloudticon.com/v1alpha1` |
| `kind` | yes | `Release` |
| `metadata.name` | yes | Release name: `Release.name` in the code and the name of the output directory. |
| `metadata.namespace` | no | Namespace of the rendered objects. Without it, objects that set none are written without a namespace. |
| `spec.package` | yes | Directory of the package, relative to the Release file. |
| `spec.values` | no | Values files to layer on top of the package's own values file. |
| `spec.allowSecretData` | no | Set to `true` to let rendered Secrets carry data. Default `false`. |

A Release is a file that `ct render` reads. It is not a cluster resource, so keep `releases/` out of the paths that Flux or Argo CD applies.

### Values

The values file of the package (`values.json`, `values.yaml` or `values.yml`) is always the base. Files from `spec.values` are merged over it from left to right, and the last one wins. ct looks for each file next to the Release first and then inside the package, so a package can ship a `values-prod.yaml` that several releases reuse.

Values files are committed to git, so do not put secrets in them.

## What ct render guarantees

- **All or nothing.** If one release fails to render, no files are written.
- **Stable output.** The same sources, values and ct version give identical bytes on every machine. `Date` always returns 1970-01-01 and `Math.random()` returns the same sequence.
- **Clean output directory.** When you render a directory, output of a release that no longer exists is removed. ct replaces or removes only release directories that it generated. When no Release file is left, `ct render` stops with an error, so remove the last output directory yourself.
- **No ct labels or inventory.** Pruning belongs to Flux or Argo CD.

### Annotations

| Annotation | Value |
| --- | --- |
| `ct.cloudticon.com/release` | `<namespace>/<name>` of the Release |
| `ct.cloudticon.com/package` | `spec.package` as written in the Release |
| `ct.cloudticon.com/package-hash` | Hash of all files that the render read, values included |
| `ct.cloudticon.com/source` | Position in the code, for example `main.ct:5:11`. Only with `--annotate-source`. |

Because the hash covers the values, changing one value updates this annotation in every file of the release.

## Secrets

`ct render` refuses to write a Secret that carries `data` or `stringData`:

```text
Error: releases/prod/app.yaml: main.ct:3:7: Secret "db" (namespace "app"): stringData: a rendered Secret carries values; they would be committed to the GitOps repository [secret-data]
  hint: create the Secret with the cluster's secret operator (Infisical, External Secrets) and reference it, or set spec.allowSecretData: true in the Release
```

Let a secret operator create the Secret in the cluster and refer to it by name in `main.ct`. Use `allowSecretData: true` only for data that is not confidential.

## Apply with Flux

Point a Flux `Kustomization` at the rendered directory:

```yaml
apiVersion: kustomize.toolkit.fluxcd.io/v1
kind: Kustomization
metadata:
  name: app
  namespace: flux-system
spec:
  interval: 5m
  sourceRef:
    kind: GitRepository
    name: flux-system
  path: ./rendered/prod/app
  prune: true
  wait: true
```

The namespace `app` must exist. ct does not add a Namespace object on its own.

## Apply with Argo CD

An `ApplicationSet` can create one Application per rendered release:

```yaml
apiVersion: argoproj.io/v1alpha1
kind: ApplicationSet
metadata:
  name: prod
  namespace: argocd
spec:
  generators:
    - git:
        repoURL: https://github.com/acme/gitops
        revision: main
        directories:
          - path: rendered/prod/*
  template:
    metadata:
      name: '{{path.basename}}'
    spec:
      project: default
      source:
        repoURL: https://github.com/acme/gitops
        targetRevision: main
        path: '{{path}}'
      destination:
        server: https://kubernetes.default.svc
      syncPolicy:
        automated:
          prune: true
          selfHeal: true
```

## Update image tags

To let image automation change tags without a new render, add an overlay outside `rendered/` and apply the overlay instead:

```yaml
# apps/app/kustomization.yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources: [../../rendered/prod/app]
images:
  - name: ghcr.io/acme/app
    newTag: 1.4.1 # {"$imagepolicy": "flux-system:app:tag"}
```

## Check in CI

Render again and fail when the result differs from what is committed. Use the ct version recorded in `ct.lock`:

```yaml
# .github/workflows/render.yml in the GitOps repository
name: render
on: pull_request
jobs:
  verify:
    runs-on: ubuntu-latest
    env:
      CT_VERSION: v0.1.0
    steps:
      - uses: actions/checkout@v4
      - name: Install ct
        run: |
          curl -fsSLo ct "https://github.com/cloudticon/ct/releases/download/${CT_VERSION}/ct-linux-amd64"
          sudo install -m 0755 ct /usr/local/bin/ct
          rm ct
      - name: Render
        run: ct render releases/ -o rendered/ --locked --offline
      - name: Committed output matches
        run: |
          git status --porcelain rendered/
          test -z "$(git status --porcelain rendered/)"
```

`--offline` also proves that the vendored copy is complete.

## Everyday changes

| Task | Steps |
| --- | --- |
| Change a value | Edit the values file in `releases/`, run `ct render`, commit both. |
| Upgrade the package | Run `ct vendor <package> -o <same directory>`, then `ct render`. The pull request shows both diffs. |
| Add a cluster | Add `releases/<cluster>/` with its own Release and values files, then render. |
| Remove a release | Delete its Release file and render `releases/`. Also delete the Flux Kustomization or Argo CD Application that points at it. |
| Roll back | `git revert` the commit. |

## Errors

| Code | Meaning | Fix |
| --- | --- | --- |
| `invalid-release` | A Release file is not valid, or two releases render to the same directory. | Fix the file. Releases in one directory need different names. |
| `values` | A file from `spec.values` was not found or is not valid. | Check the path, relative to the Release file. |
| `secret-data` | A rendered Secret carries data. | Use a secret operator. See [Secrets](#secrets). |
| `lock-mismatch` | With `--locked`, `ct.lock` does not match the imports, or a package is not vendored. | Run `ct lock` in the package, then `ct vendor` again. |
| `package-hash-mismatch` | A vendored file was changed. | Run `ct vendor` again. |
| `ct-version-mismatch` | Another ct version wrote `ct.lock`. | Install that version, or run `ct lock` in the package with yours and vendor it again. |

## See also

- [Pin and vendor packages](/ct/lock-and-vendor/) — `ct.lock`, `ct vendor` and offline renders
- [Build images and use CtRelease](/ct/ctrelease-controller/) — render in the cluster instead of committing manifests
- [`ct apply`](/ct/cmd-apply/) — apply directly, without a GitOps tool
