import { mount, icon } from './ui/studio.js';
import { mountRadio } from './ui/commute-radio.js';
import { catalog } from './data/catalog.js';
import { trackStudy, practice } from './utils/study-state.js';
const path = location.pathname.split('/').pop();
const hub = path === 'vocabulary.html';
const guide = ['guide.html', 'downloads.html'].includes(path);
mount(hub ? 'vocabulary' : guide ? 'index' : null);
document.body.classList.add('practice');
if (hub) {
  catalog()
    .then((all) => mountRadio(all))
    .catch(() => {});
}
if (!hub && !guide) {
  trackStudy(() => false);
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, practice);
}

for (const node of document.querySelectorAll('[data-icon]')) {
  const large = node.closest('.start-icon,.summary-icon,.completion-icon,.function-icon');
  node.outerHTML = icon(node.dataset.icon, large ? 32 : 17);
}
