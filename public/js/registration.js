// registration.js
// Depends on: pickBoard.js, and conferenceStatsData set as a global
// by the inline <script> block in registration.ejs

function updateConferenceStatsUI() {
  const container = document.getElementById('conferenceStatsContainer');
  if (!container) return;

  // Reset picked counts
  for (const confName in conferenceStatsData) {
    conferenceStatsData[confName].picked = 0;
  }

  // Calculate new picked counts
  $('select.form-selector').each(function () {
    const selectedOption = $(this).find('option:selected');
    const value = $(this).val();

    if (value && selectedOption.length > 0) {
      const conferenceName = selectedOption.data('conference');
      if (conferenceName && conferenceStatsData[conferenceName]) {
        conferenceStatsData[conferenceName].picked++;
      }
    }
  });

  // Re-render badges
  const sortedConferences = Object.entries(conferenceStatsData).sort(
    (a, b) => b[1].total - a[1].total,
  );
  container.replaceChildren();

  sortedConferences.forEach(([confName, stats]) => {
    const badge = document.createElement('span');
    badge.className = `badge bg-${stats.picked > 0 ? 'primary' : 'secondary'} fs-6`;
    badge.textContent = `${stats.picked}/${stats.total} ${confName}`;
    container.appendChild(badge);
  });
}

const PICKED_CLASS = 'picked-win';

$(document).ready(function () {
  document
    .querySelectorAll('[data-bs-toggle="tooltip"]')
    .forEach((el) => new bootstrap.Tooltip(el));
  $('.dropdown-toggle').dropdown();

  // The popover holds a link, so it opens on click and stays open until the
  // reader clicks elsewhere or presses Escape.
  const emailInfoBtn = document.getElementById('emailInfoBtn');
  if (emailInfoBtn) {
    const emailInfo = new bootstrap.Popover(emailInfoBtn);
    document.addEventListener('click', (e) => {
      if (!e.target.closest('#emailInfoBtn, .popover')) emailInfo.hide();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') emailInfo.hide();
    });
  }

  // --- Real-time Name Preview ---
  const inputName = document.getElementById('inputName');
  const inputTeam = document.getElementById('inputTeam');
  const namePreview = document.getElementById('namePreview');

  function updateNamePreview() {
    const name = inputName.value.trim();
    const team = inputTeam.value.trim();

    if (!name && !team) {
      namePreview.textContent = 'Your Name - Team Name';
      namePreview.classList.add('text-muted');
      namePreview.classList.remove('text-primary');
    } else {
      const MAX_NAME_DISPLAY = 40;
      const fullText = `${name || 'Your Name'} - ${team || 'Team Name'}`;
      const displayText =
        fullText.length > MAX_NAME_DISPLAY
          ? fullText.substring(0, MAX_NAME_DISPLAY) + '...'
          : fullText;
      namePreview.textContent = displayText;
      namePreview.classList.remove('text-muted');
      namePreview.classList.add('text-primary');
    }
  }

  if (inputName && inputTeam && namePreview) {
    inputName.addEventListener('input', updateNamePreview);
    inputTeam.addEventListener('input', updateNamePreview);
    updateNamePreview();
  }

  PickBoard.init({
    pickedClass: PICKED_CLASS,
    onChange: updateConferenceStatsUI,
  });
  updateConferenceStatsUI();

  setTimeout(() => PickBoard.updateBracketVisual(PICKED_CLASS), 50);

  $('form').submit(function (event) {
    event.preventDefault();

    this.classList.add('was-validated');

    if (!this.reportValidity()) {
      return;
    }

    if (!PickBoard.validatePicks()) return false;

    PickBoard.disableAndChangeText(
      event.target.querySelector('button[type="submit"]'),
    );
  });
});
