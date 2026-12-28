// A fresh Firestore emulator has no schools, regions or conferences, which the
// live suites read but never create. This loads the repo's sample copies.
// It does nothing against a real database: those collections are shared by
// every year and must never be written by a test.
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../../src/config/firestore.js';

export async function seedEmulatorReferenceData() {
  // With this set, the Firestore client can only reach the emulator.
  if (!process.env.FIRESTORE_EMULATOR_HOST) return;

  for (const name of ['school', 'regionID', 'conferences']) {
    const docs = fs
      .readFileSync(path.join(process.cwd(), `data/seed/${name}.json`), 'utf8')
      .split('\n')
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line));
    await Promise.all(
      docs.map(({ _id, ...data }) =>
        db.collection(name).doc(String(_id)).set(data),
      ),
    );
  }
}
