# Music ReFrame

A browser extension for Chrome, Edge, Opera and Firefox that shows a compact interface over
[YouTube Music](https://music.youtube.com). The songs, the account and the player stay YouTube's own: the extension draws
the lists and the controls, and YouTube's player plays the music, with its video and its ads.

It is not made by YouTube or Google.

![The playlists on the left, an open playlist in the middle, the queue on the right and the player controls below](screenshots/playlist.png)

An artist beside the open playlist, with the songs the playlist has and misses:

![An artist's top songs and releases in the column beside the open playlist](screenshots/artist.png)

The songs a playlist has more than once:

![Groups of copies of the same song, with the copies to remove ticked](screenshots/duplicates.png)

The music in the pictures is made up.

## What it does

- Playlists, the open list, the queue and the player controls are on screen together.
- A playlist opens from a copy stored in the browser, and the extension then checks YouTube Music for changes.
- Search, artists, albums and a second playlist open in a column beside the open list, which stays where it was. Songs
  the open playlist has are marked there.
- An artist shows the top songs, the releases by kind and year, the videos and similar artists. A release unfolds to its
  songs in place.
- An album, or all songs of an artist, can also open as the list.
- A list can be sorted and filtered, and it plays in the order on screen. Sorting changes only the view until you press
  "Save this order".
- Songs, albums and artists can be dragged into a playlist, within it and from one to another. A song that is there
  already is not added twice. An artist or an album shows how many of its songs the open playlist misses, and one button
  adds them.
- Several songs can be selected, and then moved, removed or liked together.
- "Duplicates" finds songs a playlist has more than once, also as another version, and songs that are in several
  playlists. You choose which copies to remove.
- Playlists can be created, renamed and deleted, their order reversed or shuffled, and their privacy changed.
- Each change shows at once and can be undone, also later from "History". A change that was interrupted, for example by a
  closed tab, waits there to be finished or undone. One that YouTube Music refuses can be dismissed.
- One playlist or all of them can be saved to a file for spreadsheets (CSV).
- Playlists can be filtered, ordered and pinned to the top.
- A playlist shared with other people shows who shares it.
- The borders between the columns can be dragged, and the text size can be changed.
- The library lists its songs, albums and artists, the artists you follow and the history.
- Songs can be dragged into the queue and within it, and "Play next" puts one after the playing song. Shuffle keeps songs
  of the same artist apart and plays recently heard songs later; plain random order is a setting.
- A mix starts from a song, an album, an artist or a playlist, and brings more songs as it plays.
- Songs can be liked and disliked, and artists followed.
- A song shows its lyrics, credits and related music, and a video its captions.
- "New releases" lists what the artists you follow released in the last twelve months, by date. It is read once a day.
- "Recommended" shows the rows of YouTube Music's home page, the charts, and moods and genres. You choose which of them
  show, and in which order.
- "Normal page" shows YouTube Music's own page at the same place while the music keeps playing.

## Install

The extension is in no extension store. It needs Chrome 120, Edge 120, Opera 106 or Firefox 153, or a later version, and
Node.js 26 to build it.

In this folder, run `npm install` and then `npm run build`. The extension is then in the folder `dist` for Chrome, Edge and
Opera, and in `dist-firefox` for Firefox.

### Chrome, Edge and Opera

1. Open `chrome://extensions`, `edge://extensions` or `opera://extensions` and turn on "Developer mode".
2. Choose "Load unpacked" and select the folder `dist`.

After a later build, press the reload button of Music ReFrame on that page and reload YouTube Music.

### Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose "Load Temporary Add-on" and select the file `manifest.json` in the folder `dist-firefox`.

After a later build, press "Reload" beside Music ReFrame on that page and reload YouTube Music. For a signed copy, raise
`version` in `src/manifest.json` before you build, since Mozilla signs each version only once.

Firefox removes the extension when it closes, because it keeps only extensions that Mozilla has signed. To keep it,
[have your build signed](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/) for your
own use, with an `id` of your own in `tools/firefox-manifest.ts`.

### Sign in

Open <https://music.youtube.com>. Sign in there to see your playlists, your library, "New releases" and "Recommended", and
to edit playlists, like songs and follow artists. Search, artists and albums work without a sign-in.

## Use

Double-click a song to play the list from there. Press `?` for the keyboard shortcuts.

The interface is in the language that YouTube Music shows; you change it in YouTube Music's own settings. Every language that
YouTube Music offers has a translation, except Arabic, Hebrew, Persian and Urdu, where the interface is in English.

When the interface cannot start, YouTube Music's own page shows with a message. To open that page every time, choose
"Show the normal page" in the settings.

## Data

The extension keeps its settings in this browser, and for each account a copy of the lists it has read, the songs
played lately and the last 200 changes to playlists, so that they can be undone. It loads lists from YouTube Music and
cover pictures from Google's servers, as the page itself does, and sends nothing anywhere else. Removing the extension
deletes what it stored.

## Development

- `npm ci` and `npm run build`, with Node.js 26 and npm 12 on Linux, give the files that the author sends to Mozilla for
  signing, so a reviewer there can compare them.
- `npm run watch` builds again after each change.
- `npm run check` runs the type check, the linter and the tests.

## License

[MIT](LICENSE)
