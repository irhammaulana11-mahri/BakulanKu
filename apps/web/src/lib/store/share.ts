export const storeUrl = (origin: string, slug: string) => new URL(`/${slug}`, origin).href;

/** Opens WhatsApp with the message ready; the merchant picks who gets it. */
export const shareHref = (storeName: string, url: string) =>
  `https://wa.me/?text=${encodeURIComponent(`Pesan belanjaan di ${storeName} lewat link ini, tinggal ambil di lapak: ${url}`)}`;
