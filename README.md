# omp-session-messages

An [omp](https://github.com/can1357/oh-my-pi) extension that lists **the prompts you typed in this
chat** — nothing from your other sessions — in a scrollable overlay, where each prompt can be copied
to the system clipboard or pasted back into the composer.

omp's own ↑/↓ recall and `Ctrl+R` search read one prompt store shared by every session. This
extension reads the current session's own branch instead, so parallel sessions never mix.

## Install

1. Clone this repository somewhere stable.
2. Add its entry file to `extensions:` in `~/.omp/agent/config.yml`:

   ```yaml
   extensions:
     - /path/to/omp-session-messages/src/extension.ts
   ```

3. Restart omp.

To load it for a single run without touching your config, pass the entry file directly:
`omp -e /path/to/omp-session-messages/src/extension.ts`.

## Use

Run `/session-messages` or press `Alt+Shift+M`.

| Key | Action |
| --- | --- |
| `↑` / `↓`, `k` / `j` | move the selection |
| `PgUp` / `PgDn` | page |
| `g` / `G`, `Home` / `End` | first / last prompt |
| `Enter` | paste the selected prompt into the composer and close |
| `c` or `y` | copy the selected prompt to the system clipboard |
| `q` or `Esc` | close |

The list opens on your newest prompt and shows the time each one was sent. A prompt with several
lines is shown by its first line, marked `⏎+N` for the N further lines; copying or pasting always
uses the full text.

## What counts as one of your messages

- messages you typed (user messages attributed to you, or with no attribution);
- skill prompts you invoked, shown as `/skill:<name> <args>`;
- nothing before a `/clear` boundary — the overlay shows the chat as it stands now;
- never assistant replies, tool results, agent-injected messages or bookkeeping entries.

## Clipboard

The copy key shells out to the platform tool: `wl-copy` on Wayland, `xclip -selection clipboard` on
X11, `pbcopy` on macOS. With no display available the overlay reports `Clipboard unavailable`; there
is no OSC52 fallback.

## Development

```sh
bun install          # pinned dev dependencies
bun test             # unit tests, no omp needed
bunx tsc --noEmit    # type check
```

The repository's own rules are in [`AGENTS.md`](AGENTS.md).

## Independence

This repository is standalone. It contains no prpforge code and no workspace paths, and it depends
on nothing from prpforge at build or run time. Its development dependencies are exact-pinned and
build/type-only — omp's own extension API types (`@oh-my-pi/pi-coding-agent`), TypeScript and Bun's
type definitions; it has no runtime dependencies.

## Licence

MIT — see [`LICENSE`](LICENSE).
