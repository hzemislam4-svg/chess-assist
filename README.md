# ChessAssist — official site

Static site for **ChessAssist**, a Stockfish 18 assistant injected into the real Chess.com app on iOS and Android. Both builds require a device-bound activation key (`CA1-…`), requested on Telegram.

- Live site (GitHub Pages): https://hzemislam4-svg.github.io/chess-assist/
- Downloads (GitHub Releases): https://github.com/hzemislam4-svg/chess-assist/releases/tag/v1.2
- Telegram: https://t.me/islem414 - **hezam MED islem**
- Remote control state (signed JSON, branch `control`): https://github.com/hzemislam4-svg/chess-assist/blob/control/state.json

## Files

| File | Purpose |
|---|---|
| `index.html` | Single-page site (Arabic RTL default, English toggle) |
| `styles.css` | Dark emerald/gold theme |
| `i18n.js` | AR + EN dictionary and runtime |
| `app.js`, `chess.js` | Browser board simulator, live story game, UI logic |
| `remote.js` | Operator-only remote-control panel at the bottom of the activation section: device heartbeats (ntfy topic derived from the operator secret), block / unblock, set or clear the effective expiry, writes the signed `state.json` to the `control` branch with the operator's GitHub token (kept in localStorage `ca_gh_token`) |
| `downloads/SHA256SUMS.txt` | SHA-256 of every release file |
| `mirror/index.html` | Single-file build with CSS/JS inlined |
| `keygen/index.html`, `keygen/keygen.js` | Operator-only activation key generator (secret kept in browser localStorage, never in the page); every generated key is also logged to localStorage `ca_issued` so the remote panel lists the device |
| `assets/telegram-qr.png` | Telegram contact QR (`@ISLEM414`) |

Large binaries (IPA / APK / ZIP) are attached to GitHub Releases - see `v1.2`.

## Remote control protocol (v1.2)

- App -> operator (heartbeat, ntfy.sh): topic `ca-hb-` + first 8 bytes hex of `HMAC-SHA256(SECRET, "NTFY|hb")`; body `H1|<rawdev>|<state>|<expISO>|<appver>|<platform>|<epochMs>`. Sent on start, on state change, then every ~15 min while running; max poll of the control file every 180 s.
- Operator -> app (signed control file): `state.json` on branch `control`, `{"v":1,"ts":ms,"blockAll":bool,"blocked":["RAWDEV12"],"exp":{"RAWDEV12":"EXP4"},"sig":"<b32 16>"}`, signature over `STATE|1|<ts>|<0|1>|<blocked sorted,>|<k:v sorted,>`. Newest `ts` wins; unsigned / edited / older files are ignored.

## Contact

**hezam MED islem** — [@islem414](https://t.me/islem414)
