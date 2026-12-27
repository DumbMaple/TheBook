function switchTab(tabName) {
  const loginTab = document.getElementById('tab-login');
  const signupTab = document.getElementById('tab-signup');
  const loginForm = document.getElementById('form-login');
  const signupForm = document.getElementById('form-signup');

  if (tabName === 'login') {
    loginTab.classList.add('active');
    signupTab.classList.remove('active');
    loginForm.classList.add('active');
    signupForm.classList.remove('active');
  } else {
    signupTab.classList.add('active');
    loginTab.classList.remove('active');
    signupForm.classList.add('active');
    loginForm.classList.remove('active');
  }
}

function handleAuth(event, type) {
  event.preventDefault();
  
  // Store a flag so the dashboard knows to show the tutorial for new signups
  if (type === 'signup') {
    localStorage.setItem('show_tutorial', 'true');
  }

  // Redirect to the dashboard
  window.location.href = 'dashboard.html';
}