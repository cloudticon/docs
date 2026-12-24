---
title: Values
description: How ct layers values files and --set, why reading an undeclared key is an error, and how to declare optional keys.
---

Values are the settings of a project. They live in a JSON or YAML file next to `main.ct`, and the code reads them from the global `Values`.

```ts ct="web"
import { configMap } from "github.com/cloudticon/k8s@v1.36.2";

configMap({
  name: `${Release.name}-config`,
  data: {
    LOG_LEVEL: Values.logLevel ?? "info",
    REPLICAS: String(Values.replicas),
    HOST: Values.ingress.host,
  },
});
```

`values.json`:

```json ct="web" file="values.json"
{
  "replicas": 1,
  "logLevel": null,
  "ingress": { "host": "app.dev.example.com", "class": "nginx" }
}
```

## Layers

ct builds `Values` from these layers. A later layer wins over an earlier one:

1. **The project's values file.** The first one that exists of `values.json`, `values.yaml` and `values.yml` is always the base.
2. **Each `-f` file**, in the order given.
3. **`--set` and `--set-string`.**

A `-f` file is an overlay. It never replaces the project's file, so it holds only the differences. This is `values-prod.json`:

```json ct="web" file="values-prod.json"
{
  "replicas": 3,
  "ingress": { "host": "app.example.com" }
}
```

```bash
ct template web . -f values-prod.json --set logLevel=debug
```

```yaml
apiVersion: v1
data:
  HOST: app.example.com
  LOG_LEVEL: debug
  REPLICAS: "3"
kind: ConfigMap
metadata:
  labels:
    app.kubernetes.io/managed-by: ct
    ct.cloudticon.com/instance: web
  name: web-config
```

`ingress.class` still comes from `values.json`.

- Objects merge key by key. Everything else, arrays included, is replaced as a whole.
- `-f` can be repeated. A relative path that does not exist in the working directory is looked up in the project, so a remote source can use its own `values-prod.json`.
- There is no flag that drops the base file.

`ct check`, `ct template`, `ct diff` and `ct apply` all use these layers. `ct dev` takes its overlay from [`config({ values })`](/ct-dev/config-function/) instead of `-f`.

## Overrides on the command line

`--set` changes one value. Use dots for nested keys:

```bash
ct template web . --set replicas=5 --set ingress.host=preview.example.com
```

| Input | Result |
| --- | --- |
| `--set replicas=5` | the number `5` |
| `--set debug=true` | the boolean `true` (`false` and `null` work the same way) |
| `--set image.tag=1.10` | the string `"1.10"`, because the number would lose its zero |
| `--set-string build=42` | the string `"42"` |
| `--set 'annotations.example\.com/team=web'` | the key `example.com/team`: escape a dot inside a key with `\.` |

`--set` cannot address one element of an array. Put the whole array in a values file.

## Undeclared keys are errors

Reading a key that no layer declares stops the render. This example is wrong on purpose, because of the typo in `replicsa`:

```ts ct="typo" error="unknown-values-key"
import { configMap } from "github.com/cloudticon/k8s@v1.36.2";

configMap({
  name: "web",
  data: { REPLICAS: String(Values.replicsa ?? 1) },
});
```

```json ct="typo" file="values.json"
{ "replicas": 2 }
```

It fails with the code `unknown-values-key`, even though the code has a `??` default:

```text
Error: main.ct:5:34: replicsa: no key "replicsa" in Values [unknown-values-key]
    at main.ct:5:34
  hint: did you mean Values.replicas? If replicsa is a new key, add replicsa to the values file or pass --set replicsa=<value>; for an optional key write null in the values file and read it with ?. or ??
```

Without this rule the typo would silently render one replica.

Looping over an object, `Object.keys`, spread, `in` and `JSON.stringify` never fail. They only see keys that exist.

## Optional keys

Declare an optional key as `null` and read it with `??` or `?.`. The same goes for keys inside list items: every item declares them.

```json ct="optional" file="values.json"
{
  "logLevel": null,
  "sentry": null,
  "workers": [
    { "queue": "mail", "replicas": 3 },
    { "queue": "reports", "replicas": null }
  ]
}
```

```ts ct="optional"
import { configMap } from "github.com/cloudticon/k8s@v1.36.2";

configMap({
  name: "web",
  data: {
    LOG_LEVEL: Values.logLevel ?? "info",
    SENTRY_DSN: Values.sentry?.dsn ?? "",
    QUEUES: Values.workers.map((w) => `${w.queue}:${w.replicas ?? 1}`).join(","),
  },
});
```

This also makes the values file a complete list of the settings a project accepts.

## See also

- [`ct check`](/ct/cmd-check/) — validate the base and every `values-*` file at once
- [Diagnostics and exit codes](/ct/diagnostics/) — all error codes
