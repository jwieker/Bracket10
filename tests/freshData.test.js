import {
  createFreshData,
  CHECK_EVERY_MS,
} from '../src/middleware/freshData.js';
import { cacheMark, cacheSet, cacheDel } from '../src/utils/cacheUtils.js';

describe('freshData', () => {
  let versions;
  let time;
  let repository;
  let drop;
  let freshData;

  const request = () =>
    new Promise((resolve) => freshData({}, {}, () => resolve()));

  beforeEach(() => {
    versions = { year_2027: 1, year_2026: 1 };
    time = 1_000_000;
    repository = { getVersions: vi.fn(async () => ({ ...versions })) };
    drop = vi.fn();
    freshData = createFreshData({ repository, drop, now: () => time });
  });

  it('drops everything on the first check', async () => {
    await request();

    expect(drop.mock.calls).toEqual([['all']]);
  });

  it('reads at most once per interval', async () => {
    await request();
    time += CHECK_EVERY_MS - 1;
    await request();

    expect(repository.getVersions).toHaveBeenCalledTimes(1);
  });

  it('drops only the year that changed', async () => {
    await request();
    drop.mockClear();
    versions.year_2027 = 2;
    time += CHECK_EVERY_MS;
    await request();

    expect(drop.mock.calls).toEqual([['year_2027']]);
  });

  it('makes requests that arrive during a check wait for it', async () => {
    let finish;
    repository.getVersions.mockReturnValue(
      new Promise((resolve) => (finish = resolve)),
    );
    const done = [];
    const first = request().then(() => done.push('first'));
    const second = request().then(() => done.push('second'));
    await Promise.resolve();
    expect(done).toEqual([]);

    finish({});
    await Promise.all([first, second]);
    expect(done).toHaveLength(2);
  });

  it('stops waiting on a slow check, and applies it when it lands', async () => {
    let finish;
    repository.getVersions.mockReturnValue(
      new Promise((resolve) => (finish = resolve)),
    );
    freshData = createFreshData({
      repository,
      drop,
      now: () => time,
      waitMs: 5,
    });

    await request();
    time += CHECK_EVERY_MS;
    await request();
    // Neither request hung, and no second read piled up behind the first.
    expect(repository.getVersions).toHaveBeenCalledTimes(1);
    expect(drop).not.toHaveBeenCalled();

    finish({});
    await vi.waitFor(() => expect(drop.mock.calls).toEqual([['all']]));
  });

  it('checks again when a read never settles', async () => {
    repository.getVersions.mockReturnValueOnce(new Promise(() => {}));
    freshData = createFreshData({
      repository,
      drop,
      now: () => time,
      waitMs: 5,
    });

    await request();
    time += 2 * CHECK_EVERY_MS;
    await request();

    expect(repository.getVersions).toHaveBeenCalledTimes(2);
    expect(drop.mock.calls).toEqual([['all']]);
  });

  it('serves the request when the check fails, and compares next time', async () => {
    await request();
    drop.mockClear();
    repository.getVersions.mockRejectedValueOnce(new Error('down'));
    versions.year_2026 = 5;
    time += CHECK_EVERY_MS;
    await request();
    expect(drop).not.toHaveBeenCalled();

    time += CHECK_EVERY_MS;
    await request();
    expect(drop.mock.calls).toEqual([['year_2026']]);
  });
});

describe('cacheMark', () => {
  it('keeps a load that straddles a drop out of the cache', () => {
    const mark = cacheMark();
    cacheDel('anything');

    expect(cacheSet('loaded_before_drop', 'old', 60, mark)).toBe(false);
  });

  it('caches a load with no drop in between', () => {
    expect(cacheSet('loaded_cleanly', 'new', 60, cacheMark())).toBe(true);
  });
});
