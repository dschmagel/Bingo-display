# Project Status

Last reviewed: 2026-09-06

## Project Location

```text
/Users/dschmagel/Documents/Codex/Projects/Games/Bingo_Game
```

## Current Branch

```text
admin-tweeks
```

## Current State

This is a working local bingo display app. It has an admin page for running the game and a display page for projection or ProPresenter use.

The project currently uses:

- Node.js
- Express
- Socket.IO
- Plain HTML
- Plain CSS
- Plain browser JavaScript

No frontend framework is used.

## Main Pages

- `/admin` controls the game.
- `/display` shows the public display.
- `/` redirects to `/display`.

## Implemented Features

- Manual number calling with buttons for B1 through O75
- Quick Call text input
- Random number caller
- Called-number highlighting
- Protection against calling the same number twice
- Correction Mode for removing called numbers
- Undo Last Call
- Last 10 calls on admin
- Last 10 display views
- Full game board display view
- Multiple display modes
- Multiple winning pattern options
- Pattern board visual
- Pattern-only view with notes
- Pattern-specific N-column disabling
- BINGO screen with celebration styling and fireworks
- Announcement screen with editable title/message
- Admin dark mode
- Sound toggles
- Admin audio enable flow
- Optional display audio enable flow
- Recall Last Number audio button
- Optional display fullscreen button using `/display?fullscreen=1`
- Local autosave to `data/game-state.json`

## Display Modes

The current display mode values are:

- `main`
- `number`
- `number-recent`
- `pattern`
- `recent`
- `board`

These are stored in server state and sent to all connected display pages.

## Winning Patterns

The current winning patterns are:

- Regular Bingo
- Hard Line No Space
- Double Bingo
- Corners
- Four Corners or Inner Corners
- X
- Checkbox
- Postage Stamp
- Two Postage Stamps
- Floating Postage Stamp
- Floating Two Postage Stamps
- Picture Frame
- Box
- Blackout

The pattern visuals are generated in `public/display.js`.

Patterns that currently disable the N column:

- Corners
- Four Corners or Inner Corners
- X
- Checkbox
- Postage Stamp
- Two Postage Stamps

## Important Data And Configuration

Runtime state is autosaved to:

```text
data/game-state.json
```

That file is created by the app and is intentionally ignored by Git.

The saved state includes:

- `calledNumbers`
- `currentNumber`
- `previousNumber`
- `showBingo`
- `showWelcome`
- `pattern`
- `displayMode`
- `soundSettings`
- `welcomeContent`

Default server port:

```text
3000
```

The port can be changed with the `PORT` environment variable.

## Sound Notes

Browser audio requires a user click before sound can play.

Current practical setup:

- Use **Enable Admin Audio** on `/admin` when the admin computer should play sound.
- Use `/display?audio=1` only if the display page itself should play sound.
- Use `/display?fullscreen=1` when showing the display directly in a browser and a fullscreen button is useful.

For ProPresenter, normal `/display` is usually the cleanest option.

## Current Scripts

```bash
npm start
npm run dev
```

`npm start` runs `node server.js`.

`npm run dev` runs `node --watch server.js`.

## Known Limitations

- State is saved locally but there is no database.
- There is no multi-game archive or named session history.
- Sound uses browser-generated tones and browser speech synthesis, so exact voice/sound quality depends on the browser and computer.
- Display fullscreen and display audio still require a click on the display page because of browser security rules.
- The admin page is functional, but the top controls are getting crowded as features are added.
- There are no automated browser/UI tests yet.

## Remaining Work Ideas

- Add sound test buttons for pre-event checks.
- Add a display connection indicator on admin.
- Add named game presets.
- Add editable pattern notes from admin.
- Add export/download for the full call history.
- Add a cleaner admin settings layout if more controls are added.
- Add basic automated tests for server events and game-state rules.
- Consider separating pattern data into its own file if the pattern list keeps growing.

## Verification Performed During This Review

- Read the project structure.
- Reviewed `package.json`.
- Reviewed the server state and Socket.IO events.
- Reviewed admin and display JavaScript behavior.
- Reviewed Git status before documentation edits.
