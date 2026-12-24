---
title: CLI Reference
description: Links to the reference page of every ct command.
---

:::note
The CLI Reference has been split into individual command pages.
:::

See the [CLI Overview](/ct/cli-overview/) for the global flags and common workflows.

Projects, without a cluster:

- [`ct init`](/ct/cmd-init/) — create a new project
- [`ct check`](/ct/cmd-check/) — render and validate every values file
- [`ct template`](/ct/cmd-template/) — render manifests
- [`ct explain`](/ct/cmd-explain/) — look up fields of a kind or options of a factory
- [`ct types`](/ct/cmd-types/) — generate editor types

Releases in a cluster:

- [`ct diff`](/ct/cmd-diff/) — preview an apply
- [`ct apply`](/ct/cmd-apply/) — render and apply to a cluster
- [`ct list`](/ct/cmd-list/) — list releases
- [`ct delete`](/ct/cmd-delete/) — delete a release from a cluster
- [`ct dev`](/ct/cmd-dev/) — live development mode

Packages and GitOps:

- [`ct lock` and `ct vendor`](/ct/lock-and-vendor/) — pin and copy imported packages
- [`ct render`](/ct/render-and-releases/) — render Release files for Flux or Argo CD
- [`ct build`](/ct/ctrelease-controller/) — build a package image for the CtRelease controller

Shared topics:

- [Values](/ct/values/) — layers, overrides and optional keys
- [Diagnostics and exit codes](/ct/diagnostics/) — every error code and what to do about it
