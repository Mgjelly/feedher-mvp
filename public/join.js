const qs = new URLSearchParams(location.search);
const sessionId = qs.get('session');

let session = null;
let cards = [];
let idx = 0;
let participant = null;
let pollTimer = null;

async function loadSession(){
  const res = await fetch(`/api/sessions/${sessionId}`);
  const data = await res.json();
  session = data.session;
  cards = data.cards;
  idx = 0;
  updateCard();
  updateMeta();
}

function updateMeta(){
  const m = document.getElementById('meta');
  m.innerHTML = `Session in <b>${session.city}</b> • Deadline: ${new Date(session.deadline_at).toLocaleString()}`;
}

function updateCard(){
  if(idx >= cards.length){
    document.getElementById('card').innerHTML = "<p>You're out of cards. Waiting for others…</p>";
    return;
  }
  const c = cards[idx];
  document.getElementById('photo').src = c.restaurant.photo;
  document.getElementById('photo').alt = c.restaurant.name;
  document.getElementById('rname').innerText = c.restaurant.name;
  document.getElementById('rcity').innerText = c.restaurant.city;
  document.getElementById('rtags').innerText = (c.restaurant.tags||[]).join(' • ');
  document.getElementById('rmeta').innerText = `⭐ ${c.restaurant.rating} (${c.restaurant.review_count}) · $`.repeat(c.restaurant.price_level || 1);
}

async function sendVote(value){
  const c = cards[idx];
  await fetch('/api/votes', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ session_id: session.id, participant_id: participant.id, card_id: c.id, value })
  });
  idx += 1;
  updateCard();
}

async function join(){
  const display_name = document.getElementById('name').value.trim() || 'Guest';
  const res = await fetch(`/api/sessions/${sessionId}/participants`, {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ display_name })
  });
  const data = await res.json();
  participant = data.participant;
  document.getElementById('joinBlock').classList.add('hidden');
  document.getElementById('swipeBlock').classList.remove('hidden');
  pollTimer = setInterval(checkTally, 2000);
}

async function checkTally(){
  const res = await fetch(`/api/sessions/${sessionId}/tally`);
  const data = await res.json();
  if(data.session.status === 'matched' && data.session.match_card_id){
    const winner = cards.find(c=>c.id===data.session.match_card_id);
    const s = document.getElementById('status');
    s.innerHTML = `<b>Match found:</b> ${winner.restaurant.name} — ${winner.restaurant.city}`;
    clearInterval(pollTimer);
  }
}

document.getElementById('joinBtn').addEventListener('click', join);
document.getElementById('likeBtn').addEventListener('click', ()=>sendVote('like'));
document.getElementById('passBtn').addEventListener('click', ()=>sendVote('pass'));

loadSession();
