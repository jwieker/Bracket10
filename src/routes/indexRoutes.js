import express from 'express';
import { index } from '../controllers/indexController.js';
import { privacy } from '../controllers/privacyController.js';
import { terms } from '../controllers/termsController.js';
import { scoring } from '../controllers/scoringController.js';
import {
  printableBracket,
  securityTxt,
  securityPolicy,
} from '../controllers/linksController.js';

const router = express.Router();

router.get('/', index); //view the home page
router.get('/privacy', privacy);
router.get('/terms', terms);
router.get('/scoring', scoring); //view the scoring explainer page
router.get('/printable-bracket', printableBracket);
router.get('/.well-known/security.txt', securityTxt);
router.get('/SECURITY.md', securityPolicy);

export default router;
