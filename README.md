# MeetX

MeetX is a group video meeting app for the browser, like Google Meet. Start a meeting, share the link, and talk.
Nobody needs an account.

It also reads sign language: MeetX recognises 262 words of Indian Sign Language from your camera and shows them as captions.

**Contents:** [Features](#features) · [Technology](#technology) · [How it works](#how-it-works) ·
[Installation](#installation) · [Using MeetX](#using-meetx) · [Commands](#commands) · [Settings](#settings) ·
[Tests](#tests) · [Problems and solutions](#problems-and-solutions) · [Limits](#limits) · [Credits](#credits)

## Features

### Before the call

- Camera preview and microphone level
- Choice of camera, microphone and speaker
- Background blur or a background picture

### In the call

- Group video and audio, and screen sharing
- Chat, reactions and raised hands
- Live captions of speech
- Speaker highlight, pinning and three layouts
- Small floating window, full screen and keyboard shortcuts
- Automatic reconnection after a connection problem

### Sign language captions

- Recognises 262 single words of Indian Sign Language
- Shows a preview, hand points, and a clear "not sure" status when it does not know a sign
- Reads signs on your own device. The picture used for this is never sent or saved
- Keeps your text private until you turn on sharing

### For hosts

- Waiting room: admit or deny each person, let everybody in, or lock the meeting
- Join link to copy or share at any time
- Mute one person or everybody, remove a person, and add more hosts
- Turn off microphones, cameras, screen sharing, chat, reactions or sign captions for guests
- Record the meeting to your own computer
- End the meeting for everybody

## Technology

| Part | Built with |
| --- | --- |
| Web app | React, TypeScript, Vite, Tailwind CSS, Motion |
| Server | Rust, Axum, Tokio, SQLite |
| Video and sound | [LiveKit](https://github.com/livekit/livekit) (WebRTC) |
| Sign language | MediaPipe, ONNX Runtime |
| Tests | Vitest, Cargo, Playwright |
| Running it | Docker Compose |

## How it works

```mermaid
flowchart LR
    B[Browser] -->|join, host actions| S[MeetX server]
    S --> D[(SQLite)]
    S -->|creates rooms, mutes, removes| L[LiveKit video server]
    B <-->|video, sound, chat| L
```

1. The browser asks the MeetX server to join. The server checks the lock and the waiting room.
2. If the person may join, the server signs a short pass for that one meeting.
3. The browser uses the pass to connect to LiveKit, which forwards video, sound and messages to the others.

| Folder | Content |
| --- | --- |
| `client/src` | Web app: `home`, `lobby`, `call`, `panels`, `sign`, `media`, `settings` and `ui` |
| `server/src` | Rust server: addresses, waiting room, database and LiveKit control |
| `shared` | Types of the server's answers |
| `scripts` | Creates the keys, and downloads LiveKit and the models |
| `e2e` | Tests with real calls |

## Installation

Choose one way. Both use the same ports, so only one can run at a time.

| | Docker | Development |
| --- | --- | --- |
| Best for | Using MeetX | Changing the code |
| You need | Git, Docker, Node.js | Git, Node.js, Rust |
| Address | http://localhost:3001 | http://localhost:5173 |

### Option 1: Docker (recommended)

1. Install [Git](https://git-scm.com/downloads), [Docker Desktop](https://www.docker.com/products/docker-desktop/) and
   [Node.js](https://nodejs.org) 24 or newer.
2. Start Docker Desktop and wait until it is running.
3. Download the project:

   ```
   git clone https://github.com/mithil98/meetx.git
   cd meetx
   ```

4. Build and start MeetX. You do not need `npm install` for this:

   ```
   npm run docker
   ```

   The first start takes several minutes, because Docker downloads and builds everything. The command also creates a
   private `.env` file with random keys.

5. Open **http://localhost:3001** in Chrome or Edge.

To stop MeetX and keep your meetings, run `npm run docker:stop`. To update it, run `git pull` and then
`npm run docker` again.

<details>
<summary>Start with Docker, but without Node.js</summary>

Copy `.env.example` to `.env`. Set `LIVEKIT_API_KEY` to any word and `LIVEKIT_API_SECRET` to at least 32 random letters
and numbers. Then run:

```
docker compose up -d --build --wait
```

</details>

### Option 2: Development

This way is tested on Windows.

1. Install [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org) 24 or newer and
   [Rust](https://rustup.rs). On Windows, also accept the Visual Studio C++ build tools that the Rust installer offers.
2. Download the project and install its packages:

   ```
   git clone https://github.com/mithil98/meetx.git
   cd meetx
   npm install
   ```

3. Start the video server, the MeetX server and the web app together:

   ```
   npm run dev
   ```

   The first start compiles the Rust server and downloads LiveKit and the MediaPipe models. It checks each download. It
   also creates `.env` if there is none.

4. Open **http://localhost:5173** in Chrome or Edge.

Changes in `client` appear at once. After a change in `server`, press Ctrl+C and run `npm run dev` again.

## Using MeetX

1. Click **New meeting**, allow the camera and microphone, enter your name, and click **Join now**.
2. Open **People** and copy the join link.
3. To try a call alone, open the link in a private window. It counts as a second person.
4. Click **Ask to join** there, then **Admit** in the first window.

**Sign language:** click the hand icon, or **⋮** and **Sign Language Translation** on small screens. Turn on
**Recognise my signs**. Keep your shoulders and hands in the picture. Turn on **Share my captions** when others should
read them. The panel lists all known words.

| Shortcut | Action |
| --- | --- |
| Ctrl + D | Microphone on or off |
| Ctrl + E | Camera on or off |
| Hold Space | Talk while muted |
| Ctrl + Alt + H | Raise or lower your hand |
| Ctrl + Alt + C | Open or close chat |
| Ctrl + Alt + P | Open or close people |
| C | Captions on or off |

## Commands

| Command | What it does |
| --- | --- |
| `npm run docker` | Builds and starts MeetX in Docker |
| `npm run docker:stop` | Stops it and keeps the meetings |
| `npm run docker:logs` | Shows the logs |
| `npm run dev` | Starts the development version |
| `npm run build`, then `npm start` | Runs the finished version without Docker on http://localhost:3001 |
| `npm run typecheck` | Checks the TypeScript types |
| `npm test` | Runs the unit tests |
| `npm run e2e` | Runs real calls in Chrome against the development version |
| `npm run e2e:docker` | Runs the same calls against Docker |

## Settings

The first start creates `.env`, so you normally change nothing. Never share or commit this file.

| Name | Meaning | Default |
| --- | --- | --- |
| `LIVEKIT_API_KEY` | Name of the key for LiveKit | Random |
| `LIVEKIT_API_SECRET` | Secret that signs the passes | Random |
| `LIVEKIT_URL` | Address of the video server for browsers | `ws://localhost:7880` |
| `PORT` | Port of the MeetX server without Docker | `3001` |

MeetX uses the ports 3001, 7880, 7881 (TCP) and 7882 (UDP), and 5173 in development.

## Tests

Tests need `npm install` and Rust. The call tests also need Chrome.

```
npm test
npm run e2e
```

To test the Docker version, start it with `npm run docker` and run `npm run e2e:docker`. This adds test meetings to it and
replaces its app container once.

The sign language tests also need [ffmpeg](https://ffmpeg.org). They download 31 MB of film with real signers once, and
are skipped when that is not possible.

## Problems and solutions

| Problem | Solution |
| --- | --- |
| `npm run docker` cannot connect to Docker | Start Docker Desktop and wait until it is running |
| A port is already in use | Stop the other version of MeetX: `npm run docker:stop`, or Ctrl+C in the development window |
| The camera or microphone is blocked | Allow it from the icon in the address bar, and close other apps that use it |
| The page does not open on another device | This is a [limit](#limits). MeetX runs on one computer for now |
| Signs are missed | Use good light, show shoulders and both hands, and close other heavy programs |

## Limits

- **One computer:** calls between devices need a server with a domain and HTTPS.
- **Meeting size:** the limit is 50 people, but the largest call tested had five.
- **Not included:** accounts, calendar, breakout rooms and polls.
- **Speech captions** need Chrome or Edge. Chrome sends the sound to Google, so MeetX asks first.
- **Sign language captions** know single words, not grammar, and only Indian Sign Language. They miss many signs and are
  sometimes wrong, so do not rely on them for anything important. See the
  [sources and measurements](client/src/sign/model/SOURCES.md).

## Credits

- [LiveKit](https://github.com/livekit) and [MediaPipe](https://github.com/google-ai-edge/mediapipe) (Apache-2.0)
- [Phosphor icons](https://phosphoricons.com), [Motion](https://motion.dev) and
  [ONNX Runtime](https://onnxruntime.ai) (MIT)
- [Onest font](https://github.com/simpals/onest) (OFL-1.1)
- Sign model by [aJoshiG](https://github.com/aJoshiG/isl-recognition) (MIT), trained on
  [INCLUDE](https://zenodo.org/records/4010759) by Sridhar, Ganesan, Kumar and Khapra, and on
  [Google Isolated Sign Language Recognition](https://www.kaggle.com/competitions/asl-signs) (both CC BY 4.0)
