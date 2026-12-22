# API cost estimate: the details

This page explains each part of the mod, how to change it, how to check it and
how to remove it. For what it is and how to install it, see the
[main README](../README.md). The install line is:

```
/plugin install api-cost --marketplace Confuser22/api-cost
```

Everything here is an estimate at Anthropic's API list prices. It is not a bill.

## What each part shows

### Beside the message box

- **The total.** What this chat would have cost so far.
- **In and out.** The tokens sent and the tokens written. "In" counts only new
  tokens. Tokens read again from the cache are part of the price, but they are
  not in this number.
- **The falling amount.** Each request's cost appears above the total with its
  model's name, such as Opus or Haiku. It hangs for a second and a half, then
  falls and is added. Under $0.10 it is green, under $0.50 yellow, and from
  $0.50 up red.

With reduced motion on, the amount is added without the fall.

The readout is only for looking at. Clicking or dragging it does nothing.

This spot exists in the Claude desktop app, and in the terminal when Claude
Code uses its fullscreen view. It needs Claude Code 2.1.331 or newer.

### The list on hover

Rest the pointer on the total to see:

- **This session:** the total for this chat.
- **All time:** the total for every chat on this computer.
- **Each model:** its cost and its tokens, the most expensive first. Work done
  by sub-agents is on its own line, marked "sub-agents".

### `/api-cost`

Type `/api-cost` for the full breakdown. It answers in the chat and also opens a
side pane. Both show the total, each model, the tokens read again from the
cache, the all-time total, and Claude Code's own estimate when it has one.

- The first line of the answer in the chat gives the mod's version.
- **Smaller** and **Bigger** in the pane change the size of the large number.
  A terminal does not have these two buttons.
- **Reset count** in the pane sets this chat back to zero. The all-time total
  stays as it is.

## How it counts

- It counts the requests Claude makes in the chat, sub-agents included.
  Requests made before the mod was installed are not counted.
- The count is saved after each request. Close a chat and open it again, and
  the count carries on.
- It keeps the counts of about 200 chats. When an old one is dropped, its cost
  stays in the all-time total.
- A model with no price in the table counts as $0. The list and the pane say so.

## Changing it

You need your own copy, because an update replaces the installed one.

1. Remove the installed version, as shown under [Removing it](#removing-it).
2. Download this repository to a folder on your computer. Leave spaces out of
   the folder's path.
3. Install from that folder:
   `/plugin install api-cost --marketplace <full path to the folder>`

After that, your edits show up in new chats. In a chat that is already open,
type `/reload-plugins`.

| To change | Edit |
| :- | :- |
| Prices | `RATES`, at the top of `hooks/cost.ts` |
| How long an amount hangs before it falls | `HOLD_MS`, in `hooks/meter.tsx` |
| Where green turns yellow, and yellow turns red | `SMALL_USD` and `LARGE_USD`, in `hooks/meter.tsx` |
| Typeface and colours of the large number in the pane | `FONT_FAMILY` and the colours under it, in `hooks/svg.ts` |

Prices are in US dollars per million tokens. A new price also changes the totals
of chats already counted. It does not change what is already in the all-time
total.

## Running the checks

In a terminal, from the top folder of the repository:

```
claude plugin validate ./api-cost
claude plugin test ./api-cost
```

The first checks that the mod is put together correctly. The second runs the
tests in `tests/`. Some tests check the prices the mod ships with, so they fail
after you change those prices. Update the numbers in the tests to match.

## Removing it

```
/plugin uninstall api-cost@confuser22-api-cost
/plugin marketplace remove confuser22-api-cost
```

In the desktop app you can also click **+** next to the message box, then
**Plugins**, then **Manage plugins**.

The saved counts are in `.claude/plugins/store` in your home folder, in a file
whose name starts with `api-cost`. If it is still there afterwards and you do
not want it, delete it.
