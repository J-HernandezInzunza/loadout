# Recording demos

How to make, change and time Loadout's demo videos. It takes two steps:

1. **Record, here.** `npm run record` plays Loadout's stories in the real app and films them, plain, in light and dark.
2. **Polish, in `tools-showcase`.** `npm run showcase -- loadout` takes what you last recorded and adds the frame,
   captions and pointer. Every app gets the same look there, and it never films.

A **story** is one demo: a script that drives the app (`apps/desktop/flows/<story>.flow.ts`) and its captions
(`showcase/stories/<story>/story.json`). `showcase/showcase.json` lists the ones to make:
`install` and `sync`. A third, `entry` (sending edits back), is there but not listed for now.

## The commands

| Run | To | It saves |
|---|---|---|
| `npm run record:preview` | watch the stories live, in light, at the pace they're filmed | nothing |
| `npm run record` | film them | `showcase/recorded/<story>/`: the videos and screenshots, without captions or a pointer |
| `npm run showcase -- loadout`, in `tools-showcase` | finish what you last recorded | the finished demos and screenshots, in your copy of the site, where Loadout's page shows them |

Each takes story names at the end, for just those: `npm run record -- install`, `npm run showcase -- loadout install`.
A new recording of a story replaces its last one and leaves the others alone. Git ignores the recordings. The finished
demos are ordinary changes in `tools-showcase`: look at the page there, then commit them yourself. If they show
something Loadout hasn't released yet, wait for the release, since the live site won't build with them before it. A
change to the demos alone needs no release: `demoFiles` in `showcase/showcase.json` lists what counts as one, beside
`showcase/`. The README is never changed by any of this. None of this touches your real `~/.claude`, your accounts or
your installed Loadout's data.

## Changing a demo

| To change | Edit | Then |
|---|---|---|
| its steps, or how long it stays on one page (`linger`) | `apps/desktop/flows/<story>.flow.ts` | preview, record, polish |
| the pace of every story | `apps/desktop/flows/timing.ts` | preview, record, polish |
| its captions (up to 48 characters each) | `showcase/stories/<story>/story.json` | polish |
| the look, or how the pointer and captions move | `showcase/film/page.css` and `timing.ts` in `tools-showcase` | polish |

To add, remove or rename a scene, change it in both the flow and `story.json`, in the same order.

**The caption comes first, then what it describes.** Each scene in a flow is written in this order:

```ts
await scene("preview");                  // the caption lights up: "See every change before anything is written"
await press(b, "Install and set up");    // then what it says happens
await sees(b, "Nothing has been written yet");
await linger(read.glance);               // time to read what came up
```

- A click that comes just before a `scene` belongs to the caption before it. If that's not what it describes, move it below.
- **The pointer only moves to get to its next click.** It never points things out: the caption does that. When the next
  click is in a list, `scrollUnderPointer` rests the pointer on it and `pressHere` clicks it right there.
- What a click brings up stays under its caption. It's held with a `linger`, not given a scene of its own.
- A `linger` at the end of a scene is time to read before the next caption. The waits around a caption are otherwise the
  site's own (`npm run showcase:preview -- loadout` in `tools-showcase`), so a shorter one than those changes nothing.

## 1. A new machine, once

**The repo and its toolchain** (CONTRIBUTING.md, Setup):

```bash
git clone git@github.com:J-HernandezInzunza/loadout.git && cd loadout
nvm install && nvm use
npm ci
cargo fetch --manifest-path apps/desktop/src-tauri/Cargo.toml
npm run check            # compiles Tauri's dependencies the first time; a few minutes
```

**The GitHub client ID.** Create `apps/desktop/.env.local` with the Loadout OAuth app's client ID
(github.com → Settings → Developer settings → OAuth Apps → Loadout), or copy the file from your old
machine. Without it, sign-in in the app and `flows:connect` refuse to start.

```
LOADOUT_GITHUB_CLIENT_ID=...
```

**Push access to the demo repo.** Every seed resets a branch on
[J-HernandezInzunza/loadout-demo](https://github.com/J-HernandezInzunza/loadout-demo) with your own git
credentials, over HTTPS. If `git push` to a GitHub HTTPS URL asks for a password, run
`gh auth login`, then `gh auth setup-git`.

**The flows' GitHub token.** The flows open the app already connected to GitHub, with a token kept
outside the repo. Get it once:

```bash
npm run flows:connect    # prints a code and opens GitHub; approve it in the browser
```

It's stored in `~/Library/Application Support/loadout-dev/flows-github-token.json` (owner-only) and
doesn't expire. Revoking Loadout in GitHub's settings ends it; run `flows:connect` again then.

**For recording only:**

- **ffmpeg:** `brew install ffmpeg`.
- **Swift:** it comes with the Command Line Tools (`xcode-select --install`). The recorder compiles on
  first use.
- **Screen Recording permission:** the first recording asks for it, for whichever app runs the command
  (Terminal, iTerm, your editor). Grant it in System Settings → Privacy & Security → Screen & System
  Audio Recording, then quit and reopen that app.

**Check it works:**

```bash
npm run flows            # about 40 s; Loadout windows open and close on their own
```

Done when it reports 4 passed.

## 2. Preview and record

Quit every Loadout first, the installed one too (Cmd-Q, not just the window).

**Preview.** `npm run record:preview -- install` plays the story while you watch; leave Loadout's window in front. Changes
to a flow or to `timing.ts` show on the next run. When there's no debug build flows can use, or the app's own code
changed since the last one, it says so and builds first (about 40 s).

**Record.**

1. Turn on Do Not Disturb, and keep your hands off the mouse while it runs: the recorder films the
   window's region of the screen, so a notification or a window dragged over it ends up in the video. It
   moves the mouse up to the menu bar while a story plays, so nothing in the app is highlighted, and puts
   it back after.
2. `npm run record`, or `npm run record -- install` for one story. It rebuilds the debug app (about 40 s), then plays
   each story twice, in light and in dark, on your sharpest display.
3. It ends with `Recorded install, sync to showcase/recorded/`. If a story fails partway, its last recording stays as it
   was.

**To record `entry`,** add it to `stories` in `showcase/showcase.json`, then `npm run record -- entry`. It opens a real
pull request on the demo repo each time it plays, so twice per recording, and closes it at the end.

**What a story's folder holds**, for each theme: the film (`light.mp4`), the window's outline (`light.outline.png`), its
cue sheet (`light.cues.json`: when each scene starts, and where the pointer goes and clicks) and its screenshots
(`install-light.png`). `manifest.json` says which version and commit were filmed, and when.

**Another display:** the recorder picks the sharpest display (a Retina one over an external monitor).
To choose, list them and pass an ID:

```bash
apps/desktop/demo/.bin/recorder displays     # after the first recording has built it
RECORD_DISPLAY=<id> npm run record -- install
```

## 3. Show it live

To click through it yourself, on a call or in front of colleagues:

```bash
npm run app:profile -- ~/loadout-demo
```

It builds the debug app, then the first run makes and seeds `~/loadout-demo` (about a minute); later
runs reopen it as you left it.
The seeded machine has a team catalog and a copy in every state the app shows: installed, edited
locally, behind its source, switched off, pinned, installed by hand, and not installed. To show anything
that talks to GitHub, connect it in the app first (sidebar → GitHub → Connect). Delete the folder to
start over.

## 4. A new story

The easiest way is to ask an agent in this repo: the `flows` skill (`.claude/skills/flows/SKILL.md`)
knows the seeded states, the helpers and the cleanup rules. Describe the steps as a user would do them,
for example "open Sync, check for updates, sync release-notes", and ask for a story.

By hand:

1. Copy `install.flow.ts` to `apps/desktop/flows/<story>.flow.ts`. A flow is a Vitest test; `freshApp()` opens the app
   and cleans up after it, `press(b, "Button text")` clicks, `sees(b, "text")` waits for something on screen,
   `scene("<scene>")` marks where a scene starts, and `shot("<name>")` keeps a screenshot. Anything it does outside the
   profile (a pull request, a branch) it must undo, as `entry.flow.ts` does.
2. Write `showcase/stories/<story>/story.json`: a title, a caption for each scene, and a name and description for each
   screenshot. `showcase/README.md` in `tools-showcase` explains every field.
3. Add the story to `showcase/showcase.json`, which also switches screenshots, demos and the zoom toward clicks on or
   off. Zoom is off here: Loadout's pages use their full width, so it cuts text off.

A flow doesn't have to be a story: `frontmatter.flow.ts` only checks the app. `npm run flows` runs them all at full
speed, and saves nothing.

## 5. Using the videos

- **README or a GitHub comment:** drag the finished `.mp4` from `src/assets/loadout/demos/` in `tools-showcase` into the
  editor on github.com. GitHub uploads it and puts a link in the text that renders as a player.
- **Slack and the rest:** they're ordinary MP4s.

A video shows whatever the app looked like when you recorded it. After a UI change, record again.

## Troubleshooting

| Message | What to do |
|---|---|
| `Loadout is already running (pid …)` | Quit it with Cmd-Q; `pgrep -x loadout` should print nothing. A flow that crashed can leave one: `kill <pid>`. |
| `flows have no GitHub token yet` | `npm run flows:connect` |
| `no LOADOUT_GITHUB_CLIENT_ID in …/.env.local`, or the app's "no GitHub client ID" banner | Add it (section 1). The app picks it up on its next build. |
| a seed fails at `git push` or `git fetch` | Your git can't reach or push to the demo repo over HTTPS (section 1), or there's no network. |
| `no clickable button "…"` or `"…" never showed` | The wording on screen changed, or the app showed something else at that step. Run the flow alone (the skill says how) and compare with the app. |
| `the recorder didn't compile …` | The Command Line Tools are broken: `sudo rm -rf /Library/Developer/CommandLineTools`, then `xcode-select --install`. |
| `process … has no window on screen` | The window opened in another Space or behind a full-screen app. Leave full screen and record again. |
| `no frames were captured` | The window was covered or never drew. Record again, hands off. |
| a notification or another window in the video | Do Not Disturb, and nothing over the app's window while it records. |
| `macOS left another app active` | Click the Loadout window's title bar; the recording goes on by itself. Otherwise its window buttons film grey. |
| `the window is …, not 1100x760` | The display is too small for it. Pick another: `RECORD_DISPLAY=<id>` (section 2). |
| `swiftc is needed` or `ffmpeg is needed` | Section 1, "For recording only". |
