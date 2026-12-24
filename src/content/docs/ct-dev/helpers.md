---
title: "Helpers: env() & prompt()"
description: Read environment variables and interactively prompt the user with persistent cache.
---

CT Dev provides two helper globals for parameterizing `dev.ct` — `env()` for environment variables and `prompt()` for interactive input with caching.

## env()

Read an environment variable from the merged `.env` file + system environment.

### env() signature

```ts skip="type signature"
function env(name: string): string
function env(name: string, defaultValue: number): number
function env(name: string, defaultValue: boolean): boolean
function env(name: string, defaultValue: string): string
```

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | yes | Environment variable name. |
| `defaultValue` | `number` \| `boolean` \| `string` | no | Fallback value if the variable is not set. Also controls type coercion. |

### env() return value

| Scenario | Return |
| --- | --- |
| Variable exists, no default | `string` — raw value |
| Variable exists, default is `number` | `number` — an error if the value is not a number |
| Variable exists, default is `boolean` | `boolean` — an error if the value is not a boolean |
| Variable exists but is empty, default is `number` or `boolean` | `defaultValue` |
| Variable **not set**, no default | `""` — empty string |
| Variable **not set**, default provided | `defaultValue` — returned as-is |

### Type coercion

When a `defaultValue` is provided **and** the variable exists, the string value is coerced to match the type of the default:

| Default type | Coercion |
| --- | --- |
| `number` (e.g. `8080` or `0.5`) | Parsed as a number; anything else stops `ct dev` |
| `boolean` | `true`/`false`, `1`/`0`, `yes`/`no`, `on`/`off`; anything else stops `ct dev` |
| `string` | No coercion — raw string returned |

This means the default value serves dual purpose: fallback **and** type hint.

### Environment loading

Variables are loaded from two sources, merged in order:

1. **System environment** — the variables of the shell that runs `ct dev`.
2. **`.env` file** — loaded from the project directory (or custom path via `--env-file`).

`.env` file values **override** system environment variables.

```bash
# .env
API_PORT=3000
DB_HOST=localhost

# system
export API_PORT=8080
```

```ts skip="dev.ct"
env("API_PORT")    // → "3000" (.env wins)
env("DB_HOST")     // → "localhost" (from .env)
env("MISSING")     // → ""
```

### env() examples

```ts skip="dev.ct"
// Simple string read
const region = env("AWS_REGION");

// With numeric default (type coercion)
const apiPort = env("API_PORT", 8080);    // number if set, 8080 if not
const dbPort = env("DB_PORT", 5432);      // number if set, 5432 if not

// With string default
const logLevel = env("LOG_LEVEL", "info"); // "debug" if set, "info" if not

// Use in config
config({
  namespace: env("NAMESPACE", "default"),
  values: {
    apiPort: env("API_PORT", 3000),
  },
});
```

### CLI flags

| Flag | Effect |
| --- | --- |
| *(default)* | Loads `.env` from project root + system env |
| `--env-file .env.dev` | Loads `.env.dev` instead of `.env` |
| `--env-file ""` | Skips `.env` loading entirely (system env only) |

---

## prompt()

Interactively prompt the user for input. Answers are **cached** on disk so subsequent runs reuse the previous answer without asking again.

### prompt() signature

```ts skip="type signature"
function prompt(question: string): string
```

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `question` | `string` | yes | The question text displayed to the user. |

### prompt() return value

`string` — the user's trimmed answer (leading/trailing whitespace removed).

### Caching

Answers are persisted to `~/.ct/prompt_cache/<project-hash>.json`, keyed by the exact question string.

| Run | Behavior |
| --- | --- |
| First run | Prints `question:` and waits for stdin input. Saves answer to cache. |
| Subsequent runs | Prints `question [cached: answer]` with the path of the cache file and returns immediately. |

The cache file is a simple JSON map:

```json
{
  "Which username do you want to use?": "john",
  "Target cluster?": "staging"
}
```

To reset a cached answer, delete or edit `~/.ct/prompt_cache/<hash>.json`.

The project hash is derived from the absolute path of the project directory (`SHA-256`, first 8 bytes, hex-encoded).

### prompt() examples

```ts skip="dev.ct"
// Per-developer namespace
const USERNAME = prompt("Which username do you want to use?");
const NAMESPACE = `myapp-dev-${USERNAME}`;

// Value passed on to main.ct
const CLUSTER = prompt("Target cluster?");

config({
  namespace: NAMESPACE,
  values: {
    cluster: CLUSTER,
  },
});
```

### First run output

```text
$ ct dev
Which username do you want to use?: john
Target cluster?: staging
...
```

### Subsequent run output

```text
$ ct dev
Which username do you want to use? [cached: john] (change it in /home/john/.ct/prompt_cache/c658e582b02228cd.json)
Target cluster? [cached: staging] (change it in /home/john/.ct/prompt_cache/c658e582b02228cd.json)
...
```

---

## Combining env() and prompt()

A common pattern is to use `env()` for CI/automation and `prompt()` for local development:

```ts skip="dev.ct"
const USERNAME = env("DEV_USER") || prompt("Your username?");
const NAMESPACE = `myapp-dev-${USERNAME}`;

const API_PORT = env("API_PORT", 8080);
const DB_PORT = env("DB_PORT", 5432);

config({
  namespace: NAMESPACE,
  values: {
    dev: true,
    apiPort: API_PORT,
    dbPort: DB_PORT,
  },
});
```

In CI, set `DEV_USER=ci` to skip the prompt, and pass `--context`: without a terminal `ct dev` [requires it](/ct/cli-overview/). Locally, the prompt fires and caches the answer.
