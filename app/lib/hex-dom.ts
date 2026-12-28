export const HEX_CLASS = 'hex';
export const HEX_SELECTOR = `.${HEX_CLASS}`;
export const HEX_TEXT_ATTR = 'data-hex-text';
export const HEX_TEXT_SELECTOR = `[${HEX_TEXT_ATTR}]`;
export const HEX_GRID_ATTR = 'data-hex-grid';
export const HEX_GRID_SELECTOR = `[${HEX_GRID_ATTR}]`;
export const HEX_DIALOG_SHELL_CLASS = 'hex_dialog_shell';
export const HEX_DIALOG_SHELL_ATTR = 'data-hex-dialog-shell';
export const HEX_DIALOG_SHELL_SELECTOR = `[${HEX_DIALOG_SHELL_ATTR}], .${HEX_DIALOG_SHELL_CLASS}`;
export const HOME_HEX_LINK_ID = 'home-hex-link';
export const PREVIOUS_PAGE_LINK_ID = 'previous-page-link';
export const SITE_HEADER_ID = 'site-header';
export const SITE_HEADER_SELECTOR = `#${SITE_HEADER_ID}`;
export const HEX_BUTTON_CLASS = 'hex_button';
export const hexButtonSelector = (id: string) => `#${id} .${HEX_BUTTON_CLASS}`;
export const SCREENSHOT_THUMBNAIL_ATTR = 'data-screenshot-thumbnail';
export const SCREENSHOT_THUMBNAIL_SELECTOR = `[${SCREENSHOT_THUMBNAIL_ATTR}]`;
export const DIALOG_ROLE_SELECTOR = '[role="dialog"]';
export const DIALOG_SCROLL_SELECTOR = '[data-dialog-scroll]';

// Running and server back faces use <br> elements to separate stat list entries.
export function isStatListElement(element: HTMLElement): boolean {
  return element.querySelector('br') !== null;
}
