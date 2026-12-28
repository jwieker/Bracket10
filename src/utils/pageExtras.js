import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const publicDir = fileURLToPath(new URL('../../public/', import.meta.url));

/**
 * The stylesheets and scripts under public/private/<page>/, as URLs for that
 * page to load. The folder is optional: the public copy of the code has none.
 */
export function pageExtras(page, root = publicDir) {
  let names = [];
  try {
    names = readdirSync(`${root}private/${page}`).sort();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const urls = (ext) =>
    names
      .filter((name) => name.endsWith(ext))
      .map((name) => `/private/${page}/${name}`);
  return { styles: urls('.css'), scripts: urls('.js') };
}
