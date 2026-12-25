<p align="center"><img src="design/icon.svg" width="128" alt=""></p>

# mado

A calm Markdown reader and editor for **macOS** and **Linux**.
Read beautifully rendered Markdown, edit it as rich text or source, present it full screen, export it to PDF, Word, HTML, EPUB and more.

***

## Install

Downloads are on the [Releases](../../releases/latest) page.

### Linux

1. Download **`mado-linux-x86_64.tar.gz`** from the latest release (it lands in `~/Downloads`).

2. Run:

   ```sh
   cd ~/Downloads && tar xzf mado-linux-x86_64.tar.gz && ./mado-linux-x86_64/install.sh
   ```

3. At the end the installer offers to delete the downloaded archive and folder — press **Enter**,
   they're no longer needed.

Open mado from your launcher, or run `mado` / `mado notes.md` in a terminal.

mado installs for your user only — **no sudo, nothing outside your home folder**. The one exception:
if your system doesn't have WebKitGTK yet (the web engine mado draws with), the installer adds it
with pacman and asks for your password once.

**Where it goes**

| Location                                       | What                                            |
| ---------------------------------------------- | ----------------------------------------------- |
| `~/.local/bin/mado`                            | the app                                         |
| `~/.local/bin/mado-uninstall`                  | the uninstaller                                 |
| `~/.local/share/applications/mado.desktop`     | launcher entry                                  |
| `~/.local/share/icons/hicolor/*/apps/mado.png` | icon                                            |
| `~/.local/share/mado/`                         | list of installed files, for an exact uninstall |

Created by mado while you use it:

| Location                        | What                                                 |
| ------------------------------- | ---------------------------------------------------- |
| `~/.config/com.megu.mado/`      | settings (window size, …)                            |
| `~/.local/share/com.megu.mado/` | saved preferences (theme, recent files, language, …) |
| `~/.cache/com.megu.mado/`       | cache — safe to delete any time                      |

### macOS (Apple Silicon and Intel)

1. Download **`mado_<version>_aarch64.dmg`** (Apple Silicon: M1 or later) or
   **`mado_<version>_x64.dmg`** (Intel) and open it.
2. Drag **mado** into **Applications**.
3. Open mado. The first time macOS blocks it, because mado isn't notarized by Apple: go to
   **System Settings → Privacy & Security**, scroll down and press **Open Anyway**.

Space-bar previews of `.md` files in Finder (Quick Look) come with the app, pictures included.

***

## Update

Download the new release and install it the same way. Your settings are kept.

- **Linux:** run the install line again with the new archive. If mado is open it isn't closed —
  restart it to use the new version.
- **macOS:** drag the new mado into Applications and choose **Replace**.

***

## Uninstall — completely

### Linux

```sh
mado-uninstall
```

It lists everything it will delete and asks first, then removes the app, the launcher entry and
icons, every settings, cache and web-storage folder, and the "open .md with mado" association. If
the installer added WebKitGTK, it asks separately whether to remove that too (other apps may use
it). It finishes by checking that nothing is left. **Your documents are never touched.**
(`mado-uninstall --yes` skips the question.)

### macOS

Quit mado, then copy and run this as it is. `~` is your own home folder, and `com.megu.mado` is mado's
name inside the system, the same on every computer:

```sh
rm -rf /Applications/mado.app \
  ~/Library/Application\ Support/com.megu.mado \
  ~/Library/Caches/com.megu.mado \
  ~/Library/WebKit/com.megu.mado \
  ~/Library/HTTPStorages/com.megu.mado \
  ~/Library/Saved\ Application\ State/com.megu.mado.savedState \
  ~/Library/Preferences/com.megu.mado.plist \
  ~/Library/Containers/com.megu.mado.quicklook \
  ~/Library/Application\ Scripts/com.megu.mado.quicklook
```

That's the app plus everything it stores, including the Quick Look extension's own folders.
Your documents are never touched.

***

## Using mado

|                                           | macOS                                 | Linux                                   |
| ----------------------------------------- | ------------------------------------- | --------------------------------------- |
| New · Open · Save · Save As               | ⌘N · ⌘O · ⌘S · ⇧⌘S                    | Ctrl+N · Ctrl+O · Ctrl+S · Ctrl+Shift+S |
| New from clipboard                        | ⇧⌘N                                   | Ctrl+Shift+N                            |
| Back · Forward                            | ⌥⌘← · ⌥⌘→ (also ⌘← · ⌘→ when reading) | Ctrl+\[ · Ctrl+] or Alt+← · Alt+→       |
| Preview · Edit · Source · Split · Present | ⌘1 – ⌘5                               | Ctrl+1 – Ctrl+5                         |
| Find                                      | ⌘F                                    | Ctrl+F                                  |
| Toggle sidebar                            | ⌃⌘S                                   | Ctrl+\\                                 |
| Zoom in · out · reset                     | ⌘= · ⌘- · ⌘0                          | Ctrl+= · Ctrl+- · Ctrl+0                |
| Export PDF · Export again                 | ⇧⌘P · ⌥⌘E                             | Ctrl+Shift+P · Ctrl+Alt+E               |
| Close tab · Quit                          | ⌘W · ⌘Q                               | Ctrl+W · Ctrl+Q                         |

- **Themes:** Original, Dark, High Contrast, Solarized, One Dark Pro, Catppuccin (Mocha),
  Neumann — or follow the system. **Custom** is yours: choose its colors, or start from another theme's.
  Finder previews use the same one.
- **Fonts:** Inter, Lora, Ioskeley Mono, Iosevka, Maple Mono, or your system's.
- **Rendering:** GitHub-flavored Markdown, callouts (`> [!NOTE]`), footnotes, frontmatter, math
  (KaTeX), Mermaid diagrams, syntax-highlighted code.
- **Tasks:** click a checkbox in Preview, Split or Present to tick it. Only that character of the file
  changes, and it's saved at once (unless you have other unsaved edits: then it waits for your save).
  Nothing else can be edited while reading.
- **Linked notes:** links to other files open in mado, and so do `[[note]]`, `[[note#heading]]` and
  `[[note|text]]`. mado looks beside the document, then through the rest of its vault or Git repository.
  Back returns to the exact spot; a mouse's side buttons work too.
- **New from clipboard:** copy an answer from an AI tool and read it properly rendered.
- **Formatting bar:** in Edit and Source modes, for headings, lists, tables, images and the rest.
- **Always current:** when another program changes an open file, mado shows the new version. If you
  have unsaved edits it keeps them and asks before overwriting anything.
- **Export:** PDF (paper size, orientation, margins, paginated or one long page), Word, HTML, EPUB,
  LaTeX, reStructuredText, AsciiDoc, RTF, MediaWiki, Textile, Djot, OPML, Markdown, plain text.
- **Languages:** English, Español, Deutsch, 日本語, 简体中文 (Settings → General → Language).

**On Hyprland and other tiling desktops:** no title bar or in-window menu bar — mado fits the tiling
layout, and every action is on the shortcuts above. PDFs are saved straight to a file, no print
dialog. On NVIDIA GPUs mado automatically avoids a known WebKit/Wayland rendering issue.

***

## License

[MIT](LICENSE). The libraries and fonts mado includes keep their own licenses, listed in
[THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt).
