---
title: Migrate from Helm
description: Rewrite a Helm chart as a ct package and hand the running release over to ct, object by object, without recreating anything.
---

This page moves one application from Helm to ct. The example is the chart that `helm create my-app` generates, installed as the release `my-app` in the namespace `demo`.

You need `ct`, `kubectl` and `jq`. The running objects stay in place: ct takes them over, it does not create them again.

## What to migrate, and what to leave

Migrate the charts you write yourself. Leave these in Helm:

- **Third-party charts** such as ingress-nginx or cert-manager. ct cannot install a Helm chart.
- **Charts that depend on hooks** (`pre-install`, `post-upgrade`). ct has no hooks. The test pod in `templates/tests/` is a hook too, so it has no counterpart below.
- **Releases you roll back with `helm rollback`.** ct keeps no history of revisions. To go back, apply the previous commit.

Helm and ct can run side by side in one cluster, so you can move one release at a time.

## 1. Rewrite the templates

Put `main.ct` in a new directory and copy the chart's `values.yaml` next to it, unchanged. ct reads it as [`Values`](/ct/values/).

This `main.ct` replaces `deployment.yaml`, `service.yaml`, `serviceaccount.yaml` and `_helpers.tpl`:

```ts ct="my-app"
import { deployment, service, serviceAccount } from "github.com/cloudticon/k8s@v1.36.2";

const chartName = "my-app";
const appVersion = "1.16.0";

// The default of "my-app.fullname" in _helpers.tpl.
const name = Release.name.includes(chartName) ? Release.name : `${Release.name}-${chartName}`;

// Keep these two exactly as Helm rendered them: a selector is immutable.
const selectorLabels = {
  "app.kubernetes.io/name": chartName,
  "app.kubernetes.io/instance": Release.name,
};
const labels = { ...selectorLabels, "app.kubernetes.io/version": appVersion };

if (Values.serviceAccount.create) {
  serviceAccount({
    name,
    labels,
    automountServiceAccountToken: Values.serviceAccount.automount,
  });
}

deployment({
  name,
  labels,
  replicas: Values.replicaCount,
  selector: { matchLabels: selectorLabels },
  template: {
    metadata: { labels },
    spec: {
      serviceAccountName: Values.serviceAccount.create ? name : "default",
      containers: [
        {
          name: chartName,
          image: `${Values.image.repository}:${Values.image.tag || appVersion}`,
          imagePullPolicy: Values.image.pullPolicy,
          ports: [{ name: "http", containerPort: Values.service.port, protocol: "TCP" }],
          livenessProbe: Values.livenessProbe,
          readinessProbe: Values.readinessProbe,
          resources: Values.resources,
        },
      ],
    },
  },
});

service({
  name,
  labels,
  type: Values.service.type,
  selector: selectorLabels,
  ports: [{ name: "http", port: Values.service.port, targetPort: "http", protocol: "TCP" }],
});
```

| Helm | ct |
| --- | --- |
| `{{ .Values.replicaCount }}` | `Values.replicaCount` |
| `{{ .Release.Name }}` | `Release.name` |
| `{{ .Chart.AppVersion }}` | a constant in the code |
| `{{ include "my-app.labels" . \| nindent 4 }}` | `labels` |
| `{{ .Values.image.tag \| default .Chart.AppVersion }}` | `Values.image.tag \|\| appVersion` |
| `{{- if .Values.serviceAccount.create }}` | `if (Values.serviceAccount.create)` |
| `{{- range .Values.ingress.hosts }}` | `Values.ingress.hosts.map(…)` |

Conditions and loops are ordinary TypeScript. This is `ingress.yaml` from the same chart, without the shared `name` and `labels`:

```ts ct="ingress"
import { ingress } from "github.com/cloudticon/k8s@v1.36.2";

if (Values.ingress.enabled) {
  ingress({
    name: Release.name,
    annotations: Values.ingress.annotations,
    ingressClassName: Values.ingress.className || undefined,
    tls: Values.ingress.tls,
    rules: Values.ingress.hosts.map(({ host, paths }) => ({
      host,
      http: {
        paths: paths.map(({ path, pathType }) => ({
          path,
          pathType,
          backend: { service: { name: Release.name, port: { number: Values.service.port } } },
        })),
      },
    })),
  });
}
```

:::caution
ct reports a key that the code reads and the values file does not have. It does not report the opposite: a key that nothing reads. The `main.ct` above leaves out settings that the generated chart supports but does not use by default, for example `autoscaling`, `volumes`, `podAnnotations` and `fullnameOverride`. Add those you use, and delete the others from `values.yaml`.
:::

Check the package. This needs no cluster:

```bash
ct check .
ct template my-app . --namespace demo
```

## 2. Compare with the running release

Use the same release name and namespace as in Helm, and the same values files (`-f`) that you pass to `helm upgrade`:

```bash
ct diff my-app . --namespace demo --adopt --force-conflicts
```

Both flags are needed. `--adopt` allows ct to take over objects it did not create, and `--force-conflicts` lets it change the label `app.kubernetes.io/managed-by`, which Helm owns. `ct diff` writes nothing to the cluster.

A finished rewrite changes only the metadata of each object:

```text
change apps/v1 Deployment demo/my-app
--- live
+++ ct
@@ -2,13 +2,15 @@
 kind: Deployment
 metadata:
   annotations:
+    ct.cloudticon.com/release-namespace: demo
     meta.helm.sh/release-name: my-app
     meta.helm.sh/release-namespace: demo
   labels:
     app.kubernetes.io/instance: my-app
-    app.kubernetes.io/managed-by: Helm
+    app.kubernetes.io/managed-by: ct
     app.kubernetes.io/name: my-app
     app.kubernetes.io/version: 1.16.0
+    ct.cloudticon.com/instance: my-app
     helm.sh/chart: my-app-0.1.0
   name: my-app
   namespace: demo
```

- **A change under `spec`** means that the rewrite differs from the chart. In a Deployment, a change under `spec.template` replaces the pods.
- **`create`** means that a name or a namespace differs from the one Helm used.
- **A field that you forgot does not show up here.** Helm still owns the fields it set, so ct leaves them alone. Compare the output of `helm template` and `ct template` to find those.

If the selector differs, ct stops, because Kubernetes does not allow the change:

```text
Error: main.ct:28:11: Deployment "my-app" (namespace "demo"): spec.selector: Invalid value: … field is immutable [invalid-value]
```

Go back to the labels that Helm rendered.

## 3. Take the release over

First stop everything that runs `helm upgrade` for this release, such as a CI job, a Flux `HelmRelease` or an Argo CD application. If a GitOps tool manages the release, make sure that removing it there does not delete the objects.

```bash
ct apply my-app . --namespace demo --adopt --force-conflicts
```

Later runs need neither flag.

## 4. Remove what Helm left

:::danger
Do not run `helm uninstall`. Helm 3 deletes the Deployment, the Service and everything else in the release, even after ct took them over.
:::

Remove Helm's ownership of the fields. Until you do, a field that you delete from `main.ct` stays in the cluster, because Helm still owns it. List every kind that the release has:

```bash
kubectl get serviceaccount,service,deployment --namespace demo \
  --selector app.kubernetes.io/instance=my-app --show-managed-fields --output json \
  | jq 'del(.items[].metadata.managedFields[] | select(.manager == "helm"))' \
  | kubectl replace -f -
```

This changes only the ownership records, not the `spec`. Then delete Helm's own record of the release. With the default storage it is one Secret for each revision:

```bash
kubectl delete secret --namespace demo --selector owner=helm,name=my-app
```

`helm list` no longer shows the release, and `ct list` does. Check that nothing is left to change:

```bash
ct diff my-app . --namespace demo
```

```text
Plan: 0 to create, 0 to change, 0 to prune, 3 unchanged.
```

The label `helm.sh/chart` and the `meta.helm.sh` annotations stay on the objects. ct does not use them.

## What was tested

These steps were run with ct v0.1.0 against the API server of Kubernetes v1.36.2, with releases installed by Helm 3.22 and Helm 4.3. In both cases the Deployment's `spec` was the same before and after the takeover. The test had no nodes, so no pods were running.

## Next steps

- [CT vs Helm](/comparisons/ct-vs-helm/) compares the two in more detail.
- [Factories](/patterns/high-level-factories/) replace the Deployment and the Service with one call. They choose their own labels and security settings, so do not use them for the takeover itself.
- [Pin and vendor packages](/ct/lock-and-vendor/) explains `ct.lock`.
