import { applySavedConfig, clearSavedSettings, COOKIE_NAME, defaultConfig, readSavedSettings, saveSettings } from './SavedSettings';

const writeRaw = obj => {
  document.cookie = `${COOKIE_NAME}=${encodeURIComponent(JSON.stringify(obj))}; path=/`;
};

afterEach(() => clearSavedSettings());

describe('saved settings cookie', () => {
  it('round-trips non-default settings and revives date ranges', () => {
    const range = [new Date('2020-01-01T00:00:00Z'), new Date('2020-02-01T00:00:00Z')];
    saveSettings({
      sortingConf: { lhs: 'most chosen label', rhs: 'numerical id' },
      filterConf: { ...defaultConfig().filterConf, datetimeRanges: [range] },
    });
    const cfg = applySavedConfig(defaultConfig());
    expect(cfg.sortingConf.lhs).toBe('most chosen label');
    expect(cfg.filterConf.datetimeRanges[0][0]).toBeInstanceOf(Date);
    expect(cfg.filterConf.datetimeRanges[0][1].getTime()).toBe(range[1].getTime());
  });

  it('discards a cookie written by a different build', () => {
    writeRaw({ sha: 'some-other-commit', settings: { hideUnselected: true } });
    expect(readSavedSettings()).toEqual({});
    expect(document.cookie).not.toContain(COOKIE_NAME);
  });

  it('removes the cookie when everything is back to defaults', () => {
    saveSettings({ hideUnselected: true });
    expect(document.cookie).toContain(COOKIE_NAME);
    saveSettings({ hideUnselected: false });
    expect(document.cookie).not.toContain(COOKIE_NAME);
  });

  it('drops the selection rather than exceeding the cookie size limit', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const many = Array.from({ length: 500 }, (_, i) => `user_${i}`);
    saveSettings({ hideUnselected: true, selectedNodes: many });
    expect(readSavedSettings()).toEqual({ hideUnselected: true });
    warn.mockRestore();
  });
});
