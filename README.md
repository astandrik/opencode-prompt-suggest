# Prompt Suggest for OpenCode Desktop

See a suggested next message in the empty composer after a reply. Press **Tab** to turn it into an editable draft. You decide when to send it.

This unofficial port of [opencode-prompt-suggest](https://github.com/manos/opencode-prompt-suggest/tree/4ae776d431e704708e15d7c2fc8bc5c3408e4be5) targets **OpenCode Desktop 2.6.1** on macOS and the [experimental GUI API](https://opencode.ai/docs/build/plugins/gui/) (contract 1.21).

## Before you enable it

**Automatic suggestions default to on.** Each suggestion makes a separate model request that can consume quota and incur costs. In **Settings → Prompt Suggest · 60k**, turn off **Suggest after replies** for manual use. Choose **Auto** to stay with the current provider, or select a specific model. A model you select explicitly receives the conversation excerpt, even if it belongs to another provider.

The plugin reads up to 200 recent messages and sends up to 32 user or assistant text entries since compaction. It limits each entry to 12,000 characters, the excerpt to 60,000 and the suggested message to 2,000. It excludes tool payloads, reasoning parts and attachments. Ordinary message text can still contain sensitive information.

## Install

```sh
opencode plugin add 'github:astandrik/opencode-prompt-suggest#v1.1.0'
```

Enable **Prompt Suggest · 60k** in **Settings → Extensions → Plugins**. The GUI needs `server-write` to call OpenCode's text generation endpoint. It uses the provider connection managed by OpenCode. No separate API key or build step is required.

If you already use another copy, replace its entry in your global `opencode.json(c)` with the reference above. Keep one copy with the `opencode-prompt-suggest` ID.

## Controls

| Action | Shortcut on macOS |
| --- | --- |
| Request a suggestion | `/suggest-next` or `⌥⇧P` |
| Accept into the draft | `Tab` |
| Dismiss | `⌥⇧D` or start typing |

`Suggesting prompt...` appears while the request runs. A reply that finishes in a background tab can trigger a suggestion when you return to that chat. A new draft or a new turn cancels display of pending results. A model may return no suggestion.

## Development

Desktop loads `gui/plugin.toml` and `gui/init.js` directly. Run `npm test` with Node.js 22 or later. The tests simulate completion events, tab changes, draft edits and history limits without contacting a model.

[MIT license](LICENSE). Based on the work of Charlie Schluting.
