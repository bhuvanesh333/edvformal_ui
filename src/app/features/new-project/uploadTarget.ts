/** Where uploaded sources land in the scaffolded project — same convention
 * `scaffold.py` already uses for the `design/` directory. Its own module
 * (rather than living in `NewProjectScreen.tsx`) so `AppModeChoiceOverlay`
 * can resolve the top module's uploaded path back to where it landed on
 * disk without pulling the wizard screen — lazy-loaded everywhere else — into
 * the main bundle. */
export const SOURCE_UPLOAD_TARGET_DIR = 'design';
