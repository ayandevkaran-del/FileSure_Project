// Starts the page, loads the file and moves between the story and the messages.
import { readFile, clean } from './clean.js';
import { buildStory } from './story.js';
import { showStory, showMessage, showLoading } from './view.js';
import { EXAMPLES } from './examples.js';

const SOURCE = 'data/filings.json';
const MAX_BYTES = 5 * 1024 * 1024;

const actions = { openFile, openExample, goHome: () => loadDefault(true) };

function open(text, { own = false, focus = false } = {}) {
  const file = readFile(text);
  if (!file.ok) return showMessage(file, actions, { focus });
  try { showStory(buildStory(clean(file.data)), actions, { own, focus }); }
  catch (error) {
    console.error(error);
    showMessage({ title: 'We could not build a story from this file', help: 'Something in it is not in a form we expected. Nothing has been changed or sent anywhere.' }, actions, { focus });
  }
}

async function openFile(file) {
  if (!file) return;
  if (file.size > MAX_BYTES) return showMessage({ title: 'This file is too large to open here', help: 'The limit is 5 MB. A normal filings file is much smaller than that, so check that you picked the right one.' }, actions, { focus: true });
  open(await file.text(), { own: true, focus: true });
}

function openExample(name) { open(EXAMPLES[name](), { own: true, focus: true }); }

async function loadDefault(focus = false) {
  showLoading();
  try {
    const reply = await fetch(SOURCE);
    if (!reply.ok) throw new Error(`Status ${reply.status}`);
    open(await reply.text(), { focus });
  } catch (error) {
    console.error(error);
    showMessage({ title: 'The filings did not load', help: 'Check your internet connection, then try again.', retry: true }, actions, { focus });
  }
}

loadDefault();
