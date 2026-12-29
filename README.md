# MeetX

A group video meeting app for the browser, like Google Meet. Start a meeting, share the link, and talk.

## Features

- Group video and audio calls, screen sharing, chat, reactions, raised hands and live captions
- Camera preview, device choice and background blur before you join
- Join link that the host can copy or share at any time during the call
- Host controls: waiting room, lock, mute, remove a person, end the meeting for everybody
- Recording to your own computer, speaker highlight, pinning and three layouts
- The call reconnects by itself after a connection problem

## Built with

React, TypeScript, Tailwind CSS, Motion, Rust, Axum, SQLite, [LiveKit](https://github.com/livekit/livekit) (WebRTC video
server) and Docker.

## Run it

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) and Node.js 24 or newer.

```
npm run docker
```

Open http://localhost:3001. To try a call alone, open the meeting link in a private window too.
Stop it with `npm run docker:stop`.

To change the code on Windows, install [Rust](https://rustup.rs), run `npm install` and `npm run dev`, then open
http://localhost:5173. After a change in `server`, stop it and run `npm run dev` again.

## Tests

With Rust and `npm install`, run `npm test` for the unit tests and `npm run e2e` for real calls between Chrome windows.

## Limits

MeetX runs on one computer for now. Calls between devices need a server with HTTPS. There are no accounts or calendar yet.

## Credits

LiveKit and MediaPipe (Apache-2.0), Onest font (OFL-1.1), Phosphor icons and Motion (MIT).
