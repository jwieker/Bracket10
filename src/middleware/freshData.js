/**
 * Keeps this instance's cache in step with writes made by other instances and
 * the score-polling job. At most once every CHECK_EVERY_MS it reads one shared
 * document and drops the cached years that changed. A request waits for that
 * read no longer than CHECK_WAIT_MS, so a slow database never holds up a page
 * that is already cached.
 */
import {
  cacheVersionRepository,
  dropCachedData,
} from '../repositories/index.js';
import Logger from '../utils/logger.js';

export const CHECK_EVERY_MS = 30 * 1000;
export const CHECK_WAIT_MS = 1000;

export function createFreshData({
  repository = cacheVersionRepository,
  drop = dropCachedData,
  now = Date.now,
  waitMs = CHECK_WAIT_MS,
} = {}) {
  let seen = null;
  let checkedAt = -Infinity;
  let running = false;
  // Settles when the running check ends, or once it has had waitMs.
  let waiting = null;

  const check = async () => {
    const versions = await repository.getVersions();
    // Nothing to compare the first time, so anything already cached goes.
    if (!seen) drop('all');
    else {
      for (const [field, version] of Object.entries(versions)) {
        if (seen[field] !== version) drop(field);
      }
    }
    seen = versions;
  };

  return async function freshData(req, res, next) {
    // A read that never settles must not end all later checks, so a running
    // check only delays the next one by an interval.
    if (now() - checkedAt >= (running ? 2 : 1) * CHECK_EVERY_MS) {
      running = true;
      checkedAt = now();
      let timer;
      const done = check()
        .catch((error) => {
          // Serve what is cached; the next check compares again.
          Logger.warn(`Could not check for newer data: ${error.message}`);
        })
        .finally(() => {
          running = false;
          clearTimeout(timer);
        });
      const gaveUp = new Promise((resolve) => {
        timer = setTimeout(resolve, waitMs);
      });
      waiting = Promise.race([done, gaveUp]);
    }
    // Requests that arrive during a check wait for it too.
    await waiting;
    next();
  };
}
