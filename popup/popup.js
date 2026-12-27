const $ = (id) => document.getElementById(id);
const systemDark = matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const theme = $('theme').value === 'auto' ? (systemDark.matches ? 'dark' : 'light') : $('theme').value;
  document.documentElement.dataset.theme = theme;
  $('logo').src = `../assets/logo/logo-${theme}.svg`;
}

async function init() {
  const settings = await chrome.storage.local.get({ enabled: true, theme: 'auto' });
  $('enabled').checked = settings.enabled;
  $('theme').value = settings.theme;
  applyTheme();
  $('enabled').onchange = () => chrome.storage.local.set({ enabled: $('enabled').checked });
  $('theme').onchange = () => { chrome.storage.local.set({ theme: $('theme').value }); applyTheme(); };
  systemDark.onchange = applyTheme;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const send = (type) => chrome.tabs.sendMessage(tab.id, type).catch(() => false);

  if (!tab?.url?.startsWith('https://www.youtube.com/')) {
    $('status').textContent = 'Extensa works on YouTube. Open it to start researching.';
    $('go').textContent = 'Open YouTube';
    $('go').onclick = () => chrome.tabs.create({ url: 'https://www.youtube.com/' });
  } else if (await send('ping')) {
    $('status').textContent = 'Ready on this YouTube tab.';
    $('go').textContent = 'Open research panel';
    $('go').onclick = async () => { await send('open'); window.close(); };
  } else {
    // Tabs opened before the extension was installed have no overlay until reloaded.
    $('status').textContent = 'Reload this YouTube tab to start Extensa.';
    $('go').textContent = 'Reload tab';
    $('go').onclick = async () => { await chrome.tabs.reload(tab.id); window.close(); };
  }
}
init();
