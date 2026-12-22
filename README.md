# Chat Folders

A SillyTavern extension that turns the Recent Chats list on the welcome screen into folders: one per character or group, with branches nested under the chat they came from.

Built for long-running roleplays with lots of branches and checkpoints, where the flat recent list stops being useful.

![Recent Chats showing pinned conversations and two expanded folders. Each branch family sits in an outlined box, matching symbols in the Fork column link nested chats to their parents, and the last opened chat is highlighted.](docs/images/chat-folders.png)

## Features

- **One folder per character or group**, showing its chat count, message count and last activity.
- **A summary for each branched chat** shows the number of branches and checkpoints at every depth, the total messages across all copies, and the latest activity. Expand it to see the original and its branches.
- **Forked from** shows the direct parent’s symbol and the SillyTavern message number, even when sorting puts other rows between the two chats.
- **Pinned conversations** folder at the top. It uses SillyTavern's own pins, so pins carry over if you turn the extension off. Pinned chats also stay in their normal folder.
- **Sort by clicking the column headers**, for folders and for the chats inside them:
  - Folders: Character, Lorebook, Threads, Messages, Last active
  - Chats: Branch (name), Lorebook, Forked from, Messages, Last active
  - Lorebook sorts A–Z or Z–A with "None" last, then by name, so characters from the same world end up together
  - The chat sort is shared by every folder
- **Customizable columns** with widths shared by folders, chats and pinned conversations, so they stay lined up. Threads and Fork resize together, and pinned chats leave that space blank. Each list keeps its own order and visibility.
- **Dates that fit the column.** As Last active gets narrower, dates go from “Monday, December 21, 2026” to “Dec 21, 2026”, “12/21/2026” and “12/21” (with the year added for earlier years). The order follows your browser's language. Hover over a date for the full date and time.
- **Lorebook dropdowns** for each character and each chat, including "Create new…". A character's extra books are shown as tags.
- **Rename and delete** chats from the list.
- **Expand/collapse all**: a button per folder for its branches, and two floating buttons: one for every folder and one for every branch. Drag either to move both; they remember where you put them. Expanding all branches leaves closed folders closed and shows their branches once you open them.
- Open/closed folders are remembered between visits.
- **Find your place again.** When you leave a chat, the list opens its folder, scrolls to it and highlights it. Renaming a chat in the main list moves the highlight and keyboard focus to the renamed row without opening the chat.
- **Chat Top Bar sidebar:** if you use the [Chat Top Bar](https://github.com/SillyTavern/Extension-TopInfoBar) extension, its sidebar shows every chat as folders instead of only the current character's chats. The open chat is highlighted and its folder opens on its own. The sidebar is a compact version of the main list: one line per chat with its name and a short date, in the order set by the main list's column headings. Hover over a chat to pin, rename or delete it.

  <img src="docs/images/sidebar.png" width="368" alt="The Chat Top Bar sidebar showing the same folders as a compact list, with one line per chat and the open chat highlighted.">

- Optional [Memory Books](https://github.com/aikohanasaki/SillyTavern-MemoryBooks) integration (see below).

## Installation

1. In SillyTavern, open **Extensions → Install Extension**.
2. Paste `https://github.com/fyne4247/SillyTavern-ChatFolders` and press Install.
3. Go to the welcome screen (close any open chat).

## Usage

- Click a **folder** to open or close it.
- Click a **branch summary** to expand it. The original chat comes first. Each real chat keeps its own lorebook, pin, rename and delete controls. Automatic titles are shortened by default. Hover over a name to see the full filename.
- Click a **chat's name** to open it. On a nested parent, click the chevron or the rest of the row to toggle its branches. A double-click on the row opens the chat. With the chat name focused, Space toggles and Enter opens.
- Click a **column header** to sort by it; click again to reverse.
- Click **Columns** above the folder list. Choose the list you want to customize. Check or uncheck columns, use the up/down buttons to reorder them, and enter widths in pixels. Leave a width blank for automatic sizing. Names and row actions always stay available.
- Drag the small divider next to a column heading to resize it. Nearby columns may adjust to keep the row fitted as you drag. With the divider focused, Left/Right adjust its width and Home restores automatic sizing. Double-clicking a divider also restores its automatic width.
- Column preferences are saved automatically. **Reset this list** restores its original order, visibility and automatic widths. Resetting widths in one list resets them in the others. Columns shrink to stay on one line when the list gets narrower, and wrap in very narrow lists.
- Use the **thumbtack** on a chat to pin or unpin it.
- Drag the **floating buttons** to move them; click one to expand or collapse all folders or all branches.

## Reading a branch family

**3 branches** means the original plus three descendants. For chats with 77, 89, 45 and 17 messages, the summary shows **228 messages**. Shared history is counted in each chat. The summary uses the latest activity of all four. Pinned conversations stay flat and show each chat’s own totals.

An expanded family sits in a lighter, outlined box, so chats outside the box are separate conversations.

Chat Folders assigns a symbol to each top-level chat and each parent when you open its folder. Click the symbol on a summary or beside a chat name to choose another or use **Pick at random**. Choices are saved in your SillyTavern settings and stay with the chat as you sort. Symbols already used by a parent in that folder are reserved.

Hover over a chat’s **Messages** count for its latest user and AI turns. Hover over its **Forked from** reference for the first message that differs from the direct parent, including a different swipe at the split itself. Keyboard focus also shows previews. Press Escape to dismiss. Long turns are excerpted.

In **Forked from** (shown as **Fork** in narrow columns), the symbol identifies the direct parent. Click the reference to highlight that row without opening the chat. Sort by the column to order siblings by their split points, keeping descendants together and unknown points last. The top level stays ordered by recent activity when sorting by fork.

| Example | Meaning |
|---|---|
| `#15` | SillyTavern recorded a branch or checkpoint link on message 15. The greeting is `#0`. |
| `≈#15` | The last shared message appears to be 15. Edits, swipes or truncation can change this estimate. |
| `?` | No reliable point was found, or a chat could not be read. Hover to see why. Reopen the branch to retry a failed read. |

Chat Folders uses SillyTavern’s parent links to group chats. It reads the relevant chats on demand when fork references come into view or you sort by fork. It checks the parent for a recorded link before comparing messages with the child. The lookup does not write to chat files or save message text in settings. TimelinesPlus is optional.

## Settings

In **Extensions → Chat Folders**:

| Setting | Default | What it does |
|---|---|---|
| Enable Chat Folders | On | Off brings back SillyTavern's normal list |
| Enable Pinned Folder | On | Hide the Pinned folder (pins themselves are kept) |
| Shorten automatic chat titles | On | Show shorter labels for SillyTavern’s timestamped titles in branch trees. Turn this off to show the full titles in Recent Chats and the sidebar. Custom titles and filenames stay unchanged. |
| Enable Expand All Buttons | On | Hide the floating buttons |
| Reset Position | | Puts the floating buttons back in the corner of the list |
| Sidebar override | On | Chat Top Bar only: show the folders in its sidebar |
| Rename chat-linked lorebooks | On | Requires Memory Books; skips character-linked and shared books |
| Auto-link Memory Books to chats | Asked when needed | Manual Lorebook Mode only; see below |

Deleting a chat always asks for confirmation.

## Memory Books (optional)

Everything works without Memory Books, and most Memory Books users won't notice anything: normally Memory Books writes memories into the chat's own lorebook, so there's nothing for Chat Folders to do.

Auto-linking and manual book selection use Memory Books’ **Manual Lorebook Mode**. Renaming also works outside manual mode:

- If some chats have a manual-mode Memory Book but no lorebook, Chat Folders asks once whether to **link those books as their lorebooks**. Saying yes saves the lorebook into those chats. Choosing "None" for a chat is remembered, and it won't be linked again. Characters with a Memory Books lock get their locked book the same way.
- Picking a lorebook in Chat Folders also points Memory Books at that book.
- Renaming a chat also renames its chat-level lorebook to the new chat name and updates its Memory Books manual link when that link points to the same book. This is on by default and can be turned off in Chat Folders settings. It requires Memory Books to be enabled. Books linked to any character (including active character locks), another chat, a persona, or globally are left alone. An existing book with the new name is never overwritten. If saving or relinking fails, the original book is kept; a new copy may also remain for recovery.
- Opening a previously renamed branch repairs a recognizable stale Memory Books copy record before Memory Books processes the chat. This covers a single copied book named after the chat, used exclusively by that chat; shared books and ambiguous records are left alone. Existing duplicate lorebooks are not deleted.
- Linking follows manual mode live: turn manual mode off and it stops, turn it back on and it picks up again with your earlier answer.
- Characters with a Memory Books lock show a lock tag.

## Good to know

- **Big libraries:** the list reads the header of every chat each time the welcome screen opens. With thousands of chats this can take a few seconds. If it takes longer than 20 seconds, SillyTavern's normal list is shown instead.
- **Pins after turning the extension off:** SillyTavern's own list remembers pins from when the page loaded. If you pin chats here and then switch the extension off, reload the page to see them in the normal list.
- **Branch links on rename/delete:** SillyTavern currently doesn't update a branch's "Back to main chat" link when its parent is renamed or deleted. Chat Folders shows branches by that link, so a branch whose parent was renamed or deleted will show up as its own top-level chat.

### How is this different from Chat Collections?

[Chat Collections](https://github.com/starcore42/SillyTavern-Chat-Collections) lets you build your own virtual folders. Chat Folders is automatic: it groups by character, nests branches by their real parent links, and adds lorebook, pin and Memory Books handling to the welcome screen itself.

## Requirements

- SillyTavern 1.19.0 or newer. Older versions are untested.
- No server plugin needed.

## Development checks

Run `node --test *.test.mjs` for the local tests. The optional browser tests use synthetic rows and chats. Set `CF_PLAYWRIGHT_MODULE` to a local Playwright module entry point and `CF_CHROME_PATH` to a Chromium or Chrome executable to run them.

## License

AGPL-3.0. See [LICENSE](LICENSE).

The bundled [Lucide](https://lucide.dev/) symbols include artwork derived from Feather. See the [Lucide and Feather license notices](vendor/lucide/LICENSE).
