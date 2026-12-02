(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const key = 'labmattar-mesa-appearance';
  const valid = value => ['system', 'light', 'dark'].includes(value) ? value : 'system';
  let preference = 'system';
  try {
    preference = valid(localStorage.getItem(key));
  } catch {
    // The theme remains available for the current page when storage is blocked.
  }

  function apply() {
    const theme = preference === 'system' ? (system.matches ? 'dark' : 'light') : preference;
    root.dataset.mesaTheme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#191817' : '#f7f6f2';
  }

  apply();
  system.addEventListener('change', () => {
    if (preference === 'system') apply();
  });
  document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('mesa-appearance');
    select.value = preference;
    select.addEventListener('change', () => {
      preference = valid(select.value);
      try {
        localStorage.setItem(key, preference);
      } catch {
        // Changing the theme does not require persistent storage.
      }
      apply();
    });
    window.addEventListener('storage', event => {
      if (event.key !== key && event.key !== null) return;
      preference = valid(event.newValue);
      select.value = preference;
      apply();
    });
  });
})();
