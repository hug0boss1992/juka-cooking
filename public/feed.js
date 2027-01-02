const tabs = [...document.querySelectorAll('[role="tab"]')];
const instagramPost = /^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/([\w-]+)\/?(?:[?#].*)?$/;
const tiktokPost = /^https:\/\/www\.tiktok\.com\/@juka\.cooking\/video\/(\d+)\/?$/i;
const instagramImage = /^feed\/[a-f0-9]{24}\.webp$/;
const tiktokImage = /^tiktok\/\d+\.webp$/;

function selectTab(selected) {
  for (const tab of tabs) {
    const active = tab === selected;
    tab.tabIndex = active ? 0 : -1;
    tab.setAttribute('aria-selected', active);
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
  }
}

for (const [index, tab] of tabs.entries()) {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', (event) => {
    const next = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    selectTab(tabs[next]);
    tabs[next].focus();
  });
}
document.querySelector('.feed-tabs').hidden = false;

async function loadPosts(file, key = 'posts') {
  try {
    const response = await fetch(file, { mode: 'same-origin', redirect: 'error', cache: 'no-cache' });
    if (!response.ok) return [];
    const posts = (await response.json())[key];
    return Array.isArray(posts) ? posts : [];
  } catch {
    return [];
  }
}

function renderPosts(panelId, posts, label, offset = 0) {
  const panel = document.getElementById(panelId);
  const grid = panel.querySelector('.feed-grid');
  const empty = panel.querySelector('.feed-empty');

  function updateVisibility() {
    grid.hidden = grid.childElementCount === 0;
    empty.hidden = !grid.hidden;
  }

  let firstLink;
  for (const [index, post] of posts.entries()) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    const cover = document.createElement('div');
    const image = document.createElement('img');
    const title = document.createElement('h3');
    // Gibt es eine Rezeptseite zum Beitrag, führt die Kachel dorthin; das Video ist dort verlinkt.
    link.href = post.recipe || post.permalink;
    cover.className = 'feed-cover';
    title.className = 'feed-title';
    title.textContent = post.titleOverride || post.title || `${label} ${offset + index + 1}`;
    image.src = post.image;
    image.alt = post.alt && post.alt !== title.textContent ? post.alt : '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => {
      item.remove();
      updateVisibility();
    }, { once: true });
    cover.append(image);
    if (post.ad === true) {
      const badge = document.createElement('span');
      badge.className = 'ad';
      badge.textContent = 'Anzeige';
      cover.append(badge);
    }
    if (post.recipe) {
      const badge = document.createElement('span');
      badge.className = 'feed-recipe';
      badge.textContent = 'Mit Rezept';
      cover.append(badge);
    }
    link.append(cover, title);
    item.append(link);
    item.className = 'feed-item';
    item.style.setProperty('--delay', `${Math.min(index, 11) * 45}ms`);
    grid.append(item);
    firstLink ??= link;
  }

  updateVisibility();
  return firstLink;
}

function mixedTikTokPosts(posts) {
  const seen = new Set();
  const candidates = [];

  for (const post of posts) {
    const video = tiktokPost.exec(post?.permalink);
    if (!video || seen.has(video[1]) || !tiktokImage.test(post.image)) continue;

    seen.add(video[1]);
    candidates.push(post);
  }

  // Draw up to six videos from the pool without replacement.
  const selection = [];
  while (candidates.length && selection.length < 6) {
    const index = Math.floor(Math.random() * candidates.length);
    selection.push(candidates.splice(index, 1)[0]);
  }
  return selection;
}

// Instagram-Kürzel → Rezeptseite. Fehlt die Liste, führen alle Kacheln wie bisher zu Instagram.
function recipePages(recipes) {
  const pages = new Map();
  for (const recipe of recipes) {
    if (!/^[\w-]+$/.test(recipe?.slug) || !Array.isArray(recipe.links)) continue;
    for (const link of recipe.links) {
      const code = instagramPost.exec(link)?.[1];
      if (code && !pages.has(code)) pages.set(code, `rezepte/${recipe.slug}.html`);
    }
  }
  return pages;
}

Promise.all([loadPosts('./feed.json'), loadPosts('./rezepte/rezepte.json', 'recipes')]).then(([posts, recipes]) => {
  const pages = recipePages(recipes);
  const archive = posts.filter((post) => instagramPost.test(post?.permalink) && instagramImage.test(post.image))
    .map((post) => ({ ...post, recipe: pages.get(instagramPost.exec(post.permalink)[1]) }));
  const more = document.querySelector('.feed-more');
  const pageSize = 12;
  // Load the next pages automatically while scrolling until the whole archive is shown.
  // The button stays as a fallback for browsers without IntersectionObserver.
  let offset = 0;

  function showNextPosts() {
    const batch = archive.slice(offset, offset + pageSize);
    const firstLink = renderPosts('instagram-panel', batch, 'Instagram-Beitrag', offset);
    offset += batch.length;
    const remaining = archive.length - offset;
    more.hidden = remaining <= 0;
    more.textContent = `Weitere Beiträge (${remaining})`;
    return firstLink;
  }

  showNextPosts();
  more.addEventListener('click', () => showNextPosts()?.focus());

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      if (more.hidden) {
        observer.disconnect();
        return;
      }
      showNextPosts();
      // Re-check after the layout changes, in case the button is still within reach.
      observer.unobserve(more);
      requestAnimationFrame(() => { if (!more.hidden) observer.observe(more); });
    }, { rootMargin: '0px 0px 600px 0px' });
    observer.observe(more);
  }
});

loadPosts('./tiktok.json').then((posts) => {
  renderPosts('tiktok-panel', mixedTikTokPosts(posts), 'TikTok-Video');
});
