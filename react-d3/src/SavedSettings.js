import { defaults } from './GraphContext';

// Remembers the user's view settings in a cookie. The cookie records the commit SHA of the build that
// wrote it; a cookie from a different build is discarded so a new deployment always starts from defaults.
export const COOKIE_NAME = 'bigava_config';
export const BUILD_SHA = process.env.REACT_APP_GIT_SHA || 'dev';
const MAX_AGE_SECONDS = 180 * 24 * 60 * 60;
// Browsers cap a cookie at ~4KB; leave room for the name and attributes.
const MAX_COOKIE_BYTES = 3800;

function cookiePath() {
  return process.env.PUBLIC_URL || '/';
}

function writeCookie(value, maxAge) {
  document.cookie = `${COOKIE_NAME}=${value}; path=${cookiePath()}; max-age=${maxAge}; SameSite=Lax`;
}

export function clearSavedSettings() {
  writeCookie('', 0);
}

export function readSavedSettings() {
  const raw = document.cookie.split('; ').find(c => c.startsWith(`${COOKIE_NAME}=`));
  if (!raw) return {};
  try {
    const parsed = JSON.parse(decodeURIComponent(raw.slice(COOKIE_NAME.length + 1)));
    if (parsed.sha === BUILD_SHA && parsed.settings && typeof parsed.settings === 'object') {
      return parsed.settings;
    }
  } catch (e) {
    // fall through: unreadable cookie is treated like an outdated one
  }
  clearSavedSettings();
  return {};
}

// Snapshot taken at load: some panels edit config objects in place, which would otherwise alter `defaults`.
function deepClone(value) {
  if (value instanceof Date) return new Date(value.getTime());
  if (Array.isArray(value)) return value.map(deepClone);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deepClone(v)]));
  }
  return value;
}
const pristineDefaults = deepClone(defaults);
export function defaultConfig() {
  return deepClone(pristineDefaults);
}

// Settings equal to these are not stored, so the cookie only exists while something differs from the defaults.
const defaultSettings = JSON.parse(JSON.stringify({
  ...pickConfigSettings(pristineDefaults),
  hideUnselected: false,
  selectedNodes: [],
  legendLabels: [],
  legendIncludesLabelers: true,
  selectionRule: 'either',
}));

function isDefault(settings) {
  return Object.keys(settings).every(k => JSON.stringify(settings[k]) === JSON.stringify(defaultSettings[k]));
}

// Merges `partial` into the saved settings. Selected nodes are dropped first if the cookie would be too big.
export function saveSettings(partial) {
  const settings = { ...readSavedSettings(), ...partial };
  if (isDefault(settings)) {
    clearSavedSettings();
    return;
  }
  const encode = s => encodeURIComponent(JSON.stringify({ sha: BUILD_SHA, settings: s }));
  let value = encode(settings);
  if (value.length > MAX_COOKIE_BYTES && settings.selectedNodes) {
    console.warn(`Too many selected nodes to remember in the ${COOKIE_NAME} cookie; selection not saved.`);
    delete settings.selectedNodes;
    value = encode(settings);
  }
  if (value.length > MAX_COOKIE_BYTES) {
    console.warn(`Settings too large for the ${COOKIE_NAME} cookie; not saved.`);
    return;
  }
  writeCookie(value, MAX_AGE_SECONDS);
}

// The parts of the app config that are remembered (DB/API settings and the join query are not).
export function pickConfigSettings(config) {
  return {
    sortingConf: config.sortingConf,
    consensusConf: config.consensusConf,
    filterConf: config.filterConf,
    targetsampledataset: config.targetsampledataset,
    zoomTransform: config.zoomTransform,
  };
}

export function applySavedConfig(config, saved = readSavedSettings()) {
  const out = { ...config };
  ['sortingConf', 'consensusConf', 'filterConf'].forEach(key => {
    if (saved[key]) out[key] = { ...config[key], ...saved[key] };
  });
  if (saved.filterConf?.datetimeRanges) {
    out.filterConf.datetimeRanges = saved.filterConf.datetimeRanges.map(([start, end]) => [new Date(start), new Date(end)]);
  }
  if (saved.targetsampledataset) out.targetsampledataset = saved.targetsampledataset;
  if (saved.zoomTransform) out.zoomTransform = saved.zoomTransform;
  return out;
}
