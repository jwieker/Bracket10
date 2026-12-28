// pickBoard.js
// Shared pick-board behaviour for registration.js and editEntry.js: the static
// bracket highlight, R1 team names, bracket sizing, unique-pick dropdowns and
// the max-points preview. Load it before either page script.
// Depends on: regionData, teamData set as globals by the view's inline <script>.

window.PickBoard = (function () {
  const PICK_COUNT = 10;
  const HIGHLIGHT_CLASSES = ['picked', 'picked-win', 'picked-loss'];

  function debounce(func, wait) {
    let timeout;
    return function (...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), wait);
    };
  }

  // Highlights each picked team in the static bracket with `pickedClass`.
  function updateBracketVisual(pickedClass) {
    const bracketContainer = document.getElementById('bracketRow');
    if (
      bracketContainer.offsetWidth === 0 ||
      bracketContainer.offsetHeight === 0
    ) {
      return;
    }

    document
      .querySelectorAll('.bracket-wrapper .team')
      .forEach((teamEl) => teamEl.classList.remove(...HIGHLIGHT_CLASSES));

    $('select.form-selector').each(function () {
      const selectedOption = $(this).find('option:selected');
      if (
        !$(this).val() ||
        selectedOption.length === 0 ||
        selectedOption.data('seed') === undefined
      ) {
        return;
      }
      const seed = parseInt(selectedOption.data('seed'));
      const regionName = selectedOption.data('region');
      const regionArrayIndex = regionData.indexOf(regionName);

      if (regionArrayIndex !== -1) {
        document
          .querySelectorAll(
            `.team[data-region="${regionArrayIndex + 1}"][data-seed="${seed}"]`,
          )
          .forEach((el) => el.classList.add(pickedClass));
      } else {
        console.warn(
          `Region name "${regionName}" not found in regionData. Cannot highlight team in static bracket.`,
        );
      }
    });
  }

  function adjustR3MatchupMargins() {
    document
      .querySelectorAll('.bracket-wrapper .round.r3')
      .forEach((roundElement) => {
        const parentHeight = roundElement.offsetHeight;
        if (parentHeight > 0) {
          const marginValue = parentHeight * 0.06;
          const matchups = roundElement.querySelectorAll('.matchup');
          matchups[0].style.marginTop = `${marginValue}px`;
          matchups[1].style.marginBottom = `${marginValue}px`;
          matchups[2].style.marginTop = `${marginValue}px`;
          matchups[3].style.marginBottom = `${marginValue}px`;
        }
      });

    document
      .querySelectorAll('.bracket-wrapper .round.r4')
      .forEach((roundElement) => {
        const parentHeight = roundElement.offsetHeight;
        if (parentHeight > 0) {
          const marginValue = parentHeight * 0.125;
          const matchups = roundElement.querySelectorAll('.matchup');
          matchups[0].style.marginTop = `${marginValue}px`;
          matchups[2].style.marginBottom = `${marginValue}px`;
        }
      });
  }

  // Falls back to "seed. Mascot" when the full R1 team name wraps.
  function adjustTeamNameFontSize() {
    document
      .querySelectorAll('#bracketRow .round.r1 .team span.name')
      .forEach((span) => {
        span.style.fontSize = '';
        if (
          span.dataset.fullName &&
          span.textContent !== span.dataset.fullName
        ) {
          span.textContent = span.dataset.fullName;
        }
        if (
          span.scrollHeight > span.parentElement.clientHeight + 6 &&
          span.dataset.mascotName &&
          span.textContent === span.dataset.fullName
        ) {
          span.textContent = span.dataset.mascotName;
        }
      });
  }

  function populateR1TeamNames() {
    document
      .querySelectorAll('.bracket-wrapper .team[data-round="1"]')
      .forEach((slot) => {
        const seed = parseInt(slot.dataset.seed);
        const dataRegion = parseInt(slot.dataset.region);
        if (dataRegion < 1 || dataRegion > regionData.length) return;

        const regionName = regionData[dataRegion - 1];
        const teamInfo = teamData.find(
          (t) => t.seed === seed && t.regionName === regionName,
        );
        const nameSpan = teamInfo && slot.querySelector('span.name');
        if (!nameSpan) return;

        const fullName = `${teamInfo.seed}. ${teamInfo.nameNick} ${teamInfo.mascot}`;
        nameSpan.textContent = fullName;
        nameSpan.dataset.fullName = fullName;
        nameSpan.dataset.mascotName = `${teamInfo.seed}. ${teamInfo.mascot}`;
      });
  }

  // Disables each picked team in every other dropdown; returns the picks.
  function syncPickedOptions() {
    const selectedTeamsMap = new Map();
    $('select.form-selector').each(function () {
      const selectedValue = $(this).val();
      if (selectedValue) selectedTeamsMap.set(selectedValue, this);
    });

    $('select.form-selector').each(function () {
      const currentSelect = this;
      $(this)
        .children('option')
        .each(function () {
          const optionValue = $(this).val();
          $(this).prop(
            'disabled',
            Boolean(
              optionValue &&
              selectedTeamsMap.has(optionValue) &&
              selectedTeamsMap.get(optionValue) !== currentSelect,
            ),
          );
        });
    });

    return Array.from(selectedTeamsMap.keys());
  }

  async function fetchAndUpdateMaxPoints(selectedTeamValues) {
    const maxPointsSpan = document.getElementById('maxPoints');
    const maxPointsHiddenInput = document.getElementById('maxPointsHidden');
    if (!maxPointsSpan || !maxPointsHiddenInput) return;

    maxPointsSpan.textContent = 'Calculating...';
    maxPointsHiddenInput.value = '0';

    const selectedTeamSIDs = selectedTeamValues.map((value) =>
      value.split(',')[0].trim(),
    );
    // The hidden `year` input carries the entry's own year (which may be a past,
    // archived tournament when an admin opens /viewEntry?...&year=<past>). Without
    // it, the server defaults to the current year and the preview silently shows
    // wrong totals for past-year sIDs looked up against the wrong year's data (#376).
    const yearInput = document.querySelector('input[name="year"]');
    const year = yearInput ? yearInput.value : undefined;

    try {
      const response = await fetch('/calculateMaxPoints', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ teamSIDs: selectedTeamSIDs, year }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const maxPointsData = await response.json();

      if (maxPointsData.data.maxPoints) {
        maxPointsSpan.textContent = maxPointsData.data.maxPoints;
        maxPointsHiddenInput.value = maxPointsData.data.maxPoints;
      } else {
        console.warn(
          'Received invalid data format for max points:',
          maxPointsData,
        );
        maxPointsSpan.textContent = 'Error';
        maxPointsHiddenInput.value = '0';
      }
    } catch (error) {
      console.error('Error fetching max possible points:', error);
      maxPointsSpan.textContent = 'Error';
      maxPointsHiddenInput.value = '0';
    }
  }

  // Fetches max points once all picks are in; otherwise shows "--".
  function refreshMaxPoints(selectedValues) {
    if (selectedValues.length === PICK_COUNT) {
      return fetchAndUpdateMaxPoints(selectedValues);
    }
    const maxPointsSpan = document.getElementById('maxPoints');
    if (maxPointsSpan) maxPointsSpan.textContent = '--';
  }

  // Alerts and returns false unless exactly ten distinct teams are picked.
  function validatePicks() {
    const selectedTeams = new Set();
    let hasDuplicates = false;

    $('select.form-selector').each(function () {
      const selectedValue = $(this).val();
      if (!selectedValue) return;
      if (selectedTeams.has(selectedValue)) {
        hasDuplicates = true;
        return false;
      }
      selectedTeams.add(selectedValue);
    });

    if (hasDuplicates) {
      alert("You can't pick the same team twice!");
      return false;
    }
    if (selectedTeams.size !== PICK_COUNT) {
      alert(
        'Please pick 10 teams. If this is an error report it to your group admin',
      );
      return false;
    }
    return true;
  }

  function disableAndChangeText(button) {
    button.disabled = true;
    button.textContent = 'Submitting...';
    setTimeout(function () {
      button.form.submit();
    }, 10);
  }

  // Sets up the bracket and dropdown wiring shared by both pages.
  // `onChange` runs after each dropdown change, before max points refresh.
  function init({ pickedClass, onChange }) {
    populateR1TeamNames();
    adjustTeamNameFontSize();
    adjustR3MatchupMargins();
    updateBracketVisual(pickedClass);

    $('select.form-selector').change(function () {
      const selectedValues = syncPickedOptions();
      updateBracketVisual(pickedClass);
      adjustR3MatchupMargins();
      if (onChange) onChange();
      refreshMaxPoints(selectedValues);
    });

    const debouncedAdjustR3MatchupMargins = debounce(
      adjustR3MatchupMargins,
      150,
    );
    const debouncedAdjustTeamNameFontSize = debounce(
      adjustTeamNameFontSize,
      150,
    );
    $(window).on('resize', function () {
      debouncedAdjustR3MatchupMargins();
      debouncedAdjustTeamNameFontSize();
    });
  }

  return {
    init,
    updateBracketVisual,
    syncPickedOptions,
    refreshMaxPoints,
    validatePicks,
    disableAndChangeText,
  };
})();
