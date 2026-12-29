# MeetX

A group video meeting app for the browser, like Google Meet. Start a meeting, share the link, and talk.

## Features

- Group video and audio calls, screen sharing, chat, reactions, raised hands and live captions
- Camera preview, device choice and background blur before you join
- Sign language captions: 262 words of Indian Sign Language, read from your own camera on your own device. They stay
  private until you share them, and a host can turn them off
- Join link that the host can copy or share at any time during the call
- Host controls: waiting room, lock, mute, remove a person, end the meeting for everybody
- Recording to your own computer, speaker highlight, pinning and three layouts
- The call reconnects by itself after a connection problem

## Built with

React, TypeScript, Tailwind CSS, Motion, MediaPipe, ONNX Runtime, Rust, Axum, SQLite, [LiveKit](https://github.com/livekit/livekit) (WebRTC video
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

Both ways download the hand and body model once and check it. The sign model is part of this repository. Nothing has to be
set up for them, and there are no extra environment variables.

## Tests

With Rust and `npm install`, run `npm test` for the unit tests and `npm run e2e` for real calls between Chrome windows.
The sign language tests also need [ffmpeg](https://ffmpeg.org) and download 31 MB of film with real signers.

## Limits

MeetX runs on one computer for now. Calls between devices need a server with HTTPS. There are no accounts or calendar yet.

Sign language captions know single words, not grammar, and only Indian Sign Language. They miss many signs and are
sometimes wrong, so do not rely on them for anything important. [Sources and measurements](client/src/sign/model/SOURCES.md)

## Credits

LiveKit and MediaPipe (Apache-2.0), Onest font (OFL-1.1), Phosphor icons, Motion and ONNX Runtime (MIT).
Sign model by [aJoshiG](https://github.com/aJoshiG/isl-recognition) (MIT), trained on
[INCLUDE](https://zenodo.org/records/4010759) by Sridhar, Ganesan, Kumar and Khapra, and on
[Google Isolated Sign Language Recognition](https://www.kaggle.com/competitions/asl-signs) (both CC BY 4.0).
