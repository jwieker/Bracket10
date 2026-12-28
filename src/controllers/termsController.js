import { controllerWrapper } from '../utils/controllerUtils.js';

const terms = controllerWrapper(async (req, res) => {
  res.render('terms');
}, 'terms');

export { terms };
