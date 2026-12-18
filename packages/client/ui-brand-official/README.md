---
description: "Dianzi sidebar branding, account menu and new conversation home."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-brand-official

English | [中文](README.zh.md)

## Summary

Dianzi sidebar branding, account menu and new conversation home.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Web and Desktop load this package by default. Desktop opens Account and balance first in Settings. Sign in or register in the system browser, view your email and balance, refresh or top up balance, or retry model sync. Model access shows the number of synced models after the list is saved locally. Web keeps the sidebar balance menu.

Choose a preset or enter a whole amount to load the USD amount to pay. Each enabled payment channel is shown as an immediate-pay action that creates the order and opens the payment page in the browser. Check your wallet before placing another order if the outcome is unknown.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The [browser plugin](src/client/index.ts) registers sidebar and home slots. The [account client](src/client/platform.ts) uses the New API user, log, top-up configuration and Airwallex or Waffo Pancake payment endpoints, and caches loaded top-up options for the account. Desktop keeps gateway tokens in the main process and sends the model key directly to the local Host credential store.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

Read these pages when the brand surface is not enough. They move from the slots this package occupies to the shell that renders them.

- [ui-sidebar](../ui-sidebar/README.md) — declares `sidebar.brand.mark` and `sidebar.brand.name` and renders their fallbacks.
- [ui-conversation](../ui-conversation/README.md) — declares `conversation.hero.brand.mark` in the hero and the `conversation.hero.frame` layer this package occupies.
- [Web client architecture](../../../docs/subsystems/web-client.md) — how browser plugin rows load and register slots.

-----

<a id="model-experience"></a>
## Model Experience

None, as the package contributes browser presentation only; nothing here reaches a model request.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Local Web previews open the gateway externally and cannot sync a cross-site balance.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
