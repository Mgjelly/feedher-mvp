
import express from 'express';
import cors from 'cors';
import dayjs from 'dayjs';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// In-memory stores (MVP)
const sessions = new Map();     // sessionId -> session object
const participants = new Map(); // participantId -> participant
const votes = new Map();        // voteId -> vote
const cards = new Map();        // cardId -> card snapshot

// Load mock restaurants
const restaurants = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'restaurants.json'), 'utf8'));

// Helpers
const makeDeck = ({ city, limit=20, filters={} }) => {
  let candidates = restaurants.filter(r => r.city.toLowerCase().includes(city.toLowerCase()));
  // Simple filter examples
  if (filters?.diet?.length) {
    candidates = candidates.filter(r => (r.diet || []).some(d => filters.diet.includes(d)));
  }
  if (filters?.vibes?.length) {
    candidates = candidates.filter(r => (r.vibes || []).some(v => filters.vibes.includes(v)));
  }
  // Score: rating first, then review_count
  candidates.sort((a,b) => (b.rating - a.rating) || (b.review_count - a.review_count));
  candidates = candidates.slice(0, limit);
  // Snapshot to card objects
  return candidates.map(r => ({
    id: uuidv4(),
    place_id: r.place_id,
    session_id: null, // fill at creation
    restaurant: {
      place_id: r.place_id,
      name: r.name,
      city: r.city,
      photo: r.photo,
      rating: r.rating,
      price_level: r.price_level,
      review_count: r.review_count,
      tags: r.tags,
      hours: r.hours,
      vibes: r.vibes,
      diet: r.diet
    }
  }));
};

const unanimousMatch = (session) => {
  const pids = new Set(session.participants.map(p => p.id));
  for (const cardId of session.cardIds) {
    let likedBy = new Set();
    for (const vId of session.voteIds) {
      const v = votes.get(vId);
      if (v.card_id === cardId && v.value === 'like') {
        likedBy.add(v.participant_id);
      }
    }
    if (pids.size > 0 && likedBy.size === pids.size) {
      return cardId;
    }
  }
  return null;
};

const scoreCard = (session, cardId) => {
  let score = 0;
  let firstLikeTime = null;
  for (const vId of session.voteIds) {
    const v = votes.get(vId);
    if (v.card_id === cardId && v.value === 'like') {
      score += 1;
      if (!firstLikeTime || v.created_at < firstLikeTime) firstLikeTime = v.created_at;
    }
  }
  return { score, firstLikeTime };
};

const pickByScore = (session) => {
  let best = null;
  for (const cardId of session.cardIds) {
    const { score, firstLikeTime } = scoreCard(session, cardId);
    if (!best || score > best.score || (score === best.score && firstLikeTime && firstLikeTime < best.firstLikeTime)) {
      best = { cardId, score, firstLikeTime };
    }
  }
  return best?.cardId || null;
};

// Routes
app.post('/api/sessions', (req, res) => {
  const { city, filters = {}, limit = 12, deadline_minutes = 60, host_name = 'Host' } = req.body || {};
  if (!city) return res.status(400).json({ error: 'city is required' });

  const deck = makeDeck({ city, limit, filters });
  const sessionId = uuidv4();
  for (const c of deck) {
    c.session_id = sessionId;
    cards.set(c.id, c);
  }

  const session = {
    id: sessionId,
    city,
    filters,
    created_at: new Date().toISOString(),
    deadline_at: dayjs().add(deadline_minutes, 'minute').toISOString(),
    host_name,
    cardIds: deck.map(c => c.id),
    participantIds: [],
    voteIds: [],
    match_card_id: null,
    status: 'open'
  };
  sessions.set(sessionId, session);

  res.json({
    session: {
      id: sessionId,
      city,
      deadline_at: session.deadline_at,
      invite_url: `/join.html?session=${sessionId}`,
      card_count: session.cardIds.length
    }
  });
});

app.get('/api/sessions/:id', (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) return res.status(404).json({ error: 'not found' });
  res.json({
    session: {
      id: session.id,
      city: session.city,
      deadline_at: session.deadline_at,
      status: session.status,
      match_card_id: session.match_card_id
    },
    cards: session.cardIds.map(id => cards.get(id))
  });
});

app.post('/api/sessions/:id/participants', (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) return res.status(404).json({ error: 'not found' });
  const display_name = req.body?.display_name || 'Guest';
  const pid = uuidv4();
  const participant = { id: pid, session_id: session.id, display_name, created_at: new Date().toISOString() };
  participants.set(pid, participant);
  session.participantIds.push(pid);
  res.json({ participant });
});

app.post('/api/votes', (req, res) => {
  const { session_id, participant_id, card_id, value } = req.body || {};
  if (!sessions.has(session_id)) return res.status(400).json({ error: 'invalid session' });
  if (!participants.has(participant_id)) return res.status(400).json({ error: 'invalid participant' });
  if (!cards.has(card_id)) return res.status(400).json({ error: 'invalid card' });
  if (!['like','pass'].includes(value)) return res.status(400).json({ error: 'invalid value' });

  const id = uuidv4();
  const vote = { id, session_id, participant_id, card_id, value, created_at: new Date().toISOString() };
  votes.set(id, vote);
  const session = sessions.get(session_id);
  session.voteIds.push(id);

  // Check for match
  const matchCardId = unanimousMatch(session);
  if (matchCardId) {
    session.match_card_id = matchCardId;
    session.status = 'matched';
  } else if (dayjs().isAfter(dayjs(session.deadline_at))) {
    const best = pickByScore(session);
    if (best) {
      session.match_card_id = best;
      session.status = 'matched';
    } else {
      session.status = 'closed';
    }
  }

  res.json({ vote, session: { id: session.id, status: session.status, match_card_id: session.match_card_id } });
});

app.get('/api/sessions/:id/tally', (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) return res.status(404).json({ error: 'not found' });
  const tally = {};
  for (const cardId of session.cardIds) {
    tally[cardId] = { likes: 0, passes: 0 };
  }
  for (const vId of session.voteIds) {
    const v = votes.get(vId);
    if (v.value === 'like') tally[v.card_id].likes += 1;
    if (v.value === 'pass') tally[v.card_id].passes += 1;
  }
  res.json({
    session: { id: session.id, status: session.status, match_card_id: session.match_card_id, deadline_at: session.deadline_at },
    tally
  });
});

app.post('/api/sessions/:id/reroll', (req, res) => {
  const session = sessions.get(req.params.id);
  if (!session) return res.status(404).json({ error: 'not found' });
  // New deck same city/filters
  const deck = makeDeck({ city: session.city, limit: 12, filters: session.filters });
  session.cardIds = deck.map(c => {
    c.session_id = session.id;
    cards.set(c.id, c);
    return c.id;
  });
  session.voteIds = [];
  session.match_card_id = null;
  session.status = 'open';
  res.json({ ok: true, card_count: session.cardIds.length });
});

// Serve index
app.get('/health', (_, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`FeedHer running at http://localhost:${PORT}`);
});
