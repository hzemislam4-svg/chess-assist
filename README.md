# ChessAssist — official site

Static site for **ChessAssist**, a Stockfish 18 assistant injected into the real Chess.com app on iOS and Android. Both builds require a device-bound activation key (`CA1-…`), requested on Telegram.

- Live site (GitHub Pages): https://hzemislam4-svg.github.io/chess-assist/
- Downloads (GitHub Releases): https://github.com/hzemislam4-svg/chess-assist/releases/tag/v1.1
- Telegram: https://t.me/islem414 — **hezam MED islem**

## Files

| File | Purpose |
|---|---|
| `index.html` | Single-page site (Arabic RTL default, English toggle) |
| `styles.css` | Dark emerald/gold theme |
| `i18n.js` | AR + EN dictionary and runtime |
| `app.js`, `chess.js` | Browser board simulator, live story game, UI logic |
| `downloads/SHA256SUMS.txt` | SHA-256 of every release file |
| `mirror/index.html` | Single-file build with CSS/JS inlined |
| `keygen/index.html` | Operator-only activation key generator (secret kept in browser localStorage, never in the page) |
| `assets/telegram-qr.png` | Telegram contact QR (`@ISLEM414`) |

Large binaries (IPA / APK / ZIP) are attached to GitHub Releases — see `v1.1`.

## Contact

**hezam MED islem** — [@islem414](https://t.me/islem414)
