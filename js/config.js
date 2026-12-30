// config.js: the few settings every module shares.
//
// The repo name is NOT typed here. It is read from the web address
// (johnbui765.github.io/<repo>/...), so the only file that names the repo
// is manifest.json. Every cache and database name starts with PREFIX, because
// all apps on this site share one origin and must not touch each other's data.

export const VERSION = '1.0.0';           // bump on every release (sw.js has the same number)
export const SCHEMA = 2;                  // version of the saved layout format (see migrate.js)

const path = typeof location !== 'undefined' ? location.pathname : '/';     // (no location when tests run in Node)
const first = path.split('/').filter(Boolean)[0] || '';
export const APP_ID = (first && !first.includes('.') ? first : 'accomodation-model').toLowerCase();
export const PREFIX = APP_ID + '-';       // e.g. "accomodation-model-"
