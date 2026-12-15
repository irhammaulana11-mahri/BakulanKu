/**
 * MapTiler's raster tiles, in place of OpenStreetMap's own tile server: that server's usage policy forbids exactly this
 * (a distributed production app) and already blocks us (returns its "Access denied" placeholder tile instead of a map).
 * `NEXT_PUBLIC_MAPTILER_KEY` is a browser-exposed map key by design, restricted to this site's domain in MapTiler's own
 * dashboard, not a server secret.
 */
export const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY;

export const MAPTILER_TILE_URL = `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`;

export const MAPTILER_ATTRIBUTION =
  '&copy; <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener noreferrer">MapTiler</a> '
  + '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> kontributor';
