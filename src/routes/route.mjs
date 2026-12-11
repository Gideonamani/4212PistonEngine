// The app's address, kept in the URL hash so every screen can be bookmarked and the browser Back button works:
//   #/explore    #/explore?model=<id>    #/check    #/credits    #/learn    #/learn/<course>    #/learn/<course>/<lesson>/step/<n>
//   #/learn/<course>/<lesson>/complete
// An open Explore model may carry a shared view after its id (#/explore?model=<id>&v=1&part=…, src/viewer/core/shared-view.mjs); `view`
// keeps those parameters as written, for the viewer to read.
// Pure functions only; useRoute.ts connects them to the browser.

/**
 * @typedef {{ view: 'explore', model?: string, shared?: string } | { view: 'check' } | { view: 'credits' } | { view: 'learn', course?: string, lesson?: string, step?: number, complete?: boolean }} Route
 */

const safeDecode = (part) => {
  try { return decodeURIComponent(part); } catch { return part; }
};

/**
 * The route a hash stands for. Anything unrecognised is Explore, and a missing or invalid step number is step 1.
 * @param {string} hash
 * @returns {Route}
 */
export function parseHash(hash) {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split(/\?(.*)/s);
  const [view, course, lesson, tail, number] = path.split('/').map(safeDecode);
  if (view === 'check') return { view: 'check' };
  if (view === 'credits') return { view: 'credits' };
  if (view !== 'learn') return exploreRoute(query);
  const route = { view: 'learn' };
  if (course) route.course = course;
  if (course && lesson) {
    route.lesson = lesson;
    if (tail === 'complete') route.complete = true;
    else if (tail === 'step') route.step = Math.max(Math.floor(Number(number)) || 1, 1);
  }
  return route;
}

/** Explore, with the model and shared view its query names. */
function exploreRoute(query) {
  const params = new URLSearchParams(query);
  const model = params.get('model');
  if (!model) return { view: 'explore' };
  params.delete('model');
  const shared = params.toString().replace(/%2C/g, ',');
  return shared ? { view: 'explore', model, shared } : { view: 'explore', model };
}

/**
 * The hash for a route; parseHash(formatRoute(route)) gives the route back.
 * @param {Route} route
 * @returns {string}
 */
export function formatRoute(route) {
  if (route.view === 'explore' && route.model) return `#/explore?model=${encodeURIComponent(route.model)}${route.shared ? `&${route.shared}` : ''}`;
  if (route.view !== 'learn') return `#/${route.view}`;
  let hash = '#/learn';
  if (route.course) {
    hash += `/${encodeURIComponent(route.course)}`;
    if (route.lesson) {
      hash += `/${encodeURIComponent(route.lesson)}`;
      if (route.complete) hash += '/complete';
      else if (route.step) hash += `/step/${route.step}`;
    }
  }
  return hash;
}

/**
 * The course and lesson a Learn route names, if they exist. A deep dive is a lesson that is not in the course's own list.
 * @template {{ id: string, lessons: { id: string }[], deepDives?: { id: string }[] }} T
 * @param {T[]} tracks
 * @param {Route} route
 * @returns {{ track?: T, lesson?: T['lessons'][number] }}
 */
export function resolveLearn(tracks, route) {
  if (route.view !== 'learn') return {};
  const track = tracks.find((item) => item.id === route.course);
  const lesson = track && (track.lessons.find((item) => item.id === route.lesson) || track.deepDives?.find((item) => item.id === route.lesson));
  return { track, lesson };
}
