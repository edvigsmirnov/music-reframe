// Paste into the console of a signed-in music.youtube.com tab. It only reads. It saves the shape of the answers for the
// library (playlists, songs, albums, artists, history), one own playlist, Liked Music, one artist, the home page, a liked
// song's lyrics, credits and related songs, and the account menu to music-reframe-answers.json. Every name, title, address and id is replaced before the file is written.
(async () => {
  const app = document.querySelector("ytmusic-app");
  const read = async (path, body) => app.networkManager.fetch(path, body);
  // Words of YouTube's own vocabulary; every other text is replaced.
  const KEPT_KEYS = new Set([
    "iconType",
    "style",
    "size",
    "pageType",
    "musicVideoType",
    "likeStatus",
    "displayPriority",
    "playlistId_type",
    "musicItemRendererDisplayPolicy",
    "privacy",
    "target",
    "accessibilityRole",
    "contentMode",
    "buttonSize",
    "crop",
    "thumbnailCrop",
    "thumbnailScale",
  ]);
  const DROPPED_KEYS = new Set([
    "responseContext",
    "trackingParams",
    "clickTrackingParams",
    "loggingContext",
    "frameworkUpdates",
    "accessibility",
    "accessibilityData",
    "serializedShareEntity",
    "commandMetadata",
    "feedbackToken",
    "playerParams",
    "loggingDirectives",
    "topbar",
    "microformat",
  ]);
  // YouTube's words for kinds of music, in English; they stand beside names in the same line.
  const KEPT_TEXTS = new Set(["Song", "Video", "Artist", "Album", "Single", "EP", "Playlist", "Episode", "Podcast"]);
  const KEPT_ITEMS = 6;
  const known = new Map();
  const stand = (kind, value) => {
    const key = `${kind} ${value}`;
    if (!known.has(key)) known.set(key, `${kind}${known.size + 1}`);
    return known.get(key);
  };
  const id = (value) => {
    if (/^FEmusic_[a-z_]+$/.test(value) || ["VLLM", "LM", "VLSE", "SE"].includes(value)) return value;
    const prefix = value.match(/^(VLPL|VLRD|PL|UC|MPREb_|MPLA|MPED|OLAK5uy_|RDAMVM|RDAMPL|RDCLAK|RDEM)/)?.[0] ?? "";
    // The same playlist is written with and without VL; both keep one stand-in.
    return prefix.startsWith("VL") ? `VL${id(value.slice(2))}` : prefix + stand("id", value);
  };
  const text = (value) => {
    if (KEPT_TEXTS.has(value.trim())) return value;
    if (/^\d{1,2}(:\d\d){1,2}$/.test(value) || !/[\p{L}\p{N}]/u.test(value)) return value;
    if (/^\p{N}[\p{N}.,\s]*$/u.test(value)) return value.replace(/\p{N}/gu, "1");
    if (/^\p{N}/u.test(value)) return value.replace(/\p{N}/gu, "1").replace(/\p{L}+/gu, "word");
    return stand("text", value);
  };
  const clean = (value, key) => {
    if (Array.isArray(value))
      return (value.length > KEPT_ITEMS ? [...value.slice(0, KEPT_ITEMS), value.at(-1)] : value).map((item) =>
        clean(item, key),
      );
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value)
          .filter(([name]) => !DROPPED_KEYS.has(name))
          .map(([name, inner]) => [name, clean(inner, name)]),
      );
    }
    if (typeof value === "number") return ["width", "height"].includes(key) || value < 10 ? value : 10;
    if (typeof value !== "string") return value;
    if (KEPT_KEYS.has(key)) return value;
    if (/^https?:|^\/\//.test(value))
      return `https://example.invalid/picture${value.match(/=[wsh]\d[\w-]*$/)?.[0] ?? ""}`;
    if (key === "params") return stand("params", value);
    if (/(Id|Ids)$/.test(key) || key === "token" || key === "continuation") return id(value);
    if (/^(MUSIC|PRIVATE|PUBLIC|UNLISTED|ACTION|DEDUPE|LIKE|INDIFFERENT|DISLIKE|PLAYLIST)[A-Z_]*$/.test(value))
      return value;
    return text(value);
  };
  const has = (value, key) => JSON.stringify(value).includes(`"${key}":`);

  const answers = { playlists: await read("/browse", { browseId: "FEmusic_liked_playlists" }) };
  const ids = [
    ...new Set([...JSON.stringify(answers.playlists).matchAll(/"browseId":"(VLPL[\w-]+)"/g)].map((match) => match[1])),
  ];
  for (const browseId of ids) {
    const answer = await read("/browse", { browseId });
    if (!answers.readOnlyPlaylist && !has(answer, "musicEditablePlaylistDetailHeaderRenderer"))
      answers.readOnlyPlaylist = answer;
    if (has(answer, "musicEditablePlaylistDetailHeaderRenderer") && has(answer, "musicResponsiveListItemRenderer")) {
      answers.ownPlaylist = answer;
      break;
    }
  }
  // The token of the next page has two forms: one for lists of songs, one for grids.
  const nextToken = (answer) =>
    JSON.stringify(answer).match(
      /"(?:nextContinuationData":\{"continuation|continuationCommand":\{"token)":"([^"]+)"/,
    )?.[1];
  for (const name of ["playlists", "ownPlaylist"]) {
    const continuation = answers[name] && nextToken(answers[name]);
    if (continuation) answers[`${name}Next`] = await read("/browse", { continuation });
  }
  answers.likedMusic = await read("/browse", { browseId: "VLLM" });
  const sections = {
    librarySongs: "FEmusic_liked_videos",
    libraryAlbums: "FEmusic_liked_albums",
    libraryArtists: "FEmusic_library_corpus_track_artists",
    followedArtists: "FEmusic_library_corpus_artists",
    history: "FEmusic_history",
  };
  for (const [name, browseId] of Object.entries(sections)) {
    answers[name] = await read("/browse", { browseId });
    const continuation = nextToken(answers[name]);
    if (continuation) answers[`${name}Next`] = await read("/browse", { continuation });
  }
  const artistId = JSON.stringify(answers.followedArtists).match(/"browseId":"((?:MPLA)?UC[\w-]+)"/)?.[1];
  if (artistId) answers.followedArtist = await read("/browse", { browseId: artistId.replace("MPLA", "") });
  answers.home = await read("/browse", { browseId: "FEmusic_home" });
  const homeNext = nextToken(answers.home);
  if (homeNext) answers.homeNext = await read("/browse", { continuation: homeNext });
  const videoId = JSON.stringify(answers.likedMusic).match(/"videoId":"([\w-]{11})"/)?.[1];
  if (videoId) {
    answers.songNext = await read("/next", { videoId, isAudioOnly: true });
    const tabs = JSON.stringify(answers.songNext);
    for (const [name, prefix] of Object.entries({ lyrics: "MPLY", related: "MPTR" })) {
      const browseId = tabs.match(new RegExp(`"browseId":"(${prefix}[^"]+)"`))?.[1];
      if (browseId) answers[name] = await read("/browse", { browseId });
    }
    answers.credits = await read("/browse", { browseId: `MPTC${videoId}` });
  }
  answers.accountMenu = await read("/account/account_menu", {});

  const describe = (name) => {
    const value = window.ytcfg.get(name);
    return typeof value === "string"
      ? { type: "string", length: value.length, parts: value.split("||").map((part) => part.length) }
      : { type: typeof value, value };
  };
  const result = {
    accountIds: Object.fromEntries(
      ["LOGGED_IN", "DATASYNC_ID", "DELEGATED_SESSION_ID", "USER_SESSION_ID", "SESSION_INDEX", "HL", "GL"].map(
        (name) => [name, describe(name)],
      ),
    ),
    answers: Object.fromEntries(Object.entries(answers).map(([name, answer]) => [name, clean(answer, name)])),
  };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(result, null, 1)], { type: "application/json" }));
  link.download = "music-reframe-answers.json";
  link.click();
  return `Saved music-reframe-answers.json: ${Object.keys(answers).join(", ")}`;
})();
