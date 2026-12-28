import { randomInt } from 'node:crypto';
import { viewRepository } from '../repositories/index.js';

// No 0/o, 1/i/l: a code may be read aloud or retyped.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const CODE_LENGTH = 8;
const CODE_RE = new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`);

const newCode = () =>
  Array.from(
    { length: CODE_LENGTH },
    () => ALPHABET[randomInt(ALPHABET.length)],
  ).join('');

/** The group name behind a link code, or null. */
export async function findGroupByCode(code) {
  if (typeof code !== 'string') return null;
  // Someone retyping a code may capitalize it.
  const normalized = code.toLowerCase();
  if (!CODE_RE.test(normalized)) return null;
  return viewRepository.findGroupNameByCode(normalized);
}

/**
 * Every group with its link code. A group without one gets it here, so groups
 * that predate links need no migration.
 */
export async function listGroupCodes() {
  return viewRepository.listGroupCodes(newCode);
}

/** One group's link code, created if it has none; null for an unknown group. */
export async function getGroupCode(groupName) {
  return viewRepository.ensureGroupCode(groupName, newCode);
}
