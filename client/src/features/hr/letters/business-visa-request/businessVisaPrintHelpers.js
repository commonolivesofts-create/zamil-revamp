// Helper functions for Business Visa Request print sheet.

export const isImageFile = (item) =>
  Boolean(item?.file) && String(item.file.type ?? '').startsWith('image/')