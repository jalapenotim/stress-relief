# Stress Relief for Mac and Windows

A port to the Mac and to today's Windows of the Windows toy `StressRelief.EXE` ("Desktop Games", 2000). Smash a picture of your
desktop with nine tools. Your real files and windows are never touched.

There are two games: **Stress Relief**, and **Stress Relief Christmas**, a port of the Christmas version
(`desktopx.exe`, "Desktop Games Christmassy") with candy, gifts, snow and goblins.

Original game (c) Ing. Miroslav Nemecek, www.gemtree.com, released as freeware. The art, sounds and
game rules here are taken from that program.

## Play it

Play in the browser or download the apps at **https://jalapenotim.github.io/stress-relief/**. All downloads are also on the
[Releases page](https://github.com/jalapenotim/stress-relief/releases/latest).

**In a browser, nothing to install.** Copy `StressRelief.html` or
`StressReliefChristmas.html` to the Mac and open it in Chrome.
*Smash my screen* asks to share your screen, takes one picture and stops sharing. If the browser
can't do that, drop or paste a screenshot onto the page (Cmd-Shift-3 makes one).

**On a phone or tablet.** The same two HTML files work with touch, upright or on their side. A phone's browser can't
capture the screen, so take a screenshot first and choose it with *Smash a screenshot or photo*, or use the sample desktop.
Android can open a copied file in Chrome. An iPhone or iPad only previews a copied file without running it, so open the
website above in Safari instead.

**As a Mac app.** The app takes the picture itself and covers the whole screen. It has to be built
on a Mac once:

    xcode-select --install      # only if you don't have Apple's command line tools
    bash mac/build.sh

That makes `Stress Relief.app` and `Stress Relief Christmas.app` in `build/`. Without a Mac, push this
folder to GitHub: the workflow in `.github/workflows/mac.yml` builds the apps on a GitHub Mac and
offers them as a download.

On first start, turn on the app (each one separately) under System Settings > Privacy & Security > Screen Recording
and open it again. The app isn't signed with an Apple developer account, so a downloaded copy is
blocked at first: try to open it, then choose *Open Anyway* in System Settings > Privacy & Security.

**As a Windows program.** `StressRelief-windows.exe` and `StressReliefChristmas-windows.exe` need no
installing. They use Microsoft Edge WebView2, which is part of Windows 11. They aren't signed, so
Windows may warn about a downloaded copy: choose *More info*, then *Run anyway*. To build them:

    powershell -ExecutionPolicy Bypass -File windows\build.ps1

They keep a small browser folder in `%LOCALAPPDATA%\Stress Relief` (and `Stress Relief Christmas`),
which is safe to delete.

## Controls

| | |
|---|---|
| 1 to 9 (or F1 to F9) | hammer, chain-saw, machine gun, flame-thrower, color-thrower, phaser, stamp, termites, washing |
| in the Christmas version | rock candy, knife, ice gun, candle, gift thrower, snow gun, stamp, goblins, extinguisher |
| click or hold | use the tool |
| right-click, two-finger click or Ctrl-click | menu |
| Esc | menu; again to quit |
| on a touch screen | tap or hold to use the tool; *Menu* button for the tools, then *Quit* to leave |

## Files

- `StressRelief.html`, `StressReliefChristmas.html`: the finished games, one file each. Made by `tools/build.py`; don't edit them.
- `index.html`, `site/`: the front page of the website, which GitHub Pages serves from `main`.
- `src/`: the game's source.
- `assets/`: art and sounds extracted from the EXEs. Both games use the same sounds.
- `tools/build.py`: rebuilds the HTML. Give it the path of either EXE to extract its assets again.
- `mac/`: the native Mac app around the games.
- `windows/`: the Windows program around the games.
