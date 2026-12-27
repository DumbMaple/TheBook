let currentSlide = 1;
let selectedMood = 'Calm';

// Initialize Page
document.addEventListener('DOMContentLoaded', () => {
  // Set current date
  const options = { weekday: 'short', month: 'short', day: 'numeric' };
  document.getElementById('current-date').innerText = new Date().toLocaleDateString('en-US', options);

  // Check if tutorial should open automatically
  if (localStorage.getItem('show_tutorial') === 'true') {
    openTutorial();
    localStorage.removeItem('show_tutorial');
  }

  loadEntries();
});

// Tutorial Modal Logic
function openTutorial() {
  currentSlide = 1;
  updateSlides();
  document.getElementById('tutorial-modal').classList.add('active');
}

function closeTutorial() {
  document.getElementById('tutorial-modal').classList.remove('active');
}

function nextSlide() {
  if (currentSlide < 3) {
    currentSlide++;
    updateSlides();
  } else {
    closeTutorial();
  }
}

function updateSlides() {
  document.querySelectorAll('.tutorial-slide').forEach((slide, idx) => {
    slide.classList.toggle('active', idx + 1 === currentSlide);
  });
  document.getElementById('step-indicator').innerText = `Step ${currentSlide} of 3`;
  document.getElementById('next-btn').innerText = currentSlide === 3 ? 'Get Started' : 'Next →';
}

// Mood & Energy Controls
function selectMood(btn, mood) {
  document.querySelectorAll('.mood-pill').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  selectedMood = mood;
}

function updateEnergy(val) {
  document.getElementById('energy-val').innerText = `${val} / 5`;
}

// Save Entry to LocalStorage
function saveEntry() {
  const text = document.getElementById('journal-input').value.trim();
  if (!text) return alert('Please write a sentence for your entry.');

  const newEntry = {
    date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    mood: selectedMood,
    energy: document.getElementById('energy-slider').value,
    text: text
  };

  const entries = JSON.parse(localStorage.getItem('quiet_entries') || '[]');
  entries.unshift(newEntry);
  localStorage.setItem('quiet_entries', JSON.stringify(entries));

  document.getElementById('journal-input').value = '';
  loadEntries();
}

// Render Entries
function loadEntries() {
  const entries = JSON.parse(localStorage.getItem('quiet_entries') || '[]');
  const list = document.getElementById('entry-list');

  if (entries.length === 0) {
    list.innerHTML = `<p style="font-size:0.82rem; color: var(--text-muted);">No entries yet. Write your first reflection on the left!</p>`;
    return;
  }

  list.innerHTML = entries.map(e => `
    <div class="history-item">
      <div class="history-header">
        <span>${e.date} • ${e.mood}</span>
        <span>⚡ ${e.energy}/5</span>
      </div>
      <div class="history-text">"${e.text}"</div>
    </div>
  `).join('');
}