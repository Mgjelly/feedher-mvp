async function createSession(e){
  e.preventDefault();
  const city = document.getElementById('city').value.trim();
  const deadline = parseInt(document.getElementById('deadline').value, 10) || 60;
  const diet = Array.from(document.querySelectorAll('.diet:checked')).map(c=>c.value);
  const vibes = Array.from(document.querySelectorAll('.vibe:checked')).map(c=>c.value);

  const res = await fetch('/api/sessions', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ city, deadline_minutes: deadline, filters: { diet, vibes } })
  });
  const data = await res.json();
  if(data.session){
    const link = `${location.origin}${data.session.invite_url}`;
    document.getElementById('result').classList.remove('hidden');
    document.getElementById('inviteUrl').value = link;
    document.getElementById('openLink').href = data.session.invite_url;
  }else{
    alert('Error creating session');
  }
}

document.getElementById('createForm').addEventListener('submit', createSession);
document.getElementById('copyBtn').addEventListener('click', ()=>{
  const el = document.getElementById('inviteUrl');
  el.select();
  document.execCommand('copy');
});
