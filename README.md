# CAK3D Portal

A doorway you put on your floor and walk through. Put up to six in one room, each to a different world:

- **Vault:** a folder of Markdown notes as a solar system. Folders are suns and planets, notes are moons and stars. Without notes of your own it shows a made-up sample.
- **Reef:** a sunlit kelp forest. Feed the fish, light the jellyfish, call a whale.
- **Rooftop:** a rainy city at night. Tap for fireworks or waves of light, or jump to 2126.
- **Crystal cave:** every crystal has its own note.
- **Gallery:** a living wall that changes from the spot you tap, and the CAK3D sign to walk around.
- **Winter forest:** shake snow off the trees, stir the fire, switch between northern lights and sunrise.

Small creatures from each world come out into your room. **Doors** adds, moves and removes doors. **Settings** has sound, speed of time, visitors, door frames and detail.

In the Vault, tap a body to read its note, drag to turn the system, pinch to resize it, hold **Grab** to carry it, or take it out through the door into your real room.

## Run it

- `npm install`, then `npm run dev` and open http://localhost:5210. This works on any screen.
- Walk-around AR needs Chrome on an Android phone with Google Play Services for AR, and an https address.

## Your own notes

Notes stay on your computer. Create `.private/settings.json`, which git ignores:

```json
{ "vault": "C:\\path\\to\\notes", "obsidian": "Vault name on your phone", "suns": "Work = Projects, Clients\nHome = Kitchen, Garden", "leaveOut": ["Private"] }
```

Then `npm run build` and `npm start`. The server listens on this computer only, and only reads. To reach it from a phone, put Tailscale Serve in front of it (`tailscale serve --bg --https=5210 http://127.0.0.1:5211`). It answers only the Tailscale account this computer is signed in to, and refuses public Funnel requests. **Never host `server.mjs` with real notes on a public address.**

## Checks

`npm test` runs every check, a few at a time. It needs `npm run dev` running and Microsoft Edge. Floor finding is faked in the AR check, so real tracking needs a real phone.
