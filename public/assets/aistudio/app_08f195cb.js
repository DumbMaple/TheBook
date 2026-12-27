let currentMode = 'quick';
let currentVibe = 'Calm';

document.addEventListener('DOMContentLoaded', () => {
  loadEntries();
  loadMemories();
  loadHabits();
  loadCompanion();
});

// Journaling Logic
function switchJournalMode(mode) {
  currentMode = mode;
  document.getElementById('mode-quick').classList.toggle('active', mode === 'quick');
  document.getElementById('mode-deep').classList.toggle('active', mode === 'deep');
  document.getElementById('form-quick').style.display = mode === 'quick' ? 'block' : 'none';
  document.getElementById('form-deep').style.display = mode === 'deep' ? 'block' : 'none';
}

function setVibe(btn, vibe) {
  document.querySelectorAll('.kaomoji-grid .kaomoji-pill').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  currentVibe = vibe;
}

function saveJournalEntry() {
  const text = currentMode === 'quick' 
    ? document.getElementById('input-quick').value.trim()
    : document.getElementById('input-deep').value.trim();

  if (!text) return alert('Please write something before saving.');

  const entry = {
    date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    vibe: currentVibe,
    type: currentMode,
    text: text
  };

  const entries = JSON.parse(localStorage.getItem('the_book_entries') || '[]');
  entries.unshift(entry);
  localStorage.setItem('the_book_entries', JSON.stringify(entries));

  if (currentMode === 'quick') document.getElementById('input-quick').value = '';
  else document.getElementById('input-deep').value = '';

  loadEntries();
}

function loadEntries() {
  const feed = document.getElementById('entry-feed');
  if (!feed) return;

  const entries = JSON.parse(localStorage.getItem('the_book_entries') || '[]');
  if (entries.length === 0) {
    feed.innerHTML = `<p style="color:var(--text-muted); font-size:0.85rem;">No pages written yet.</p>`;
    return;
  }

  feed.innerHTML = entries.map(e => `
    <div style="background:rgba(10,36,52,0.5); padding:14px; border-radius:14px; border:1px solid var(--card-border);">
      <div style="display:flex; justify-content:space-between; font-size:0.78rem; color:var(--text-muted);">
        <span>${e.date} • ${e.vibe}</span>
        <span>${e.type === 'quick' ? '⚡ Quick' : '🌱 Deep'}</span>
      </div>
      <p style="font-size:0.92rem; margin-top:6px; color:var(--text-light);">"${e.text}"</p>
    </div>
  `).join('');
}

// Memories Logic
function uploadMemory(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    const memories = JSON.parse(localStorage.getItem('the_book_memories') || '[]');
    memories.unshift({ url: e.target.result, date: new Date().toLocaleDateString() });
    localStorage.setItem('the_book_memories', JSON.stringify(memories));
    loadMemories();
  };
  reader.readAsDataURL(file);
}

function loadMemories() {
  const grid = document.getElementById('memory-grid');
  if (!grid) return;

  const memories = JSON.parse(localStorage.getItem('the_book_memories') || '[]');
  if (memories.length === 0) {
    grid.innerHTML = `<p style="color:var(--text-muted);">No memories uploaded yet. Click upload to store photos! (⁠◠⁠‿⁠・⁠)⁠—⁠☆</p>`;
    return;
  }

  grid.innerHTML = memories.map(m => `
    <div style="border-radius:16px; overflow:hidden; border:1px solid var(--card-border); background:rgba(10,36,52,0.5);">
      <img src="${m.url}" style="width:100%; height:160px; object-fit:cover;" />
      <div style="padding:10px; font-size:0.78rem; color:var(--text-muted); text-align:center;">Uploaded on ${m.date}</div>
    </div>
  `).join('');
}

// Habits Logic
function addHabit() {
  const name = document.getElementById('habit-name').value.trim();
  if (!name) return;

  const habits = JSON.parse(localStorage.getItem('the_book_habits') || '[]');
  habits.push({ name, done: false });
  localStorage.setItem('the_book_habits', JSON.stringify(habits));
  document.getElementById('habit-name').value = '';
  loadHabits();
}

function toggleHabit(index) {
  const habits = JSON.parse(localStorage.getItem('the_book_habits') || '[]');
  habits[index].done = !habits[index].done;
  localStorage.setItem('the_book_habits', JSON.stringify(habits));
  loadHabits();
}

function loadHabits() {
  const list = document.getElementById('habit-list');
  if (!list) return;

  const habits = JSON.parse(localStorage.getItem('the_book_habits') || '[]');
  if (habits.length === 0) {
    list.innerHTML = `<p style="color:var(--text-muted);">No habits added yet. Start tracking small wins!</p>`;
    return;
  }

  list.innerHTML = habits.map((h, i) => `
    <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(10,36,52,0.5); padding:14px 20px; border-radius:14px; border:1px solid var(--card-border);">
      <span style="font-size:0.95rem; text-decoration: ${h.done ? 'line-through' : 'none'}; color: ${h.done ? 'var(--text-muted)' : 'var(--text-light)'};">${h.name}</span>
      <button class="kaomoji-pill ${h.done ? 'active' : ''}" onclick="toggleHabit(${i})">${h.done ? '(⁠★⁠&nbsp;⁠o⁠&nbsp;⁠★⁠) Done' : '(⁠o⁠_⁠o⁠) Pending'}</button>
    </div>
  `).join('');
}

// AI Companion Chat Logic
function saveCompanionConfig() {
  const name = document.getElementById('companion-name').value;
  const vibe = document.getElementById('companion-vibe').value;
  localStorage.setItem('companion_config', JSON.stringify({ name, vibe }));
  alert('Companion updated! (⁠✿⁠^⁠‿⁠^⁠)');
}

function loadCompanion() {
  const messages = document.getElementById('chat-messages');
  if (!messages) return;

  const config = JSON.parse(localStorage.getItem('companion_config') || '{"name":"Milo","vibe":"gentle"}');
  document.getElementById('companion-name').value = config.name;
  document.getElementById('companion-vibe').value = config.vibe;

  messages.innerHTML = `
    <div style="background:rgba(132,179,206,0.15); padding:12px; border-radius:12px; font-size:0.9rem;">
      <strong>${config.name}:</strong> Hello! I am your quiet companion. How are you feeling right now? (⁠*⁠´⁠ω⁠｀⁠*⁠)
    </div>
  `;
}

function sendChatMessage() {
  const input = document.getElementById('chat-input');
  const text = input.value.trim();
  if (!text) return;

  const messages = document.getElementById('chat-messages');
  const config = JSON.parse(localStorage.getItem('companion_config') || '{"name":"Milo"}');

  messages.innerHTML += `
    <div style="background:rgba(245,238,221,0.15); padding:12px; border-radius:12px; font-size:0.9rem; align-self:flex-end; max-width:80%;">
      <strong>You:</strong> ${text}
    </div>
  `;

  input.value = '';

  // Simulated AI Companion response
  setTimeout(() => {
    messages.innerHTML += `
      <div style="background:rgba(132,179,206,0.15); padding:12px; border-radius:12px; font-size:0.9rem; max-width:80%;">
        <strong>${config.name}:</strong> I hear you. Remember to take things one step at a time today. 🌿 (⁠⁠´⁠ー⁠`⁠)
      </div>
    `;
    messages.scrollTop = messages.scrollHeight;
  }, 600);
}