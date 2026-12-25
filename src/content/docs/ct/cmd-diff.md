---
title: ct diff
description: Show what ct apply would create, change and prune, without writing anything to the cluster.
---

Show what `ct apply` would create, change and prune. Nothing is written to the cluster.

```bash
ct diff my-release . --namespace production
```

## Usage

```text
ct diff <name> <dir|repo> [flags]
```

| Argument | Required | Description |
| --- | --- | --- |
| `name` | yes | Release name, the same one you give to `ct apply`. |
| `dir\|repo` | yes | Local project directory or git source (for example `github.com/acme/my-app@v1.0.0`). |

Without a terminal, `--context` is required. See [Choosing the cluster](/ct/cli-overview/#choosing-the-cluster).

## Flags

| Flag | Short | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--namespace` | `-n` | `string` | — | Target namespace for resources |
| `--context` | — | `string` | *(current)* | Kubeconfig context to use |
| `--output` | `-o` | `string` | `text` | Output format: `text` or `json` |
| `--values` | `-f` | `stringArray` | — | Values file on top of the project's values file. Repeatable |
| `--set` | — | `stringArray` | — | Override a value (e.g. `--set replicas=5`) |
| `--set-string` | — | `stringArray` | — | Override a value, always as a string |
| `--create-namespace` | — | `bool` | `false` | Plan as if apply created the namespace first |
| `--adopt` | — | `bool` | `false` | Plan as if apply took over existing objects of others |
| `--force-conflicts` | — | `bool` | `false` | Plan as if apply took over fields of other field managers |
| `--prune-namespaces` | — | `bool` | `false` | Plan as if apply pruned Namespaces |
| `--prune-crds` | — | `bool` | `false` | Plan as if apply pruned CustomResourceDefinitions |
| `--validate` | — | `bool` | `true` | Check objects against the Kubernetes API schema first |
| `--locked` | — | `bool` | `false` | Fail unless `ct.lock` pins exactly the imported packages |
| `--offline` | — | `bool` | `false` | Never download packages: use `vendor/` or the package cache only |
| `--no-cache` | — | `bool` | `false` | Download the remote source and imported packages again |

Pass the same flags as to `ct apply`, so the plan matches what apply will do.

## Output

```bash
ct diff web . --namespace demo --context staging
```

```text
change v1 Secret demo/creds
--- live
+++ ct
@@ -1,6 +1,6 @@
 apiVersion: v1
 data:
-  password: '***'
+  password: '*** (changed)'
 kind: Secret
 metadata:
   labels:
create v1 ConfigMap demo/cfg
--- live
+++ ct
@@ -0,0 +1,10 @@
+apiVersion: v1
+data:
+  mode: prod
+kind: ConfigMap
+metadata:
+  labels:
+    app.kubernetes.io/managed-by: ct
+    ct.cloudticon.com/instance: web
+  name: cfg
+  namespace: demo
change apps/v1 Deployment demo/web
--- live
+++ ct
@@ -10,7 +10,7 @@
   namespace: demo
 spec:
   progressDeadlineSeconds: 600
-  replicas: 1
+  replicas: 3
   revisionHistoryLimit: 10
   selector:
     matchLabels:
prune  v1 Service demo/old
Plan: 1 to create, 2 to change, 1 to prune, 0 unchanged.
```

Each object has one action:

| Action | Meaning |
| --- | --- |
| `create` | The object does not exist yet. |
| `change` | Apply would change the object. The diff shows how. |
| `none` | The object already matches. |
| `prune` | The release no longer renders the object, so apply would delete it. |
| `keep` | The release no longer renders this Namespace or CRD, but apply keeps it unless you pass `--prune-namespaces` or `--prune-crds`. |

Secret values never appear in the output. They show as `***`, and a changed value as `*** (changed)`.

`ct diff` exits with 0 whether or not there are changes. To test for changes in a script, use the JSON output.

## JSON output

`-o json` prints a list of objects:

```json
[
  {
    "action": "change",
    "apiVersion": "apps/v1",
    "kind": "Deployment",
    "namespace": "prod",
    "name": "web",
    "diff": "--- live\n+++ ct\n@@ -1 +1 @@\n-  replicas: 2\n+  replicas: 3\n"
  },
  {
    "action": "prune",
    "apiVersion": "v1",
    "kind": "Service",
    "namespace": "prod",
    "name": "old"
  }
]
```

## How it works

ct renders the release like `ct apply` and sends every object to the API server as a server-side dry run. Admission and schema checks run in the cluster, but nothing is saved, the release inventory included. ct then compares the answer with the live object.

An object that the API server would reject fails the command with the same diagnostics as `ct apply`, all of them in one run.

## `ct diff` or `ct apply --dry-run`

Both send the same dry run. [`ct apply --dry-run`](/ct/cmd-apply/#dry-run) prints only the actions and the summary, on stderr. Use `ct diff` to read the changes, and `--dry-run` for a quick check before the same command without the flag.

## See also

- [`ct apply`](/ct/cmd-apply/) — apply the release
- [`ct check`](/ct/cmd-check/) — validate without a cluster
