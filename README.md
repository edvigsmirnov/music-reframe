# Music ReFrame

A Chrome extension that shows a compact interface over [YouTube Music](https://music.youtube.com). The songs, the
account and the player stay YouTube's own: the extension draws the lists and the controls, and YouTube's player plays
the music, with its video and its ads.

It is not made by YouTube or Google.

## What it does

- Playlists, the open list, the queue and the player controls are on screen together.
- A playlist opens from a copy stored in the browser, and the extension then checks YouTube Music for changes.
- Search, artists, albums and a second playlist open in a column beside the open list, which stays where it was. Songs
  the open playlist has are marked there.
- An artist shows the top songs, the releases by kind and year, the videos and similar artists. A release unfolds to its
  songs in place.
- An album, or all songs of an artist, can also open as the list.
- A list can be sorted and filtered, and it plays in the order on screen. Sorting changes only the view, not the playlist.
- Playlists can be filtered, ordered and pinned to the top.
- The borders between the columns can be dragged, and the text size can be changed.
- The library lists its songs, albums and artists, the artists you follow and the history.
- Songs can be dragged into the queue and within it, and "Play next" puts one after the playing song. Shuffle keeps songs
  of the same artist apart and plays recently heard songs later; plain random order is a setting.
- A radio starts from a song, an album, an artist or a playlist, and brings more songs as it plays.
- Songs can be liked and disliked, and artists followed.
- A song shows its lyrics, credits and related music, and a video its captions.
- "New releases" lists what the artists you follow released in the last twelve months, by date. It is read once a day.
- "Recommended" shows the rows of YouTube Music's home page, the charts, and moods and genres. You choose which of them
  show, and in which order.
- "Normal page" shows YouTube Music's own page at the same place while the music keeps playing. Changes to playlists are
  made there.

## Install

The extension is not in the Chrome Web Store. It needs Chrome 120 or later, and Node.js 26 to build it.

1. In this folder, run `npm install` and then `npm run build`. The extension is then in the folder `dist`.
2. Open `chrome://extensions` in Chrome and turn on "Developer mode".
3. Choose "Load unpacked" and select the folder `dist`.
4. Open <https://music.youtube.com>. Sign in there to see your playlists, your library, "New releases" and "Recommended",
   and to like songs and follow artists. Search, artists and albums work without a sign-in.

After a later build, press the reload button of Music ReFrame on `chrome://extensions` and reload YouTube Music.

## Use

Double-click a song to play the list from there. Press `?` for the keyboard shortcuts.

When the interface cannot start, YouTube Music's own page shows with a message. To open that page every time, choose
"Show the normal page" in the settings.

## Data

The extension keeps its settings in this browser, and for each account a copy of the lists it has read and the songs
played lately. It loads lists from YouTube Music and cover pictures from Google's servers, as the page itself does, and
sends nothing anywhere else. Removing the extension deletes what it stored.

## Development

- `npm run watch` builds again after each change.
- `npm run check` runs the type check, the linter and the tests.

## License

[MIT](LICENSE)
