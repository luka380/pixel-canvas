# Pixel Canvas

A web application for drawing pixel pictures together. Everybody who has a picture open sees every pixel and every
cursor as it happens, on a computer or a phone.

It began as a university course project in December 2024 and was later completed and rebuilt.

![Three people drawing on a picture of a mountain lake](docs/screenshots/drawing.png)

| Gallery                                                             | The same picture in the dark theme                           |
| ------------------------------------------------------------------- | ------------------------------------------------------------ |
| ![Gallery with search and thumbnails](docs/screenshots/gallery.png) | ![Drawing page in the dark theme](docs/screenshots/dark.png) |

| Start page                                                        | On a phone                                                                           |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| ![Start page with the latest pictures](docs/screenshots/home.png) | ![Drawing, choosing a colour and the gallery on a phone](docs/screenshots/phone.png) |

The people in the pictures are invented. The example pictures are drawn by code, in `backend/src/demo/drawings.ts`.

## Features

- **Drawing**: pencil and eraser in 16 sizes, fill, picking a colour from the picture, a palette, any other colour,
  the last used colours, clear, undo and redo
- **Together**: live changes, cursors with names, and a list of who is there. Undo takes back only your own work, also
  when others have painted over it
- **Large pictures** of up to 256 × 256 cells, with zooming and moving by mouse, touchpad or two fingers
- **Rights**: the owner chooses who may draw: only the owner, invited people, or everybody who is logged in. Everybody
  can watch, also without an account
- **Gallery** with thumbnails, search, three orders and pages, and an overview of your own pictures and of those you
  are invited to
- **Accounts**: changing the password, which also ends all other sessions, and deleting the account with its pictures
- **Owners** can rename, resize and delete their pictures, also while others are drawing
- **Export** as PNG, with up to 32 × 32 pixels per cell
- Usable with the keyboard alone, and with a light and a dark theme

| Key                            | On the drawing page                                                                    |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| P, E, F, I, H                  | Pencil, eraser, fill, pick a colour, move the picture                                  |
| Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z | Undo, redo (Cmd on a Mac)                                                              |
| +, -, 0                        | Zoom in, zoom out, show everything                                                     |
| [ and ]                        | Smaller or larger pencil                                                               |
| Arrow keys, Space              | When the picture has the focus: go to a cell, use the tool. Holding Space draws a line |

## Technology

| Part        | Built with                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------- |
| `frontend/` | Vue 3, Pinia, Vue Router, TypeScript, Vite                                                  |
| `backend/`  | Node.js 24, Express 5, `ws` for WebSockets, TypeORM, TypeScript                             |
| `shared/`   | The drawing model, the messages and the browser's side of the live connection. Used by both |
| Storage     | PostgreSQL 18                                                                               |

One server process serves the pages, the HTTP interface under `/api` and the live connection.

## Running it

You need Docker with Compose. Nothing else has to be installed.

1. Create the settings file and fill in `DB_PASSWORD`. The comments in it say how to generate one.

   ```bash
   cp .env.example .env
   ```

   To log in as the invented users of the example pictures, also set a `DEMO_PASSWORD`.

2. Start everything.

   ```bash
   docker compose up --build --wait
   ```

3. Open <http://localhost:8090>, register, and draw. For company, open a second browser or a private window and register
   somebody else. With a `DEMO_PASSWORD` you can also log in as `mila`, `nikola` or `tara`.

`docker compose down` stops the application. With `-v` it also deletes the data.

## Configuration

Docker Compose reads these from `.env`. The server does not start without the required ones, and says which are missing.

| Variable                     | Required                      | Purpose                                                                                                                                                  |
| ---------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DB_PASSWORD`                | yes                           | Password of the database, set when the database is first created                                                                                         |
| `DEMO_DATA`                  | no, `true`                    | Adds the example pictures, but only to an empty database                                                                                                 |
| `DEMO_PASSWORD`              | no                            | Password of the example users. Without it, nobody can log in as them. Whoever knows it can also change it or delete these users                          |
| `WEB_ADDRESS`, `WEB_PORT`    | no, `127.0.0.1` and `8090`    | Where the application is available                                                                                                                       |
| `APP_ORIGINS`                | no, localhost with `WEB_PORT` | All addresses that people type into the browser, such as `https://pixels.example.com`, separated by commas. On other addresses nobody can log in or draw |
| `TRUSTED_PROXIES`            | no, `0`                       | How many proxies stand in front of the application                                                                                                       |
| `MAX_PICTURES_PER_USER`      | no, `100`                     |                                                                                                                                                          |
| `MAX_REGISTRATIONS_PER_HOUR` | no, `20`                      | Per address                                                                                                                                              |

To try it on a phone in the same network, set `WEB_ADDRESS=0.0.0.0` and
`APP_ORIGINS=http://localhost:8090,http://<address of the computer>:8090`.

## How live drawing works

The goal is that everybody ends with the same picture, whatever the order and the delay of the messages.

1. **The server decides the order.** A browser shows its own strokes at once and sends them as changes, for example
   "paint these cells red". The server gives each change the next number and passes it on to everybody, the sender
   included.
2. **A picture is the result of its changes in that order** (`shared/src/document.ts`). Every browser keeps the
   confirmed picture and shows its own unconfirmed changes on top. When they come back with a number, they move to their
   place in the order, which is the same for all.
3. **Undo leaves out an action** instead of painting over it. The latest changes are kept as layers above a fixed base,
   so what others did below or above appears unchanged. The rule for how far back it goes is below.
4. **After an interruption** the browser says which number it saw last and gets only what it missed. Its own changes are
   numbered as well, so the server recognises those that it already has.
5. **Changes are saved** two seconds after the first one, when the last person leaves and when the server stops. Browsers
   keep their own changes until the server says that they are in the database. If the server crashes, they send them again.
   If the connection to the database breaks while it confirms, the server recognises its own work and goes on.

### How much can be undone

**Everybody can take back at least their last 20 steps, whatever others do, and up to 200 while there is room.** A step
is a stroke, a fill or a clear, of any size. This also holds after a reload.

A picture remembers 1020 steps in total, so with five people or fewer everybody has the full 200. When there is no more
room, each new step makes one old step permanent: the oldest one of whoever has not drawn for the longest time and has
more than 20. Nobody ever loses more than their oldest step at once.

There are two exceptions. The 20 steps can go, one by one, when more than 50 other people have drawn on the picture since.
And changing the size makes everything before it permanent.

### What travels

Only changes travel, not whole pictures. The complete picture is sent once, when somebody opens it or has missed too
much. The test in `backend/test/convergence.test.ts` runs the real code of both sides through random sequences of
actions by five windows, with delays, lost connections, restarts, crashes, lost answers of the database and resizing in
between.

## Security

- Passwords are hashed with Argon2id. After 5 failed logins for an account from one address, 30 from one address or 50
  for one account, further attempts are refused for 15 minutes.
- A login is a random token in a cookie that scripts and other websites cannot use. The database contains only its hash.
  It never appears in an address, and logging out ends it at once, also for open pictures. A new password ends all other
  logins.
- The server checks the rights for every request and for every single change. A right that is withdrawn ends immediately.
- Requests and WebSocket connections from other websites are refused.
- Everything that comes in is checked and limited: size and number of messages, connections, size and number of pictures.
- A picture has places for 50 people who draw and for 50 visitors, of whom 20 can come from one address. The owner always
  gets in, so nobody can be kept out of their own picture by a crowd.
- A content security policy allows only files of the application itself.

For public use, put a proxy with HTTPS in front, set `APP_ORIGINS` to the `https://` address and `TRUSTED_PROXIES=1`. The
proxy has to pass on WebSockets. Cookies are then limited to HTTPS.

## Development

You need Node.js 24.11 or newer and Docker, which provides a throwaway PostgreSQL on port 5544.

```bash
npm ci
docker compose -f compose.dev.yaml up --wait
npm run dev
```

Then open <http://localhost:5180>. Changes in all three parts are picked up while it runs.

Changes to the tables are migrations in `backend/src/database/migrations`, which run when the server starts. The database
for development keeps its data only in memory. `docker compose -f compose.dev.yaml down` removes it.

## Tests

Both kinds need the database from above, and create their own databases in it.

| Command            | What it covers                                                                                                                                                                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`         | 257 tests: the drawing model compared with a simple one, the simulation described above, the server with a real PostgreSQL including rights, limits and restarts, and the pages                                                                 |
| `npm run test:e2e` | 63 browser tests at desktop and phone width: two people drawing at the same time, every tool, touch gestures, lost connections, a restart of the server, rights, accounts, and accessibility. Run `npx playwright install chromium` once before |
| `npm run lint`     | ESLint, Prettier and the type checks                                                                                                                                                                                                            |

GitHub Actions runs all of them, and also starts the application with Docker as described above.

## Limits

- One server process holds the open pictures in memory, so the application cannot be spread over several servers.
- All pictures are public to look at. Only drawing can be restricted.
- There are no e-mail addresses, so a forgotten password cannot be reset. Names cannot be changed.
- Undo is personal. The owner cannot take back what somebody else has drawn, or shut out a single person, but only limit
  drawing to invited people. For a picture that matters, invite people instead of letting everybody draw.
- Resizing a picture makes everything before it permanent, so it can no longer be undone.
- Changes that were made while the connection was lost exist only in that window. The page asks before it is closed with
  the mouse or keyboard, but phones can close pages without asking.
- After a crash, not a normal stop, up to two seconds of drawing are lost if everybody who drew them closed the page at
  the same time.
- The limits for attempts are kept in memory and start again with the server. Behind Docker Desktop, all visitors appear
  to come from the same address, and share the limits per address.
- There is no moderation, and no backup of the database.
- It was tested in Chromium. Safari and Firefox should work, but are not part of the tests.

## Licence

© Luka Savic. The code is published to be read. It has no open source licence, so please ask before using it elsewhere.
