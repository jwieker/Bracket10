import { CacheVersionRepository } from '../src/repositories/cacheVersionRepository.js';

const { set, get } = vi.hoisted(() => ({ set: vi.fn(), get: vi.fn() }));

vi.mock('../src/config/firestore.js', () => ({
  db: { collection: () => ({ doc: () => ({ set, get }) }) },
}));

const repository = new CacheVersionRepository();

beforeEach(() => vi.clearAllMocks());

it.each([
  [2027, 'year_2027'],
  ['2027', 'year_2027'],
  ['all', 'all'],
])('counts up one field for %s', async (year, field) => {
  await expect(repository.publish(year)).resolves.toBe(true);

  expect(set).toHaveBeenCalledWith(
    { [field]: expect.anything() },
    { merge: true },
  );
});

it('does not fail the write that published it', async () => {
  set.mockRejectedValueOnce(new Error('unavailable'));

  await expect(repository.publish(2027)).resolves.toBe(false);
});

it('reads no changes before anything was published', async () => {
  get.mockResolvedValue({ exists: false });

  await expect(repository.getVersions()).resolves.toEqual({});
});
