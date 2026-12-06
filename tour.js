/*
 * Atlas of Disasters - tour.js
 * Made by Samartha S
 *
 * First-visit walkthrough. Each step dims the page, highlights one element
 * (found through its data-tour attribute in index.html) and shows a caption.
 */
(function () {
  // Remembers that the visitor has already seen the tour.
  const STORAGE_KEY = 'atlas-tour-complete';

  // A step with no target is shown in the middle of the screen.
  const STEPS = [
    {
      title: 'Welcome to Atlas of Disasters',
      text: 'This short guide points out the main parts of the page. It takes about a minute, and you can reopen it at any time from the Guide button.'
    },
    {
      target: 'stats',
      title: 'Summary counts',
      text: 'These totals describe the events currently on the map. They update as you change the filters.'
    },
    {
      target: 'category',
      title: 'Filter by category',
      text: 'Show only one type of event, such as wildfires, storms, volcanoes or floods.'
    },
    {
      target: 'magnitude',
      title: 'Minimum magnitude',
      text: 'Hide smaller earthquakes by raising the minimum. This setting applies to earthquakes only.'
    },
    {
      target: 'sources',
      title: 'Data sources',
      text: 'Turn the USGS earthquake data or the NASA natural event data on or off.'
    },
    {
      target: 'list',
      title: 'Recent events',
      text: 'Events are listed newest first. Select one to zoom to it on the map and open its details.'
    },
    {
      target: 'map',
      title: 'The map',
      text: 'Drag to pan and scroll to zoom. Select a marker for details and a link to the source record. Numbered circles group nearby events; select one to expand it.'
    },
    {
      target: 'legend',
      title: 'Legend',
      text: 'Colours show the type of event. Earthquake markers grow with magnitude.'
    },
    {
      target: 'header',
      title: 'Refresh and status',
      text: 'Reload the latest data whenever you like. The status shows whether both data sources loaded successfully.'
    }
  ];

  let index = 0;
  let active = false;
  let root, spotlight, card, titleEl, textEl, counterEl, backBtn, nextBtn, skipBtn, returnFocus;

  // Creates the overlay once, the first time the tour starts.
  function build() {
    root = document.createElement('div');
    root.className = 'tour';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'tour-title');
    root.innerHTML =
      '<div class="tour-spotlight"></div>' +
      '<div class="tour-card" tabindex="-1">' +
        '<div class="tour-counter"></div>' +
        '<h2 class="tour-title" id="tour-title"></h2>' +
        '<p class="tour-text"></p>' +
        '<div class="tour-actions">' +
          '<button type="button" class="tour-skip">Skip</button>' +
          '<span class="tour-spacer"></span>' +
          '<button type="button" class="btn tour-back">Back</button>' +
          '<button type="button" class="btn tour-next">Next</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(root);
    spotlight = root.querySelector('.tour-spotlight');
    card = root.querySelector('.tour-card');
    titleEl = root.querySelector('.tour-title');
    textEl = root.querySelector('.tour-text');
    counterEl = root.querySelector('.tour-counter');
    backBtn = root.querySelector('.tour-back');
    nextBtn = root.querySelector('.tour-next');
    skipBtn = root.querySelector('.tour-skip');

    backBtn.addEventListener('click', () => go(index - 1));
    nextBtn.addEventListener('click', () => (index === STEPS.length - 1 ? finish() : go(index + 1)));
    skipBtn.addEventListener('click', finish);
  }

  // localStorage can be blocked (private browsing, strict settings), so
  // both helpers swallow errors and the tour still works.
  function remember() {
    try { localStorage.setItem(STORAGE_KEY, '1'); } catch (e) { /* storage unavailable */ }
  }
  function hasSeen() {
    try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch (e) { return false; }
  }

  function targetFor(step) {
    return step.target ? document.querySelector(`[data-tour="${step.target}"]`) : null;
  }

  // Show a given step.
  function go(next) {
    index = Math.max(0, Math.min(STEPS.length - 1, next));
    const step = STEPS[index];
    const el = targetFor(step);

    titleEl.textContent = step.title;
    textEl.textContent = step.text;
    counterEl.textContent = `Step ${index + 1} of ${STEPS.length}`;
    backBtn.style.visibility = index === 0 ? 'hidden' : 'visible';
    nextBtn.textContent = index === 0 ? 'Start tour' : index === STEPS.length - 1 ? 'Finish' : 'Next';
    skipBtn.style.visibility = index === STEPS.length - 1 ? 'hidden' : 'visible';

    if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // Wait a frame so scrolling has settled before measuring.
    requestAnimationFrame(() => requestAnimationFrame(() => position(el)));
    nextBtn.focus({ preventScroll: true });
  }

  // Moves the spotlight over the target and places the caption card next to it.
  function position(el) {
    if (!active) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 14;
    const margin = 12;

    if (!el) {
      spotlight.classList.add('is-hidden');
      card.style.left = '50%';
      card.style.top = '50%';
      card.style.transform = 'translate(-50%, -50%)';
      return;
    }

    const pad = 6;
    const r = el.getBoundingClientRect();
    const box = {
      left: Math.max(4, r.left - pad),
      top: Math.max(4, r.top - pad),
      right: Math.min(vw - 4, r.right + pad),
      bottom: Math.min(vh - 4, r.bottom + pad)
    };
    spotlight.classList.remove('is-hidden');
    spotlight.style.left = box.left + 'px';
    spotlight.style.top = box.top + 'px';
    spotlight.style.width = box.right - box.left + 'px';
    spotlight.style.height = box.bottom - box.top + 'px';

    card.style.transform = 'none';

    // Narrow screens have no room beside the target.
    if (vw <= 760) {
      // Small screens: dock the card to whichever edge is further from the target.
      card.style.left = margin + 'px';
      card.style.width = vw - margin * 2 + 'px';
      const spaceBelow = vh - box.bottom;
      const spaceAbove = box.top;
      const h = card.offsetHeight;
      const top = spaceBelow >= spaceAbove
        ? Math.min(box.bottom + gap, vh - h - margin)
        : Math.max(margin, box.top - h - gap);
      card.style.top = top + 'px';
      return;
    }

    card.style.width = '';
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    let left, top;

    // Try right, left, below, then above. Fall back to inside the target
    // for big ones like the map.
    if (vw - box.right >= cw + gap + margin) {            // right of target
      left = box.right + gap;
      top = box.top;
    } else if (box.left >= cw + gap + margin) {           // left of target
      left = box.left - cw - gap;
      top = box.top;
    } else if (vh - box.bottom >= ch + gap + margin) {    // below target
      left = box.left;
      top = box.bottom + gap;
    } else if (box.top >= ch + gap + margin) {            // above target
      left = box.left;
      top = box.top - ch - gap;
    } else {                                              // inside large targets (e.g. the map)
      left = box.left + 24;
      top = box.top + 24;
    }
    left = Math.max(margin, Math.min(left, vw - cw - margin));
    top = Math.max(margin, Math.min(top, vh - ch - margin));
    card.style.left = left + 'px';
    card.style.top = top + 'px';
  }

  // Keyboard support: Esc closes, arrows move, Tab stays inside the card.
  function onKey(e) {
    if (!active) return;
    if (e.key === 'Escape') { e.preventDefault(); finish(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); nextBtn.click(); }
    else if (e.key === 'ArrowLeft' && index > 0) { e.preventDefault(); go(index - 1); }
    else if (e.key === 'Tab') {
      const focusable = [skipBtn, backBtn, nextBtn].filter((b) => b.style.visibility !== 'hidden');
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  function onResize() {
    if (active) position(targetFor(STEPS[index]));
  }

  function start() {
    if (active) return;
    if (!root) build();
    returnFocus = document.activeElement;
    active = true;
    root.classList.add('is-open');
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    go(0);
  }

  // Used for both Finish and Skip.
  function finish() {
    active = false;
    remember();
    root.classList.remove('is-open');
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    if (returnFocus && returnFocus.focus) returnFocus.focus({ preventScroll: true });
  }

  document.getElementById('guide-button').addEventListener('click', start);

  window.AtlasTour = {
    start: start,
    autoStart: function () { if (!hasSeen()) setTimeout(start, 400); }
  };
})();
