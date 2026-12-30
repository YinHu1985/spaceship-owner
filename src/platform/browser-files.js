/** Browser files and local preferences. Controllers never access Blob or localStorage. */
export function createBrowserFiles({ document, window }) {
  const urls = new Map();
  function readQuality() { try { return window.localStorage.getItem('frontier-quality') || 'high'; } catch { return 'high'; } }
  function writeQuality(value) { try { window.localStorage.setItem('frontier-quality', value); } catch { /* Optional preference. */ } }
  function readTestMode() { try { return window.localStorage.getItem('frontier-test-mode') === 'true'; } catch { return false; } }
  function writeTestMode(value) { try { window.localStorage.setItem('frontier-test-mode', String(value === true)); } catch { /* Session only. */ } }
  function readTutorials() { try { return window.localStorage.getItem('frontier-tutorials') !== 'false'; } catch { return true; } }
  function writeTutorials(enabled) { try { window.localStorage.setItem('frontier-tutorials', String(enabled)); } catch { /* Session only. */ } }
  function exportSave(state) {
    const blob = new window.Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const link = document.createElement('a'), url = window.URL.createObjectURL(blob);
    urls.set(url, undefined);
    try {
      link.href = url;
      link.download = `边境漫游者-第${state.day}周.json`;
      link.click();
      const timer = window.setTimeout(() => { window.URL.revokeObjectURL(url); urls.delete(url); }, 1000);
      urls.set(url, timer);
    } catch (error) {
      window.URL.revokeObjectURL(url); urls.delete(url);
      throw error;
    }
  }
  async function readSave(file) {
    if (file.size > 8000000) throw new Error('文件过大');
    const text = await file.text();
    if (text.length > 8000000) throw new Error('文件过大');
    return JSON.parse(text);
  }
  return {
    readQuality, writeQuality, readTestMode, writeTestMode, readTutorials, writeTutorials, exportSave, readSave,
    destroy() { for (const [url, timer] of urls) { window.clearTimeout(timer); window.URL.revokeObjectURL(url); } urls.clear(); },
  };
}
