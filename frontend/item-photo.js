// An item's photo, and the icon tile shown instead when there is none or it is broken. Shared by
// the Closet page and the wear history. Load it after items-logic.js (for safePhotoUrl).
// Photo links come from users: only https ones are used, and only through the DOM src property.
(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function icon(paths) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

  // Simple line icons. The T-shirt, trousers, dress, jacket, shoe and watch are the original six.
  const HANGER = [
    'M12 7a2.5 2.5 0 1 0-2.5-2.5',
    'M12 7v3',
    'M12 10L3 17.5a1 1 0 0 0 .6 1.8h16.8a1 1 0 0 0 .6-1.8L12 10z',
  ];
  const WATCH = [
    'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
    'M12 9.5V12l1.5 1.5',
    'M9 7l.7-4h4.6l.7 4',
    'M9 17l.7 4h4.6l.7-4',
  ];
  const ICONS = {
    tshirt: [
      'M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z',
    ],
    // Long sleeves, a hood at the neck, a kangaroo pocket and two drawstrings.
    hoodie: [
      'M8 5L3.5 7.5 2.5 18l3 .5.5-7.5V21h12V11l.5 7.5 3-.5-1-10.5L16 5',
      'M8 5c0-2.5 1.7-4 4-4s4 1.5 4 4',
      'M9.5 5c.5 2 1.5 3 2.5 3s2-1 2.5-3',
      'M10.5 8.5v3.5',
      'M13.5 8.5v3.5',
      'M7 21l1.5-5.5h7L17 21',
    ],
    // A buckle with a prong, and the strap on both sides with holes.
    belt: [
      'M8.5 6.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1z',
      'M8.5 9.5H3a1 1 0 0 0-1 1v3a1 1 0 0 0 1 1h5.5',
      'M15.5 9.5H21a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-5.5',
      'M11 12h5',
      'M18.5 12h.01',
      'M20.25 12h.01',
    ],
    bottoms: ['M7 3h10l2 18h-5.5L12 9l-1.5 12H5z', 'M7.4 7h9.2'],
    dresses: ['M9 2l1.5 5L8 11l-4 11h16l-4-11-2.5-4L15 2', 'M8 11h8'],
    jackets: ['M9 3 4 5 2 16l4 1v4h12v-4l4-1-2-11-5-2-3 4z', 'M12 7v14', 'M8.5 14.5h1.5', 'M14 14.5h1.5'],
    shoes: ['M2 16v-4l6-1 3-4 3 3h4a4 4 0 0 1 4 4v2z', 'M2 19h20'],
    watch: WATCH,
    accessories: WATCH,
    hanger: HANGER,
  };

  // Words in an item's name that say what it is. A whole word, so "Beltane" is not a belt.
  const NAME_KEYWORDS = [
    ['hoodie', ['hoodie', 'hoodies', 'hoody', 'sweatshirt', 'sweatshirts', 'pullover', 'pullovers']],
    ['belt', ['belt', 'belts']],
    ['tshirt', ['tshirt', 'tshirts', 'tee', 'tees', 'shirt', 'shirts']],
    ['watch', ['watch', 'watches']],
  ];
  // The fixed categories, in singular and plural, and the older spellings.
  const CATEGORY_KEYS = {
    top: 'tshirt', tops: 'tshirt',
    bottom: 'bottoms', bottoms: 'bottoms',
    dress: 'dresses', dresses: 'dresses',
    jacket: 'jackets', jackets: 'jackets',
    shoe: 'shoes', shoes: 'shoes',
    accessory: 'accessories', accessories: 'accessories',
  };

  // Which icon an item gets: a keyword in its name first, then its category, else the hanger.
  function iconKey({ category, name } = {}) {
    const words = String(name || '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
    // "T-shirt" splits into "t" and "shirt"; the second word still says T-shirt.
    for (const [key, list] of NAME_KEYWORDS) {
      if (words.some((word) => list.includes(word))) return key;
    }
    return CATEGORY_KEYS[String(category || '').trim().toLowerCase()] || 'hanger';
  }

  // Returns an <img>, or null when the link cannot be used. onBroken(image) is called when the
  // photo fails, or "loads" with no pixels (some hosts answer with something that is not a picture).
  function image({ url, alt, className, lazy, onBroken }) {
    const safe = window.ItemsLogic.safePhotoUrl(url);
    if (!safe) return null;
    const image = document.createElement('img');
    if (className) image.className = className;
    image.alt = alt || '';
    if (lazy) image.loading = 'lazy'; // set before src, or the browser starts loading at once
    image.referrerPolicy = 'no-referrer'; // many image hosts refuse requests that carry another site as referrer
    const broken = () => onBroken(image);
    image.addEventListener('error', broken);
    image.addEventListener('load', () => {
      if (image.naturalWidth === 0) broken();
    });
    image.src = safe;
    return image;
  }

  // The tinted tile with the item's icon. The item's name is always shown next to it; it is optional
  // here and only helps choose the icon (a hoodie or a belt).
  function tile(category, className, name) {
    const box = document.createElement('div');
    box.className = className;
    box.setAttribute('aria-hidden', 'true');
    box.appendChild(icon(ICONS[iconKey({ category, name })]));
    return box;
  }

  window.ItemPhoto = { icon, HANGER, iconKey, image, tile };
})();
