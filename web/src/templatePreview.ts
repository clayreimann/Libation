/** The book a row's "Edit naming templates" chose, so the Settings page previews templates with it, as the desktop's editor does. */
export interface PreviewBook {
  asin: string;
  title: string;
}

let current: PreviewBook | null = null;

export const setPreviewBook = (b: PreviewBook | null): void => {
  current = b;
};

export const previewBook = (): PreviewBook | null => current;
