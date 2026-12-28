import { main } from '../jobs/espn-poll.js';

const { loggerInfoMock, loggerErrorMock } = vi.hoisted(() => ({
  loggerInfoMock: vi.fn(),
  loggerErrorMock: vi.fn(),
}));

// pollService imports Firestore-backed modules at load time; stub it so the job
// can be exercised in isolation. The real runPoll is injected per-test anyway.
vi.mock('../src/services/pollService.js', () => ({
  runEspnPoll: vi.fn(),
}));

vi.mock('../src/utils/logger.js', () => ({
  default: {
    info: loggerInfoMock,
    error: loggerErrorMock,
  },
}));

describe('espn-poll job main()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test.each([
    ['2027-03-18T16:00:00Z', 2027],
    ['2027-10-31T23:00:00Z', 2027],
    ['2027-11-01T04:00:00Z', 2028],
  ])('at %s polls the %i season', async (at, year) => {
    const runPoll = vi.fn().mockResolvedValue({});

    await main({ now: new Date(at), exit: vi.fn(), runPoll });

    expect(runPoll).toHaveBeenCalledWith(year);
  });

  test('runs the poll and exits 0 on success, logging the summary', async () => {
    const exit = vi.fn();
    const summary = { updated: 3, skipped: 0 };
    const runPoll = vi.fn().mockResolvedValue(summary);

    const result = await main({
      now: new Date('2026-03-19T16:00:00Z'),
      exit,
      runPoll,
    });

    expect(runPoll).toHaveBeenCalledWith(2026);
    expect(loggerInfoMock).toHaveBeenCalledWith(
      'ESPN poll job complete',
      summary,
    );
    expect(exit).toHaveBeenCalledWith(0);
    expect(result).toBe(summary);
  });

  test('exits 1 and logs when the poll rejects', async () => {
    const exit = vi.fn();
    const boom = new Error('ESPN unreachable');
    const runPoll = vi.fn().mockRejectedValue(boom);

    await main({ now: new Date('2026-03-19T16:00:00Z'), exit, runPoll });

    expect(runPoll).toHaveBeenCalledWith(2026);
    expect(loggerErrorMock).toHaveBeenCalledWith('ESPN poll job failed', boom);
    expect(exit).toHaveBeenCalledWith(1);
  });
});
