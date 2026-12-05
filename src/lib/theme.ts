/** Where a person's dark/light choice is kept in their browser (docs/DESIGN.md › Dark mode). */
export const THEME_KEY = "theme";

/**
 * Runs in <head> before paint: sets data-theme on <html> from the saved choice, or else the system setting, so the
 * page never flashes the other theme. Without JavaScript the page stays light.
 */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="dark"&&t!=="light")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t}catch(e){}`;
