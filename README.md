# Bingo Display

A local web application for running bingo games with an admin control page and a projected display page.

The app is built with Node.js, Express, Socket.IO, and plain HTML, CSS, and JavaScript. It is meant to stay simple enough to understand while still being useful for live bingo nights.

## What It Does

- Shows a large bingo display at `/display`
- Provides an admin control page at `/admin`
- Updates all connected pages instantly with Socket.IO
- Lets the admin call numbers manually, by quick typing, or randomly
- Tracks called numbers and the last 10 calls
- Supports multiple display layouts
- Shows winning pattern boards and pattern notes
- Includes BINGO and announcement screens
- Includes optional sound effects, voice calls, and recall audio
- Autosaves the current game state locally

## Requirements

- Node.js
- npm

## Install

From the project folder:

```bash
npm install
```

The project also has a `pnpm-lock.yaml` file, so `pnpm install` should work too if you prefer pnpm. Using npm is fine for normal use.

## Start The App

From the project folder:

```bash
npm start
```

Then open these pages:

- Admin page: `http://localhost:3000/admin`
- Display page: `http://localhost:3000/display`

For development, this command restarts the server when `server.js` changes:

```bash
npm run dev
```

## Outpost At Church

The Outpost installation uses two listeners. ProPresenter reads the display at
`http://192.168.1.55:18765/display` on the trusted church production network.
The admin listener stays on Outpost loopback. On the MacBook, run:

```bash
scripts/outpost-bingo admin
```

Keep that terminal open; the command opens `http://127.0.0.1:18766/admin`
on the MacBook once the tunnel responds.
The SSH key selected by the existing `outpost` alias authenticates the tunnel.
The display listener cannot send game-changing Socket.IO events. The app's
autosave lives at `/home/daniel/.local/share/bingo-display/game-state.json` on
Outpost, outside the replaceable app release.

A separate church-local HTTPS admin service is installed for an iPad on the
trusted production network at `https://192.168.1.55:18767/admin`. It requires
the existing Outpost private CA to be trusted on the iPad and a separate Bingo
passphrase. The certificate, key, and passphrase verifier stay in Outpost's
manually unlocked protected volume. The service is active on church Ethernet;
the owner approved and ran the narrow TCP 18767 firewall installer. An iPad
Safari sign-in on the church network is still pending. The MacBook SSH tunnel
remains the fallback and does not require the protected volume.

From this project folder on the MacBook:

```bash
scripts/outpost-bingo deploy   # install the current files and restart the service
scripts/outpost-bingo status   # service status and local HTTP checks
scripts/outpost-bingo logs     # live service log
scripts/outpost-bingo restart  # restart after a problem
scripts/outpost-bingo stop     # stop after the event if desired
scripts/outpost-bingo start    # start again
scripts/outpost-bingo backup   # copy current saved state to ignored outputs/
scripts/outpost-bingo secure-status   # check church HTTPS admin
scripts/outpost-bingo secure-restart  # interactive sudo restart after credential unlock
```

The service is enabled to start at boot. `deploy` copies only app code and its
pure-JavaScript dependencies; it does not overwrite game state. The church LAN
display requires a separate, narrow Outpost firewall rule. See the homelab
Outpost runbook for that rule, current deployment status, and the event test.

## Stop The App

In the terminal where the app is running, press:

```text
Control + C
```

That stops the local server.

## Display URLs

Normal display:

```text
http://localhost:3000/display
```

Display with optional fullscreen button:

```text
http://localhost:3000/display?fullscreen=1
```

Display with optional display-audio button:

```text
http://localhost:3000/display?audio=1
```

Display with both optional controls:

```text
http://localhost:3000/display?fullscreen=1&audio=1
```

For ProPresenter use, the normal `/display` page is usually best because ProPresenter handles the fullscreen output.

## Admin Features

The admin page is used to run the game:

- Quick Call input for typing numbers like `B7` or `7`
- Last 10 calls list
- Full bingo number board from B1 through O75
- Display View selector
- Winning Pattern selector
- Sound controls
- Correction Mode
- Call Random Number
- Undo Last Call
- Show BINGO
- Show Announcement
- Change Announcement Text
- Resume Game
- Reset Game
- Dark Mode for the admin page

## Display Views

The Display View selector supports:

- Main View
- Number Only
- Number + Last 10
- Pattern Board Only
- Last 10 Calls Only
- Game Board

The BINGO and Announcement screens temporarily replace the selected display view until Resume Game is pressed or another action hides them.

## Winning Patterns

The current pattern options are:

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

Some patterns disable the N column because the free space means N numbers are not needed for that goal.

## Sound

The Sound section includes:

- Number sound
- Voice calls
- BINGO fireworks sound
- Recall Last Number
- Enable Admin Audio

Browsers require a click before a page can play sound. For most live use, click **Enable Admin Audio** once on the admin page before the game starts. The admin computer will then be the sound source.

If you want the display page itself to play sound, open `/display?audio=1` and click **Enable Display Audio** on the display page.

## Announcements

The announcement screen can be used for welcome messages, thank-you messages, breaks, raffle notes, or other event messages.

Use **Change Announcement Text** on the admin page to edit the title and message. The announcement content is saved locally and is not cleared by Reset Game.

## Game State And Local Data

The game state is kept in memory while the server is running and is also autosaved to:

```text
data/game-state.json
```

That file stores things like:

- Called numbers
- Current display mode
- Selected winning pattern
- Sound settings
- Announcement text
- Whether BINGO or Announcement is showing

The `data/` folder is ignored by Git, so local game-night state does not get committed to GitHub.

## Project Structure

```text
server.js              Express and Socket.IO server
public/admin.html      Admin page markup
public/admin.js        Admin page behavior
public/display.html    Display page markup
public/display.js      Display page behavior
public/bingo-audio.js  Shared browser audio helper
public/styles.css      Styling for admin and display pages
data/game-state.json   Local autosave file, created at runtime
```

## GitHub

Remote repository:

```text
https://github.com/dschmagel/Bingo-display.git
```

Useful Git commands:

```bash
git status
git add .
git commit -m "Describe the change"
git push
git pull
```
