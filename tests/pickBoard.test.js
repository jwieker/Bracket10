// public/js/pickBoard.js is a plain browser script, so it runs here in a vm
// context with just enough of jQuery and the DOM for the code paths under test.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const source = readFileSync(
  new URL('../public/js/pickBoard.js', import.meta.url),
  'utf8',
);

const TEAMS = Array.from({ length: 12 }, (_, i) => `sid${i + 1},Team ${i + 1}`);

function makeSelect() {
  return {
    value: '',
    options: ['', ...TEAMS].map((value) => ({ value, disabled: false })),
  };
}

function loadBoard() {
  const selects = Array.from({ length: 10 }, makeSelect);
  const elements = {
    bracketRow: { offsetWidth: 100, offsetHeight: 100 },
    maxPoints: { textContent: '' },
    maxPointsHidden: { value: '' },
  };
  const yearInput = { value: '2025' };
  const changeHandlers = [];
  const slot = { classList: { add: vi.fn(), remove: vi.fn() } };

  const wrap = (node) => ({
    val: () => node.value,
    prop: (name, value) => {
      node[name] = value;
    },
    find: () => ({
      length: node.value ? 1 : 0,
      data: (key) => ({ seed: 3, region: 'East' })[key],
    }),
    children: () => ({
      each: (fn) => node.options.forEach((o) => fn.call(o)),
    }),
  });

  const $ = (target) => {
    if (target !== 'select.form-selector') return { ...wrap(target), on() {} };
    return {
      each(fn) {
        for (const select of selects) {
          if (fn.call(select) === false) break;
        }
      },
      change: (handler) => changeHandlers.push(handler),
    };
  };

  const context = {
    $,
    window: {},
    document: {
      getElementById: (id) => elements[id] ?? null,
      querySelector: (query) =>
        query === 'input[name="year"]' ? yearInput : null,
      querySelectorAll: vi.fn((query) =>
        query === '.bracket-wrapper .team' ||
        query === '.team[data-region="1"][data-seed="3"]'
          ? [slot]
          : [],
      ),
    },
    regionData: ['East'],
    teamData: [],
    alert: vi.fn(),
    fetch: vi.fn(async () => ({
      ok: true,
      json: async () => ({ data: { maxPoints: 420 } }),
    })),
    console: { warn: vi.fn(), error: vi.fn() },
    setTimeout,
    clearTimeout,
  };
  vm.runInNewContext(source, context);

  const pick = (...values) => {
    selects.forEach((select, i) => {
      select.value = values[i] ?? '';
    });
  };

  return {
    board: context.window.PickBoard,
    context,
    selects,
    elements,
    changeHandlers,
    slot,
    pick,
  };
}

let t;
beforeEach(() => {
  t = loadBoard();
});

describe('validatePicks', () => {
  it('passes with ten distinct picks', () => {
    t.pick(...TEAMS.slice(0, 10));
    expect(t.board.validatePicks()).toBe(true);
    expect(t.context.alert).not.toHaveBeenCalled();
  });

  it('fails with nine picks', () => {
    t.pick(...TEAMS.slice(0, 9));
    expect(t.board.validatePicks()).toBe(false);
    expect(t.context.alert.mock.calls[0][0]).toContain('Please pick 10 teams');
  });

  it('fails with more than ten picks', () => {
    t.selects.push(makeSelect());
    t.pick(...TEAMS.slice(0, 11));
    expect(t.board.validatePicks()).toBe(false);
  });

  it('fails when a team is picked twice', () => {
    t.pick(...TEAMS.slice(0, 9), TEAMS[0]);
    expect(t.board.validatePicks()).toBe(false);
    expect(t.context.alert).toHaveBeenCalledWith(
      "You can't pick the same team twice!",
    );
  });
});

describe('syncPickedOptions', () => {
  const option = (select, value) =>
    select.options.find((o) => o.value === value);

  it('disables a picked team everywhere but its own dropdown', () => {
    t.pick(TEAMS[0]);
    expect([...t.board.syncPickedOptions()]).toEqual([TEAMS[0]]);
    expect(option(t.selects[0], TEAMS[0]).disabled).toBe(false);
    expect(option(t.selects[1], TEAMS[0]).disabled).toBe(true);
    expect(option(t.selects[1], TEAMS[1]).disabled).toBe(false);
    expect(option(t.selects[1], '').disabled).toBe(false);
  });

  it('re-enables the team when the dropdown is cleared', () => {
    t.pick(TEAMS[0]);
    t.board.syncPickedOptions();
    t.pick();
    t.board.syncPickedOptions();
    expect(option(t.selects[1], TEAMS[0]).disabled).toBe(false);
  });
});

describe('max points preview', () => {
  it('does not fetch until there are ten picks', async () => {
    for (const count of [9, 11]) {
      await t.board.refreshMaxPoints(TEAMS.slice(0, count));
      expect(t.elements.maxPoints.textContent).toBe('--');
    }
    expect(t.context.fetch).not.toHaveBeenCalled();
  });

  it("sends the ten sIDs with the entry's year and shows the result", async () => {
    await t.board.refreshMaxPoints(TEAMS.slice(0, 10));
    const [url, request] = t.context.fetch.mock.calls[0];
    expect(url).toBe('/calculateMaxPoints');
    expect(JSON.parse(request.body)).toEqual({
      teamSIDs: Array.from({ length: 10 }, (_, i) => `sid${i + 1}`),
      year: '2025',
    });
    expect(t.elements.maxPoints.textContent).toBe(420);
    expect(t.elements.maxPointsHidden.value).toBe(420);
  });

  it.each([
    ['a non-ok response', { ok: false, status: 500 }],
    [
      'a response without a total',
      { ok: true, json: async () => ({ data: {} }) },
    ],
  ])('shows Error and submits 0 on %s', async (_name, response) => {
    t.context.fetch.mockResolvedValueOnce(response);
    await t.board.refreshMaxPoints(TEAMS.slice(0, 10));
    expect(t.elements.maxPoints.textContent).toBe('Error');
    expect(t.elements.maxPointsHidden.value).toBe('0');
  });
});

describe('updateBracketVisual', () => {
  it('highlights the picked team in the bracket', () => {
    t.pick(TEAMS[0]);
    t.board.updateBracketVisual('picked');
    expect(t.slot.classList.add).toHaveBeenCalledWith('picked');
  });

  it('does nothing while the bracket has no size', () => {
    t.elements.bracketRow.offsetWidth = 0;
    t.pick(TEAMS[0]);
    t.board.updateBracketVisual('picked');
    expect(t.context.document.querySelectorAll).not.toHaveBeenCalled();
  });
});

describe('init', () => {
  it('on a dropdown change, locks the pick, calls onChange and refreshes max points', () => {
    const onChange = vi.fn();
    t.board.init({ pickedClass: 'picked', onChange });
    t.pick(...TEAMS.slice(0, 10));
    t.changeHandlers[0]();
    expect(t.selects[1].options[1].disabled).toBe(true);
    expect(onChange).toHaveBeenCalledOnce();
    expect(t.context.fetch).toHaveBeenCalledOnce();
  });
});
