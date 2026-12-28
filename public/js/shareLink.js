/**
 * The share button on the standings page. A touch device gets its share sheet;
 * anything else copies the link.
 */
(function () {
  const button = document.getElementById('shareBtn');
  if (!button) return;
  const status = document.getElementById('shareStatus');
  let resetTimer;

  button.addEventListener('click', async () => {
    const url = new URL(button.dataset.path, window.location.origin).href;

    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: button.dataset.title, url });
        return;
      } catch (error) {
        // Closing the sheet is not a failure; anything else falls back to copy.
        if (error.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // No clipboard access (plain http on a LAN, for one): show the link.
      window.prompt('Copy this link', url);
      return;
    }
    button.classList.add('is-copied');
    button.title = 'Link copied';
    status.textContent = 'Link copied';
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      button.classList.remove('is-copied');
      button.title = 'Share';
      status.textContent = '';
    }, 2000);
  });
})();
