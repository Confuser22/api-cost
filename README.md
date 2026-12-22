<h1 align="center">API cost estimate</h1>

<p align="center"><b>See what your Claude Code chat would cost at API prices, live, right beside the message box.</b></p>

<p align="center">
  <img src="assets/demo.svg" alt="A request's cost falls onto the chat's running total beside the message box, then the list of what each model cost opens above it." width="800">
  <br><sub>An illustration of the readout, not a screenshot. The figures are made up.</sub>
</p>

Every answer you get uses tokens. This mod counts them and shows what they would cost at Anthropic's API list prices. Each request's cost appears above your running total, hangs there long enough to read, then falls and lands on it.

**It is an estimate, not a bill.** If you are on a subscription, this mod charges you nothing and nothing here is owed. It shows what the same work would have cost through the API.

## Install

In Claude Code in a terminal, type:

```
/plugin install api-cost --marketplace Confuser22/api-cost
```

The readout appears to the right of the message box. If you don't see it, start a new chat.

**Using the desktop app?** The terminal and the desktop app on the same computer share their plugins, so installing it once in the terminal covers both. If you only have the desktop app, open a chat in the **Code** tab and ask Claude: "Install the Claude Code plugin api-cost from the marketplace Confuser22/api-cost."

To get new versions by themselves, open `/plugin`, go to **Marketplaces**, pick `confuser22-api-cost` and turn on auto-update.

**What it needs:** Claude Code 2.1.331 or newer, in the Claude desktop app, or in a terminal with the fullscreen view on (`/tui fullscreen`). It was last checked on Claude Code 2.1.354 on Windows. The mod uses a Claude Code feature called [mods](https://code.claude.com/docs/en/plugins/mods/overview), which Anthropic or your organization can switch off.

## What you get

- **A running total** for this chat, with the tokens that went in and out.
- **Falling amounts.** Each request drops in under its model's name: green under $0.10, yellow under $0.50, red above that.
- **A list on hover:** what each model cost, with sub-agents listed apart, this chat's total, and the all-time total across every chat on your computer.
- **`/api-cost`:** the full breakdown, as text and in a side pane.
- **It remembers.** Close a chat and open it again, and its count carries on.

More detail, and how to change the prices, colours and timing: [api-cost/README.md](api-cost/README.md).

## Privacy

The mod makes no internet requests of its own. It saves token counts, model names and dollar totals in Claude Code's plugin storage on your computer, filed under each chat's id. It does not save your messages or Claude's answers.

## Where the estimate can be off

- Prices are a table inside the mod, last checked against [Anthropic's pricing page](https://platform.claude.com/docs/en/about-claude/pricing) on 22 December 2026. A model without a price shows "no price" and counts as $0. A brand new version of a known model may be priced as the older one until the table is updated.
- Haiku 5.5 costs more for prompts over 100,000 tokens. The mod always uses the lower price.
- Fast mode, US-only processing and paid tools such as web search cost extra on the API. The mod does not add those.
- The all-time total starts when you install the mod. Earlier chats are not counted.

## Remove it

```
/plugin uninstall api-cost@confuser22-api-cost
/plugin marketplace remove confuser22-api-cost
```

## Problems and ideas

Open an [issue](https://github.com/Confuser22/api-cost/issues). It helps to include the first line that `/api-cost` prints, because it shows the mod's version.

## License

[PolyForm Noncommercial 1.0.0](LICENSE). Use it, change it and share it for free for anything that is not commercial: personal use, hobby projects, study and research. The source is open to read. For commercial use, ask first by opening an [issue](https://github.com/Confuser22/api-cost/issues).

<sub>Made by [Confuser22](https://github.com/Confuser22). Not affiliated with or endorsed by Anthropic.</sub>
