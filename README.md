# Stress Relief for Mac

A Mac port of the Windows toy `StressRelief.EXE` ("Desktop Games", 2000). Smash a picture of your
desktop with nine tools. Your real files and windows are never touched.

Original game (c) Ing. Miroslav Nemecek, www.gemtree.com, released as freeware. The art, sounds and
game rules here are taken from that program.

## Play it

**In a browser, nothing to install.** Copy `StressRelief.html` to the Mac and open it in Chrome.
*Smash my screen* asks to share your screen, takes one picture and stops sharing. If the browser
can't do that, drop or paste a screenshot onto the page (Cmd-Shift-3 makes one).

**As a Mac app.** The app takes the picture itself and covers the whole screen. It has to be built
on a Mac once:

    xcode-select --install      # only if you don't have Apple's command line tools
    bash mac/build.sh

That makes `build/Stress Relief.app`. Without a Mac, push this folder to GitHub: the workflow in
`.github/workflows/mac.yml` builds the app on a GitHub Mac and offers it as a download.

On first start, turn on Stress Relief under System Settings > Privacy & Security > Screen Recording
and open it again. The app isn't signed with an Apple developer account, so a downloaded copy is
blocked at first: try to open it, then choose *Open Anyway* in System Settings > Privacy & Security.

## Controls

| | |
|---|---|
| 1 to 9 (or F1 to F9) | hammer, chain-saw, machine gun, flame-thrower, color-thrower, phaser, stamp, termites, washing |
| click or hold | use the tool |
| right-click, two-finger click or Ctrl-click | menu |
| Esc | menu; again to quit |

## Files

- `StressRelief.html`: the finished game in one file. Made by `tools/build.py`; don't edit it.
- `src/`: the game's source.
- `assets/`: art and sounds extracted from the EXE.
- `tools/build.py`: rebuilds the HTML. Give it the path of the EXE to extract the assets again.
- `mac/`: the native Mac app around the game.
