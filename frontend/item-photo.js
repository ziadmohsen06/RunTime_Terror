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

  // One simple line icon per category; a hanger for any other category.
  const HANGER = [
    'M12 7a2.5 2.5 0 1 0-2.5-2.5',
    'M12 7v3',
    'M12 10L3 17.5a1 1 0 0 0 .6 1.8h16.8a1 1 0 0 0 .6-1.8L12 10z',
  ];
  const CATEGORY_ICONS = {
    tops: [
      'M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z',
    ],
    bottoms: ['M7 3h10l2 18h-5.5L12 9l-1.5 12H5z', 'M7.4 7h9.2'],
    dresses: ['M9 2l1.5 5L8 11l-4 11h16l-4-11-2.5-4L15 2', 'M8 11h8'],
    jackets: ['M9 3 4 5 2 16l4 1v4h12v-4l4-1-2-11-5-2-3 4z', 'M12 7v14', 'M8.5 14.5h1.5', 'M14 14.5h1.5'],
    shoes: ['M2 16v-4l6-1 3-4 3 3h4a4 4 0 0 1 4 4v2z', 'M2 19h20'],
    accessories: [
      'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
      'M12 9.5V12l1.5 1.5',
      'M9 7l.7-4h4.6l.7 4',
      'M9 17l.7 4h4.6l.7-4',
    ],
  };
  const categoryIcon = (category) => CATEGORY_ICONS[String(category || '').trim().toLowerCase()] || HANGER;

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

  // The tinted tile with the category icon. The item's name is always shown next to it.
  function tile(category, className) {
    const box = document.createElement('div');
    box.className = className;
    box.setAttribute('aria-hidden', 'true');
    box.appendChild(icon(categoryIcon(category)));
    return box;
  }

  window.ItemPhoto = { icon, HANGER, image, tile };
})();
