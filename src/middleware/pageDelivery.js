/**
 * How pages and public files are sent: compressed, and without the templates'
 * indentation.
 */
import { readFileSync } from 'node:fs';
import express from 'express';
import compression from 'compression';
import ejs from 'ejs';

/**
 * Sets up the view engine, compression and the public directory. Compression is
 * mounted first: anything mounted before it is sent uncompressed.
 *
 * Templates are read without the spaces and tabs at either end of each line.
 * The full grid was mostly indentation, which the server compressed and each
 * phone parsed. Line breaks all stay, so error line numbers match the file. A
 * template with a <pre>, <textarea> or multi-line string that needs its
 * indentation has to build it in code.
 */
export function mountPageDelivery(app, publicDir = 'public') {
  ejs.fileLoader = (file) =>
    readFileSync(file, 'utf8').replace(/^[ \t]+|[ \t]+$/gm, '');
  app.engine('ejs', ejs.renderFile);
  app.set('view engine', 'ejs');
  app.use(
    compression({
      level: 9, // Compression level (0-9, 9 being highest)
      threshold: 0, // Compress all responses
    }),
  );
  app.use(express.static(publicDir));
}
