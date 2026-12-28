/**
 * One shared document of change counters, `year_<year>` or `all`. Every write
 * to live data counts one up, and web instances compare them
 * (middleware/freshData.js) to know what to drop from their own cache.
 */
import { FieldValue } from '@google-cloud/firestore';
import { db } from '../config/firestore.js';
import Logger from '../utils/logger.js';

const versionsDoc = () => db.collection('cacheVersions').doc('current');

export class CacheVersionRepository {
  async getVersions() {
    Logger.debug('DB CALL: H.CacheVersionRepository.getVersions');
    const doc = await versionsDoc().get();
    return doc.exists ? doc.data() : {};
  }

  /**
   * Tells every instance that a year's data, or with 'all' everything, changed.
   * Returns false, without throwing, when they could not be told.
   */
  async publish(year) {
    const field = year === 'all' ? 'all' : `year_${Number(year)}`;
    try {
      await versionsDoc().set(
        { [field]: FieldValue.increment(1) },
        { merge: true },
      );
      return true;
    } catch (error) {
      // The write itself succeeded; other instances catch up when the TTL ends.
      Logger.warn(`Could not publish a ${field} change: ${error.message}`);
      return false;
    }
  }
}

export const cacheVersionRepository = new CacheVersionRepository();
