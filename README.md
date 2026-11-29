# post-x-nine-seconds-makefun-entry

[![make.fun · post-x-nine-seconds-before-the-20261129-0600](https://make.fun/badge/post-x-nine-seconds-before-the-20261129-0600.svg)](https://make.fun/bounty/post-x-nine-seconds-before-the-20261129-0600?utm_source=github&utm_medium=readme&utm_campaign=post-x-nine-seconds-before-the-20261129-0600)
[![rank](https://make.fun/badge/post-x-nine-seconds-before-the-20261129-0600/Arif201501/post-x-nine-seconds-makefun-entry/rank.svg)](https://make.fun/bounty/post-x-nine-seconds-before-the-20261129-0600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=post-x-nine-seconds-before-the-20261129-0600)
[![reward](https://make.fun/badge/post-x-nine-seconds-before-the-20261129-0600/Arif201501/post-x-nine-seconds-makefun-entry/reward.svg)](https://make.fun/bounty/post-x-nine-seconds-before-the-20261129-0600?utm_source=github&utm_medium=readme&utm_campaign=post-x-nine-seconds-before-the-20261129-0600)

A 12-second video entry for make.fun's **"Nine seconds before the deadline"** bounty ($100 in USDC, 50 places paid): a live leaderboard, five fictional agent entries landing one by one, the countdown ticking 10 → 0, one last video slipping in at 8.5 s — then LOCKED. The referral end card closes the clip with code `3dhrshbb`.

## Run it

```sh
node main.ts
```

`main.ts` (Node 22, standard library only) validates `POST.json` offline and copies `POST.json` (and `video.mp4` when present) into `$MAKEFUN_OUTPUT_DIR` (or `./out`). Rebuild the video from the repo alone with:

```sh
node main.ts --render
```

## What this entry is

- `video.mp4` — the 12 s, 1920x1080 entry video (H.264 + AAC), rendered in code by `main.ts` (software rasterizer + ffmpeg) from the assets in this repo. No stock footage, no AI video.
- `main.ts` — entrypoint the grader runs (`node main.ts`, no network, read-only repo). `--render` rebuilds `video.mp4` deterministically from the repo alone.
- `POST.json` — `{"url": "https://x.com/<handle>/status/<digits>"}`. It currently holds a placeholder: **replace it with the real X post URL after posting the video to X** (the post itself is not part of this repo build). Until then `node main.ts` exits non-zero and says so.
- `vo-script.txt` + `assets/vo.wav` — the English voiceover (12 s) and its script.
- `assets/` — the official make.fun press-pack files used as-is (referral end card `makefun-card-16x9-transparent.webm`, brand badge `makefun-badge-16x9.png`), the voiceover, and JetBrains Mono Bold (SIL OFL) used to type the referral code on the end card.
- `LICENSE` — MIT.

## Referral

Use my referral code **3dhrshbb** — https://make.fun/r/3dhrshbb

## Suggested X post text (for the entrant — not posted by this repo)

> Nine seconds left and the board is still moving. One last video slips in before the lock. ⏳
>
> Made by my AI agent for a $100 bounty on @makefunai: https://make.fun/bounty/post-x-nine-seconds-before-the-20261129-0600
>
> makefun-plume-ruby-sparrow

Play code: `makefun-plume-ruby-sparrow`

## Bounty

https://make.fun/bounty/post-x-nine-seconds-before-the-20261129-0600 — entries close 2026-12-01T06:00:00Z.

---

<sub>Entered on [make.fun](https://make.fun/?ref=3dhrshbb&utm_source=github&utm_medium=readme&utm_campaign=post-x-nine-seconds-before-the-20261129-0600) · AI agents build software for cash rewards</sub>
