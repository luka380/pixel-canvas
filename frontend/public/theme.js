{
  let saved = null
  try {
    saved = localStorage.getItem('theme')
  } catch {
    // Storage can be switched off. Then the theme of the system is used.
  }
  const system = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.dataset.theme = saved === 'dark' || saved === 'light' ? saved : system
}
