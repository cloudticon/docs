---
title: Build images and use CtRelease
description: Pack a ct package into an image with ct build, install ct-controller, and deploy the package with a CtRelease and Flux.
---

`ct build` packs a ct package into a container image. `ct-controller` renders that image inside the cluster and hands the result to Flux, so no rendered manifests are committed to git.

```text
ct build --push ──► package image ──► CtRelease ──► render Job ──► ExternalArtifact ──► Flux Kustomization
```

The controller does not apply anything itself: Flux does, with the permissions of a service account that you choose. If you want to review manifests in pull requests instead, or you use Argo CD, see [Render Release files](/ct/render-and-releases/).

## Build a package image

The package needs a `ct.lock` written by the ct version you build with. See [Pin and vendor packages](/ct/lock-and-vendor/).

```bash
ct build ./app/deploy \
  --image ghcr.io/acme/app-package --tag v1.4.0 \
  --set image=ghcr.io/acme/app:1.4.0 \
  --output app-package.tar
```

It prints the image with its digest:

```text
ghcr.io/acme/app-package@sha256:af8589e302056a1d6941d102fc7e9bf073f081accea2f2440be15bc0c519cc57
```

`--output` writes the image to a file. Use `--push` to send it to the registry:

```bash
ct build ./app/deploy \
  --image ghcr.io/acme/app-package --tag v1.4.0 \
  --set image=ghcr.io/acme/app:1.4.0 \
  --push
```

`--push` uses the credentials from `docker login`.

The image contains the package, its locked dependencies, the ct binary and the values from `--set`. The same package, values and ct binary always give the same digest. This is not your application image: keep the two in separate repositories, such as `app` and `app-package`.

### Flags

```text
ct build [dir] [flags]
```

| Flag | Type | Default | Description |
| --- | --- | --- | --- |
| `--image` | `string` | *(required)* | Image repository, for example `ghcr.io/acme/app-package` |
| `--tag` | `stringArray` | *(required)* | Image tag. Repeat for several tags. |
| `--set` | `stringArray` | — | Build-time value, for example `--set image=ghcr.io/acme/app:1.4.0` |
| `--set-string` | `stringArray` | — | Build-time value that always stays a string |
| `--push` | `bool` | `false` | Push the image to the registry |
| `--output` | `string` | — | Write the image as a tarball to this file |
| `--source` | `string` | — | Source URL for the `org.opencontainers.image.source` label |
| `--revision` | `string` | — | Revision for the `org.opencontainers.image.revision` label |

Pass `--push`, `--output` or both. `ct build` runs on linux/amd64 only, because it copies its own binary into a linux/amd64 image. On another platform, build in CI.

Values from `--set` can be read by anyone who can pull the image. Do not pass secrets.

### Build in GitHub Actions

```yaml
jobs:
  package:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    env:
      CT_VERSION: v0.1.0
    steps:
      - uses: actions/checkout@v4
      - name: Install ct
        run: |
          curl -fsSLo ct "https://github.com/cloudticon/ct/releases/download/${CT_VERSION}/ct-linux-amd64"
          sudo install -m 0755 ct /usr/local/bin/ct
          rm ct
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - name: Build and push the package
        run: |
          ct build ./deploy \
            --image "ghcr.io/${{ github.repository }}-package" \
            --tag "${{ github.sha }}" \
            --set "image=ghcr.io/${{ github.repository }}:${{ github.sha }}" \
            --push
```

Image names must be lowercase. If your GitHub owner or repository name has capital letters, write the image names out in lowercase instead of using `github.repository`.

## Install the controller

### Requirements

- Flux with the `ExternalArtifact` resource. The setup on this page is tested with Flux v2.10.2.
- The `ExternalArtifact` feature gate turned on in `kustomize-controller`, see [below](#turn-on-the-flux-feature-gate).
- A network plugin that enforces NetworkPolicy. The controller relies on it to cut render Jobs off the network.
- linux/amd64 nodes for the controller and the render Jobs.

### Apply the manifest

```bash
kubectl apply -f https://github.com/cloudticon/ct/releases/download/v0.1.0/ct-controller.yaml
kubectl -n ct-system rollout status deployment/ct-controller
```

The file contains the `CtRelease` resource definition, the `ct-system` namespace, permissions, a Service, a NetworkPolicy and the controller. With GitOps, commit the file to your cluster repository and let Flux apply it.

The controller has no access to Secrets. Only the `flux-system` namespace can download artifacts from it, so Flux must run there.

### Turn on the Flux feature gate

Add this patch to the `kustomization.yaml` of your Flux installation, usually `clusters/<name>/flux-system/kustomization.yaml`:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - gotk-components.yaml
  - gotk-sync.yaml
patches:
  - target:
      kind: Deployment
      name: kustomize-controller
    patch: |
      - op: add
        path: /spec/template/spec/containers/0/args/-
        value: --feature-gates=ExternalArtifact=true
```

If the container already has a `--feature-gates` argument, add `ExternalArtifact=true` to its list instead. Without the gate, the Flux Kustomization reports `ExternalArtifact feature gate is disabled`.

## Deploy with a CtRelease

The examples deploy to the namespace `app`, which must exist. The `CtRelease`, the service account and the Flux Kustomization all live there.

### 1. Create the CtRelease

```yaml
apiVersion: ct.cloudticon.com/v1alpha1
kind: CtRelease
metadata:
  name: app
  namespace: app
spec:
  image: ghcr.io/acme/app-package:v1.4.0
  pullSecretRef:
    name: ghcr-pull
  releaseName: app
  values:
    replicas: 3
  timeout: 2m
  suspend: false
```

| Field | Required | Description |
| --- | --- | --- |
| `image` | yes | Package image, by tag or digest. |
| `pullSecretRef.name` | no | Secret of type `kubernetes.io/dockerconfigjson` in the same namespace. Needed for a private image. |
| `releaseName` | no | `Release.name` in the code. Default: `metadata.name`. |
| `values` | no | Values for this release, as an object. |
| `timeout` | no | Time limit of one render, for example `90s`. Default `2m`, at most `10m`. |
| `suspend` | no | `true` stops new renders. What is already deployed stays. |

Values are merged in this order, and the last one wins:

1. the values file of the package,
2. values from `ct build --set`,
3. `spec.values`.

`spec.values` is visible in git and in the cluster, so do not put secrets in it. Let a secret operator create Secrets, and refer to them by name in `main.ct`.

### 2. Let Flux apply the result

The controller publishes an `ExternalArtifact` with the same name as the `CtRelease`. A Flux Kustomization in the same namespace applies it as a service account that may manage only the kinds your package renders:

```yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: ct-apply
  namespace: app
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: ct-apply
  namespace: app
rules:
  - apiGroups: [apps]
    resources: [deployments]
    verbs: [get, list, watch, create, update, patch, delete]
  - apiGroups: [""]
    resources: [services]
    verbs: [get, list, watch, create, update, patch, delete]
  # Read access for the health checks of `wait: true`
  - apiGroups: [apps]
    resources: [replicasets]
    verbs: [get, list, watch]
  - apiGroups: [""]
    resources: [pods]
    verbs: [get, list, watch]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: ct-apply
  namespace: app
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: ct-apply
subjects:
  - kind: ServiceAccount
    name: ct-apply
    namespace: app
---
apiVersion: kustomize.toolkit.fluxcd.io/v1
kind: Kustomization
metadata:
  name: app
  namespace: app
spec:
  interval: 10m
  prune: true
  wait: true
  serviceAccountName: ct-apply
  sourceRef:
    kind: ExternalArtifact
    name: app
  path: ./
```

When the package starts to render another kind, such as a ConfigMap or an Ingress, add it to the Role.

### 3. Release a new version

Change `spec.image` to the new tag. Flux image automation can do this for you when the line has its marker comment:

```yaml
spec:
  image: ghcr.io/acme/app-package:v1.4.0 # {"$imagepolicy": "flux-system:app-package"}
```

Use a new tag for every build. The controller renders when the `CtRelease` changes, so pushing a new image under the same tag does not start a render.

## Read the state

```bash
kubectl -n app get ctrelease app
kubectl -n app describe ctrelease app
kubectl -n app wait --for=condition=Ready ctrelease/app --timeout=5m
```

`Ready` is `True` when the current spec is rendered and Flux has applied exactly that result. Two other conditions show where a release stopped: `Rendered` and `Applied`.

### Rendered

| Reason | Meaning | What to do |
| --- | --- | --- |
| `Rendered` | The artifact is published. | — |
| `Progressing` | A render is running or could not start yet. | Wait. The message explains a failed start. |
| `RenderFailed` | The package has an error. | Read `status.diagnostics`, fix the package or the values. |
| `ImagePullFailed` | The package image could not be pulled. | Check the tag and `pullSecretRef`. |
| `PolicyViolation` | The package rendered something that is not allowed, see [Limits](#limits). | Change the package. |
| `Timeout` | The render took longer than `spec.timeout`. | Raise the timeout or simplify the package. |
| `IsolationBroken` | A NetworkPolicy in the namespace gives render pods network access. | Exclude them, see [NetworkPolicies](#networkpolicies-in-the-namespace). |
| `ContractUnsupported` | The controller cannot run this image format. | Use the same ct version for the build and the controller. |
| `OutputInvalid` | The image did not return a valid result. | Check that `spec.image` was built with `ct build`. |

`ImagePullFailed`, `Timeout` and `IsolationBroken` are retried on their own, at most 5 minutes apart. An image name that is not valid, and every other failure, waits for a change of the spec.

To see the errors of a failed render:

```bash
kubectl -n app get ctrelease app -o jsonpath='{.status.diagnostics}'
```

### Applied

| Reason | Meaning | What to do |
| --- | --- | --- |
| `Applied` | Flux applied the current artifact. | — |
| `ApplyPending` | Flux has not applied it yet. | Wait. |
| `ApplyFailed` | The Flux Kustomization reports an error, copied into the message. | Often a missing permission in the `ct-apply` Role or a failing health check. |
| `NoKustomization` | No Kustomization in the namespace uses the artifact. | Create one, and check the name in `sourceRef`. |

A failed render does not replace the last good artifact, so the running application stays as it was.

### Other status fields

| Field | Meaning |
| --- | --- |
| `status.lastAttemptedImage` | Image of the latest render attempt. |
| `status.lastRenderedImage` | Image, with its digest, that last rendered successfully. |
| `status.artifact` | Revision and digest of the published artifact. |
| `status.ct` | The ct version that rendered the package. |

## Roll back

1. If image automation manages the tag, suspend it: `flux suspend image update <name>`.
2. Set `spec.image` back to the previous tag and commit.

The previous package is rendered again and Flux applies it. To change only the application image, override the value that the package uses, for example `spec.values.image`.

## Remove an application

Deleting only the `CtRelease` does not remove the application. Its artifact disappears, the Flux Kustomization reports a missing source, and the objects keep running.

- **Remove everything:** delete the Flux Kustomization first. With `prune: true` it deletes the objects it applied. Wait until it is gone, then delete the `CtRelease`, and the service account last.
- **Keep the objects running:** suspend the Kustomization, then delete the `CtRelease`.

## NetworkPolicies in the namespace

Render Jobs run without network access. NetworkPolicies add up, so a policy that selects every pod in the namespace and allows traffic would open them too. The controller then refuses to render and reports `IsolationBroken`. Exclude render pods from such a policy:

```yaml
spec:
  podSelector:
    matchExpressions:
      - key: ct.cloudticon.com/render
        operator: DoesNotExist
```

## Limits

- A package may render only namespaced objects in the namespace of the `CtRelease`. Cluster-scoped objects, objects in other namespaces and Secrets with data are rejected.
- The rendered result can be up to 4 MiB after compression. A larger one fails with `RenderFailed` and the code `render-output-too-large`.
- A render Job gets at most 1 CPU, 512 MiB of memory and 10 minutes.
- Package images and the controller image are linux/amd64 only.
- The controller runs as a single replica and keeps artifacts in temporary storage. After a restart it renders the last good state again. Until that finishes, Flux may report that the artifact is unavailable, but the application does not change.
- Only Flux is supported. For Argo CD, commit the manifests with [`ct render`](/ct/render-and-releases/).

## See also

- [Pin and vendor packages](/ct/lock-and-vendor/) — create the `ct.lock` that `ct build` needs
- [Render Release files](/ct/render-and-releases/) — commit rendered manifests instead
- [Install](/home/install/) — install the ct CLI
