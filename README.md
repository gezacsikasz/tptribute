# tptribute

A slightly modernized take on **Taipan!**, the 1982 trading game by Art Canfil, made as a party game for friends and family. This is a fan tribute with no affiliation to the original.

It's the South China Sea in 1760. Two to six merchant houses trade tea, spices, silk and opium between thirteen ports, drink for gossip in the taverns, fight pirates and Li Yuen's war junks, and race to be the first to fill the vault in Canton with gold.

**Play:** https://gezacsikasz.github.io/tptribute/

## How a game works

- **One shared screen** (a TV or a computer) shows the sea chart, the voyages and the battles. Open the link there and choose *Start a new game*. That screen becomes the host.
- **Each player uses a phone.** Open the link, enter the game code shown on the TV, pick a name and an emblem.
- The host can open the *Host link* on their own phone, so the game can also go on without the TV.
- There's a *How to play* tour in the lobby.

No accounts are needed: players are signed in anonymously.

## Files

| File | What it is |
|---|---|
| `index.html` | The page and all styles |
| `engine.js` | The game rules: prices, voyages, battles, jobs, qualification rounds (no UI, runs in Node too) |
| `app.js` | Phone and TV screens, the host loop, animations, the tour |
| `net.js` | Connects the game to Firebase (anonymous sign-in, Firestore, Realtime Database presence) |
| `firebase-config.js` | The Firebase web config (not secret) |
| `firestore.rules`, `database.rules.json` | Who may write what: players only their own orders, hosts the game |
| `karta.jpg` | The sea chart |

Pushes to `main` are published by GitHub Actions to GitHub Pages.

## Running your own copy

1. Create a Firebase project and add a web app. Turn on Authentication with the Anonymous provider, Firestore and Realtime Database.
2. Put the web config in `firebase-config.js`, including `databaseURL`.
3. Publish the rules, either by pasting `firestore.rules` and `database.rules.json` into the Firebase console, or with `firebase deploy --only firestore:rules,database`.
4. Turn on GitHub Pages for the repository with *Source: GitHub Actions*.

Without a config, the page opens as an offline preview.

## Credits

Fonts: Pirata One, IM Fell English and Ma Shan Zheng (SIL Open Font License, via Google Fonts). The map was drawn from Natural Earth data (public domain).
