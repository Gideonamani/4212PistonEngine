// Links made to be shared (issues #152, #153). The app's own address keeps the screen after the "#", which link previews never see: a chat
// app asks for the page without it, reads only index.html, and every link would look the same. So a shared link goes to a small page of
// its own under s/ instead, which carries that model's or lesson's title, description and picture (scripts/share/share-pages.mjs writes
// one for each), and which sends the person who opens it on to the app at the screen it stands for.
//
//   s/model/<model id>/?<shared view>     ->  #/explore?model=<model id>&<shared view>
//   s/learn/<course>/                     ->  #/learn/<course>
//   s/learn/<course>/<lesson>/?step=<n>   ->  #/learn/<course>/<lesson>/step/<n>
//
// Pure functions only: the app uses shareLink, the share pages use shareTarget, and scripts/test_share_pages.mjs checks they agree.
import { formatRoute } from './route.mjs';

export const SHARE_FOLDER = 's';

const segment = (value) => encodeURIComponent(value);

/**
 * The share page's folder for a route, relative to the app (with a trailing slash), or undefined for a screen with no share page.
 * @param {import('./route.mjs').Route} route
 */
export function sharePath(route) {
  if (route.view === 'explore' && route.model) return `${SHARE_FOLDER}/model/${segment(route.model)}/`;
  if (route.view === 'learn' && route.course && route.lesson) return `${SHARE_FOLDER}/learn/${segment(route.course)}/${segment(route.lesson)}/`;
  if (route.view === 'learn' && route.course) return `${SHARE_FOLDER}/learn/${segment(route.course)}/`;
  return undefined;
}

/**
 * The link to share for a route: its share page with the view (or step) in the query, or the app's own address for a screen without one.
 * @param {string | URL} appBase  the app's folder, e.g. new URL('.', location.href)
 * @param {import('./route.mjs').Route} route
 */
export function shareLink(appBase, route) {
  const base = new URL('.', appBase);
  const folder = sharePath(route);
  if (!folder) return new URL(formatRoute(route), base).href;
  const query = route.view === 'explore' ? route.shared ?? '' : route.view === 'learn' && route.lesson && route.step && route.step > 1 ? `step=${route.step}` : '';
  return new URL(folder + (query ? `?${query}` : ''), base).href;
}

/**
 * The app address a share page sends its visitor to, from the page's kind and ids and the query it was opened with.
 * scripts/share/share-pages.mjs inlines the same rule in each page; scripts/test_share_pages.mjs runs that copy against this one.
 * @param {{ kind: 'model', model: string } | { kind: 'course', course: string } | { kind: 'lesson', course: string, lesson: string }} page
 * @param {string} search  the share page's location.search
 */
export function shareTarget(page, search = '') {
  const params = new URLSearchParams(search.replace(/^\?/, ''));
  if (page.kind === 'model') {
    const shared = params.toString().replace(/%2C/g, ',');
    return formatRoute(shared ? { view: 'explore', model: page.model, shared } : { view: 'explore', model: page.model });
  }
  if (page.kind === 'course') return formatRoute({ view: 'learn', course: page.course });
  // Without a step (or with one that is not a whole number from 1) the lesson opens at its start, as a lesson does from the list.
  const lesson = { view: 'learn', course: page.course, lesson: page.lesson };
  const step = /^\d+$/.test(params.get('step') ?? '') ? Number(params.get('step')) : 0;
  return formatRoute(step > 0 ? { ...lesson, step } : lesson);
}
