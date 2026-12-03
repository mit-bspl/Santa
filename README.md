# 🎅 Santa Celebration App

An animated Santa for the Christmas party. The admin picks a winner, and Santa announces them on the big screen, reads their personal script out loud, and tells them to pick a gift.

## Run it

You need Node.js (any version 18+). No `npm install` needed.

```
cd ~/Desktop/santa-app
node server.js
```

Or double-click **start.command** (macOS).

Then open:

- **Stage (projector):** http://localhost:3000 → click "Start the party", then press **F** for fullscreen
- **Admin (pick winner):** http://localhost:3000/admin → click "Announce winner" on a person

The admin page can be on a phone or another laptop on the same Wi-Fi. The server prints the address to use.

## Add or edit people and scripts

On the admin page:

- **➕ Add person**: enter name, team and Santa's script. You can also attach a recorded voice (mp3).
- **✏️** on any card: edit or delete that person.
- **What Santa says before and after every winner**: edit the intro and ending (`{name}` becomes the winner's first name).

Everything is saved to `data/people.json`. The previous version is kept as `data/people.backup.json`, and uploaded recordings go into `public/audio/`. You can still edit `data/people.json` by hand if you prefer.

## Party features (all controlled from the admin page)

- **🥁 Drumroll reveal**: each person's main button. Santa says "And the winner is…", names spin like a slot machine with a drumroll, land on the winner, then fireworks, applause and the script. **⚡ Quick** skips the drumroll.
- **📱 Phone reactions**: a QR code on the Santa screen opens `/react` on guests' phones. Their 🎉 ❤️ 👏 😂 float across the projector, and Santa reacts when the room goes wild. Phones must be on the same wifi as the computer running `node server.js`. Show the QR big, small or hide it from the admin page.
- **🎁 Gift reveal**: type the prize, optionally pick who it is for. A giant box shakes, bursts open and Santa announces the prize.
- **🎡 Spin the wheel**: a wheel of everyone's names (or only people not announced yet, or your own list). The admin page shows who it landed on, with a button to announce them.
- **⏱️ Game timer**: a big countdown with a game name. Santa shouts reminders at 1 minute, 30 and 10 seconds, counts down the last 5 and blows a horn.
- **🎵 Music, 👏 Applause**: Jingle Bells (a public-domain tune, played live by the browser) gets quieter whenever Santa talks. Applause plays on every winner.
- **💃 Dance mode**: Santa dances with reindeer and a snowman under disco lights.
- **😂 Jokes**: Santa tells a random Christmas joke with a rimshot.
- **📜 Nice List**: every winner collects on a scroll at the side of the Santa screen. "Clear Announced marks and the Nice List" under More resets it.
- **🗣️ Everything Santa says**: on the admin page, open "Everything Santa says" to change the words for every button (greeting, drumroll, gift, wheel, timer reminders, dance, jokes, crowd reactions). Several lines in one box means Santa picks one at random. Saved with the people list; defaults live in `public/lines.js`.

## Stage keyboard shortcuts

| Key | What it does |
| --- | --- |
| F | Fullscreen |
| T | Test with a random winner and drumroll (without the admin page) |
| H | Santa says "Ho ho ho" to everyone |
| J | Santa tells a joke |
| D | Dance mode on or off |
| G | Jingle Bells music on or off |
| C | Applause and cheering |
| M | Mute or unmute all sounds |
| Space / click | Launch a firework |

## Voice

Santa uses the browser's built-in speech voice on the Santa screen. Change it from the admin page in the **Santa's voice** panel: pick a voice, adjust pitch and speed, or use the Deep Santa / Jolly / Normal presets. **Apply & test** makes Santa say a test line on the big screen. On a Mac, "Daniel" or "Fred" sound good, and in Chrome "Google UK English Male" is also nice. The choice is remembered.

Note: the voice list only appears once the Santa screen is open, because the voices come from that browser.

## Better, more expressive voice (recommended)

Browser voices are robotic. For a voice that really sounds excited, record or generate one audio file per person and drop it in `public/audio/`:

1. Make the audio. Easiest: [ElevenLabs](https://elevenlabs.io) (pick an old jolly male voice, paste each person's full announcement, download the mp3). You can also have a colleague record it on a phone.
2. Save it as `public/audio/p01.mp3` (any name works).
3. Add `"audio": "/audio/p01.mp3"` to that person in `data/people.json`, or simply upload the file in the person's ✏️ edit form on the admin page.

Santa's mouth moves with the loudness of the recording, and the bubble text follows along. People without a file use the browser voice.
