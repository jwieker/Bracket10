// editEntry.js
// Depends on: pickBoard.js, and entryPicksFromServer set as a global by the
// inline <script> block in editEntry.ejs / myEditEntry.ejs

const PICKED_CLASS = 'picked';

// Selects each saved pick in its dropdown, then syncs the board to match.
function initializeFormState() {
  setTimeout(async () => {
    $('select.form-selector').each(function (index) {
      const selectElement = $(this);
      if (index >= entryPicksFromServer.length) return;

      const targetSID = String(entryPicksFromServer[index]);
      let foundOptionValue = null;

      selectElement.find('option').each(function () {
        const optionVal = $(this).val();
        if (optionVal && String(optionVal).startsWith(targetSID + ',')) {
          foundOptionValue = optionVal;
          return false;
        }
      });

      if (foundOptionValue) {
        selectElement.val(foundOptionValue);
      } else {
        console.warn(
          `Dropdown ${selectElement.attr('id')}: No option found for sID ${targetSID}. Pick index: ${index}.`,
        );
      }
    });

    const selectedValues = PickBoard.syncPickedOptions();
    PickBoard.updateBracketVisual(PICKED_CLASS);
    await PickBoard.refreshMaxPoints(selectedValues);
  }, 0);
}

$(document).ready(function () {
  PickBoard.init({ pickedClass: PICKED_CLASS });

  $('form').submit(function (event) {
    if (!this.checkValidity()) {
      return;
    }

    event.preventDefault();

    if (!PickBoard.validatePicks()) return false;

    PickBoard.disableAndChangeText(
      event.target.querySelector('button[type="submit"]'),
    );
  });

  initializeFormState();
});
