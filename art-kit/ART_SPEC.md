# Art spec: body-part PNGs (D-078)

The game builds each character from separate PNG parts and animates them in code, Flash-style. You can deliver art one part at a time. Until a character's core body parts exist (head, torso, arm, leg), it keeps using the stick-figure placeholder, so nothing breaks while art is in progress.

`pipeline-test.png` shows crude test shapes rendered in a real boss fight. It proves the pipeline works; that art is not shipped.

## How to add a part

1. Start from the matching template in `templates/`. Each one is the exact canvas size, with a grey outline guide and a red crosshair on the **pivot**.
2. Draw on a transparent background at the same pixel size. 2× sizes are fine if you keep the pivot proportional; just tell me and I'll set the scale.
3. Save it as `public/art/<key with / replaced by __>.png`, for example `public/art/head__default.png`.
4. Add the entry to `content/art/manifest.v1.json` → `parts`:
   `"head/default": { "file": "art/head__default.png", "pivot": [32, 32] }`
5. Add a provenance row to `content/art/provenance.v1.json` → `assets`:
   `{ "file": "art/head__default.png", "author": "Christian", "license": "original", "date": "2026-12-12" }`

If you prefer, just send me the PNGs and I'll do steps 3–5.

## Parts, sizes and pivots

Rig coordinates are measured from the feet (y up is negative): hip at −38, shoulder at −70, head centre at −98. Characters face right; the game mirrors them for the rival side.

| Key | Size (px) | Pivot | Goes on | Notes |
|---|---|---|---|---|
| `head/default` | 64×64 | 32,32 | head centre | Skin only. The face is drawn by code for now (eyes, yell, stunned), so leave room for it. |
| `hair/<style>` | 72×72 | 36,40 | head centre | Styles used by the game: short, long, bob, bun, buzz, curly, ponytail, bald, messy, fade, spiky, comb. |
| `torso/default`, `torso/<DEPARTMENT>` | 40×48 | 20,44 | hip | Optional department shirts: SALES, SECURITY, IT, HR, ACCOUNTING, MARKETING. |
| `outfit/<OUT-ID>` | 44×52 | 22,48 | hip | Drawn over the torso; one per outfit item (OUT-001 … OUT-060). |
| `arm/default` | 16×40 | 8,4 | shoulder | One arm; the game rotates it for swings. |
| `leg/default` | 20×46 | 10,4 | hip | One leg; the game rotates it for walking. |
| `weapon/<WPN-ID>` or `weapon/<FAMILY>` | 64×64 | 16,48 | hand (grip) | A family image (for example `weapon/BLUNT`) covers every weapon of that family until a specific one exists. |
| `accessory/<ACC-ID>` | 32×32 | 16,16 | chest | One per accessory item. |
| `boss/<BOSS-ID>` | 80×80 | 40,40 | head centre | Optional distinctive boss head that replaces the default head. |

## Style reminders (ART_DIRECTION)

- **Look:** retro Flash revival, oversized heads, simplified limbs, exaggerated expressions.
- **Gear:** all gear stays visible on the character.
- **Originality:** everything must be original or licensed and listed in the provenance file. Nothing copied from Office Wars or any other game.
