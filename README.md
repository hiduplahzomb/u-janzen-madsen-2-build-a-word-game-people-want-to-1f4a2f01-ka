# WORD SIEGE

[![make.fun · u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![rank](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/hiduplahzomb/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01-ka/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![reward](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/hiduplahzomb/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01-ka/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

**WORD SIEGE** — a tower-defense word game. Letter-raiders march on your castle, each one carrying a single letter tile. You can only spell with the letters they carry — so every word you fire is a raid on the raid itself. Type a real English word and the cannon destroys the raiders whose letters you used. Survive all 12 waves.

## Rules

- Raiders walk from the right to the castle on the left. A raider that reaches the gate costs the castle HP (grunt −2, brute −4, chief −6). Castle at 0 HP = defeat.
- Type a word of 3+ letters using **only letters the raiders on the field currently carry**, then press ENTER to fire. Clicking a letter tile adds that letter to the word.
- A valid word destroys the raiders whose letters it used (+5 gold per kill). An invalid word is a miss: no shot, combo lost.
- **7+ letters = BASTION BREAK**: 3× points, and the blast splashes two extra raiders.
- 12 waves, more raiders and faster every wave. Clearing a wave pays +25 × wave gold. Clear wave 12 and the castle stands — you win.

## Controls

- **Type A–Z** — build the word (only letters on the field are accepted)
- **Click a letter tile** — add that letter to the word
- **ENTER** — fire the word · **BACKSPACE** — delete a letter · **ESC** — clear the word
- **ENTER / click** — start from the title screen · **R** — play again after victory or defeat

## The wordplay at its heart

The twist is that the enemy *is* the alphabet. The letters you need are walking toward you on the backs of the raiders trying to kill you — so every word is a trade: burn the letters you want before their owners reach the gate, and decide whether to spend a good word now or save its letters for a longer, 3× BASTION BREAK later. Long words are rare because the field only ever holds the letters the current wave brought, and a mistyped word costs you the combo that multiplies everything.

Scoring: 10 × letters × combo per word (×3 for 7+ letters). Gold: +5 per kill, +25 × wave on a wave clear. The game ships with a 2,576-word English dictionary (3–9 letters).

## Run it

```sh
node serve.ts   # then open http://localhost:8080
```

Static files only — no build step, no network, no libraries. Screenshots are deterministic: `?shot=1..4&seed=7`.
