import fs from 'fs';
import path from 'path';
import vm from 'vm';

// frontend/item-photo.js: the photo (and the tile shown instead of a missing or broken one) that
// the Closet page and the wear history share. It runs here with a small stand-in document.
const frontendDir = path.resolve(__dirname, '../../../../frontend');
const read = (name: string) => fs.readFileSync(path.join(frontendDir, name), 'utf8');

function fakeElement(tag: string) {
  const listeners: Record<string, () => void> = {};
  const element: Record<string, any> = {
    tag,
    attributes: {} as Record<string, string>,
    children: [] as any[],
    listeners,
    setAttribute: (name: string, value: string) => void (element.attributes[name] = value),
    appendChild: (child: any) => void element.children.push(child),
    addEventListener: (type: string, handler: () => void) => void (listeners[type] = handler),
  };
  return element;
}

function loadPhoto() {
  const sandbox: Record<string, any> = {
    URL,
    document: { createElement: fakeElement, createElementNS: (_ns: string, tag: string) => fakeElement(tag) },
  };
  sandbox.window = sandbox;
  vm.runInNewContext(read('items-logic.js'), sandbox);
  vm.runInNewContext(read('item-photo.js'), sandbox);
  return sandbox.ItemPhoto;
}

describe('ItemPhoto.image', () => {
  const photo = loadPhoto();

  it('makes an image for an https link, with the DOM src property and no referrer', () => {
    const image = photo.image({ url: 'https://x.test/a.png', alt: 'Tee', onBroken: () => {} });

    expect(image.tag).toBe('img');
    expect(image.src).toBe('https://x.test/a.png');
    expect(image.alt).toBe('Tee');
    expect(image.referrerPolicy).toBe('no-referrer');
    expect(image.loading).toBeUndefined();
  });

  it('loads lazily when asked to', () => {
    expect(photo.image({ url: 'https://x.test/a.png', lazy: true, onBroken: () => {} }).loading).toBe('lazy');
  });

  it.each([undefined, '', 'http://x.test/a.png', 'javascript:alert(1)', 'data:image/png;base64,AA', 'nonsense'])(
    'makes no image for %p',
    (url) => {
      expect(photo.image({ url, onBroken: () => {} })).toBeNull();
    }
  );

  it('reports a photo that fails, or "loads" with no pixels, and only those', () => {
    const broken: unknown[] = [];
    const make = () => photo.image({ url: 'https://x.test/a.png', onBroken: (node: unknown) => broken.push(node) });

    const failing = make();
    failing.listeners.error();
    const empty = make();
    empty.naturalWidth = 0;
    empty.listeners.load();
    const fine = make();
    fine.naturalWidth = 200;
    fine.listeners.load();

    expect(broken).toEqual([failing, empty]);
  });
});

describe('ItemPhoto.tile', () => {
  const photo = loadPhoto();
  const paths = (category: string) =>
    photo.tile(category, 'x').children[0].children.map((node: any) => node.attributes.d);

  it('is an icon tile hidden from screen readers, with the class it is given', () => {
    const tile = photo.tile('Tops', 'item-photo');

    expect(tile.className).toBe('item-photo');
    expect(tile.attributes['aria-hidden']).toBe('true');
    expect(tile.children[0].tag).toBe('svg');
  });

  it('draws the category icon in any letter case, and a hanger for an unknown category', () => {
    expect(paths(' tops ')).toEqual(paths('Tops'));
    expect(paths('Tops')).not.toEqual(paths('Shoes'));
    expect(paths('hoodie')).toEqual(paths(''));
  });
});

describe('ItemPhoto is shared, not copied', () => {
  it.each(['items.html', 'wear-log.html'])('%s loads items-logic.js, then item-photo.js, before its page script', (page) => {
    const html = read(page);
    const logic = html.indexOf('<script src="items-logic.js"></script>');
    const photo = html.indexOf('<script src="item-photo.js"></script>');
    expect(logic).toBeGreaterThan(-1);
    expect(photo).toBeGreaterThan(logic);
    expect(photo).toBeLessThan(html.indexOf(page === 'items.html' ? 'src="items.js"' : 'src="wear-log.js"'));
  });

  it.each(['items.js', 'wear-log.js'])('%s uses the helper and has no icon table or broken-photo check of its own', (file) => {
    const js = read(file);
    expect(js).toContain('ItemPhoto.image(');
    expect(js).toContain('ItemPhoto.tile(');
    expect(js).not.toMatch(/CATEGORY_ICONS|const HANGER = \[/);
  });
});
