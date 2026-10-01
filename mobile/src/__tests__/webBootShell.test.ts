import fs from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';

/**
 * The page that shows when the app cannot.
 *
 * A web build is one `<script>`, and every way that script can fail used to
 * end in the same picture: a white rectangle, with the reason in a console
 * panel nobody had open. The sharpest version is the bundler answering with a
 * 500 — the body is Metro's error as JSON, so the browser refuses to run it
 * for the MIME type and reports neither the status nor the cause anywhere a
 * person would look.
 *
 * `public/index.html` is a plain file with no build step and no imports, so
 * nothing else in this suite can cover it. It is loaded here and run in a real
 * DOM, because the whole of what it is for happens at page load — which is
 * exactly the moment nothing else in the app is alive to be asked.
 */

const TEMPLATE = path.join(__dirname, '..', '..', 'public', 'index.html');

/**
 * The shell, in a DOM that will actually run its script.
 *
 * Closed after each case: the shell arms a long timer to report a build that
 * never finishes, and a window left open holds it — along with the test run.
 */
const windows: JSDOM[] = [];
afterEach(() => {
  while (windows.length) windows.pop()!.window.close();
});

const boot = () => {
  const dom = new JSDOM(fs.readFileSync(TEMPLATE, 'utf8'), {
    runScripts: 'dangerously',
    url: 'http://localhost:8081/',
  });
  windows.push(dom);
  return { dom, doc: dom.window.document };
};

/** The app drawing its first thing, which is the signal the shell waits on. */
const appRenders = async (dom: JSDOM) => {
  const root = dom.window.document.getElementById('root')!;
  root.appendChild(dom.window.document.createElement('div'));
  // A MutationObserver delivers on the microtask queue, not synchronously.
  await new Promise((resolve) => setTimeout(resolve, 0));
};

/** The bundle failing to load, as the browser reports it. */
const bundleFails = (dom: JSDOM, src: string) => {
  const script = dom.window.document.createElement('script');
  script.setAttribute('src', src);
  dom.window.document.body.appendChild(script);
  // Dispatched on the script rather than on the window: `error` does not
  // bubble, so the shell's listener has to be a capturing one, and this is the
  // only way to find out whether it is.
  script.dispatchEvent(new dom.window.Event('error', { cancelable: true }));
};

describe('the shell the web app boots into', () => {
  it('keeps Expo’s own template contract', () => {
    const html = fs.readFileSync(TEMPLATE, 'utf8');

    // Substituted by `createTemplateHtmlAsync`, one occurrence each.
    expect(html.split('%WEB_TITLE%')).toHaveLength(2);
    expect(html.split('%LANG_ISO_CODE%')).toHaveLength(2);
    expect(html).toContain('<div id="root"></div>');

    // The stylesheet links and the bundle script are injected by replacing the
    // FIRST closing head and body tags in the file. One written earlier — in a
    // comment, say — swallows the bundle script into inert prose, and the page
    // comes up blank: the exact failure this file exists to prevent, caused by
    // the file itself.
    expect(html.indexOf('</head>')).toBe(html.lastIndexOf('</head>'));
    expect(html.indexOf('</body>')).toBe(html.lastIndexOf('</body>'));
  });

  it('keeps the page no wider than the phone, so a popup cannot run off it', () => {
    const { dom, doc } = boot();

    // Anything wider than the screen and mobile Chrome widens the layout
    // viewport to fit it; every popup is a fixed Modal sized against that, so
    // the entry sheet ran off the right edge with its Save row below the fold.
    // `body { overflow: hidden }` does not prevent it — clipping the root does.
    expect(dom.window.getComputedStyle(doc.getElementById('root')!).overflowX).toBe('clip');
  });

  it('says it is starting rather than showing nothing', () => {
    const { doc } = boot();

    const panel = doc.getElementById('boot')!;
    expect(panel).not.toBeNull();
    expect(panel.hidden).toBe(false);
    expect(doc.getElementById('boot-title')!.textContent).toMatch(/Starting/);
  });

  it('gets out of the way the moment the app draws anything', async () => {
    const { dom, doc } = boot();

    await appRenders(dom);

    // Removed rather than hidden: it covers the whole page, and a fixed
    // overlay left in the document is one CSS mistake from being the ceiling.
    expect(doc.getElementById('boot')).toBeNull();
  });

  it('reports a bundle that never loaded, instead of a white page', () => {
    const { dom, doc } = boot();

    bundleFails(dom, 'http://localhost:8081/index.ts.bundle?platform=web');

    expect(doc.getElementById('boot')).not.toBeNull();
    expect(doc.getElementById('boot-title')!.textContent).toMatch(/could not be loaded/i);
    expect(doc.getElementById('boot-detail')!.hidden).toBe(false);
    expect(doc.getElementById('boot-detail-text')!.textContent).toContain('index.ts.bundle');
    // Something to do about it, on the page rather than in a devtools tab.
    expect(doc.getElementById('boot-retry')!.hidden).toBe(false);
  });

  it('still reports it where there is no fetch to ask the bundler with', () => {
    const { dom, doc } = boot();
    // The reach for the bundler's own message runs inside the handler for a
    // page that is already failing. If it throws, the message that was on
    // screen goes with it — and the reader is back to a blank page.
    // @ts-expect-error — removing it is the point.
    delete dom.window.fetch;

    bundleFails(dom, 'http://localhost:8081/index.ts.bundle?platform=web');

    expect(doc.getElementById('boot-title')!.textContent).toMatch(/could not be loaded/i);
    expect(doc.getElementById('boot-detail-text')!.textContent).toContain('index.ts.bundle');
  });

  it('puts the bundler’s own reason on the page', async () => {
    const { dom, doc } = boot();
    // What Metro answers a bundle it cannot build with: a 500 whose body is
    // the error, as JSON — which is why the browser drops it unread.
    dom.window.fetch = (() =>
      Promise.resolve({
        status: 500,
        statusText: 'Internal Server Error',
        text: () =>
          Promise.resolve(
            JSON.stringify({
              type: 'InternalError',
              message: "Metro has encountered an error: Cannot read properties of undefined (reading 'get')",
            }),
          ),
      })) as unknown as typeof fetch;

    bundleFails(dom, 'http://localhost:8081/index.ts.bundle?platform=web');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(doc.getElementById('boot-title')!.textContent).toMatch(/bundler could not build/i);
    const shown = doc.getElementById('boot-detail-text')!.textContent ?? '';
    expect(shown).toContain('500 Internal Server Error');
    expect(shown).toContain('Metro has encountered an error');
  });

  it('reports a bundle that loaded and then threw', () => {
    const { dom, doc } = boot();

    // A syntax error, or anything that blows up before the first render. The
    // script arrived, so nothing is wrong with the network — and the page was
    // still white.
    dom.window.dispatchEvent(
      new dom.window.ErrorEvent('error', {
        message: 'Unexpected token )',
        filename: 'http://localhost:8081/index.ts.bundle',
        lineno: 4211,
      }),
    );

    expect(doc.getElementById('boot-title')!.textContent).toMatch(/stopped before it could start/i);
    expect(doc.getElementById('boot-detail-text')!.textContent).toContain('Unexpected token )');
  });

  it('leaves the running app alone once it is up', async () => {
    const { dom, doc } = boot();
    await appRenders(dom);

    // A rejected promise an hour into a session is the app's own business.
    // Covering a working screen with a boot panel would be the cure being
    // worse than the illness — and the panel is gone by then anyway.
    dom.window.dispatchEvent(
      new dom.window.ErrorEvent('error', { message: 'something later went wrong' }),
    );

    expect(doc.getElementById('boot')).toBeNull();
  });
});
