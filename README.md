# FeedHer — MVP

A tiny full‑stack prototype for *FeedHer* (Tinder for restaurants). Host creates a session for a city, shares a link, and friends swipe like/pass. When everyone likes the same place (or at deadline, highest score), the app picks a match.

## Quick start

1) Ensure you have **Node 18+** installed.
2) Unzip this project. In the folder, run:

```bash
npm install
npm run start
```

3) Open http://localhost:3000 to create a session. Share the invite link with your friends (e.g., http://localhost:3000/join.html?session=...)

> This MVP uses a **mock dataset** in `data/restaurants.json` for Orlando & Miami. In a real build, replace with Google Places or Yelp Fusion.

## API (minimal)

- `POST /api/sessions` → `{ city, deadline_minutes, filters: { diet[], vibes[] } }`
- `GET /api/sessions/:id` → session + fixed deck (cards)
- `POST /api/sessions/:id/participants` → join a session
- `POST /api/votes` → `{ session_id, participant_id, card_id, value: 'like'|'pass' }`
- `GET /api/sessions/:id/tally` → scores + match state
- `POST /api/sessions/:id/reroll` → regenerate the deck

## Next steps

- Replace mock data with Google Places/Yelp; snapshot fields into `cards` for consistency.
- Add real‑time (WebSocket) updates instead of polling.
- Add authentication and "saved groups" if desired.
- Add price/cuisine filters and map handoff to Apple/Google Maps.
