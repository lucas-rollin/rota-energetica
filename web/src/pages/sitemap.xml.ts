import type { APIRoute } from 'astro';

const PAGES = ['', 'fontes/'];

export const GET: APIRoute = ({ site }) => {
  const origin = site ?? new URL('https://lucas-rollin.github.io');
  const basePath = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;

  const urls = PAGES.map((slug) => {
    const loc = new URL(`${basePath}${slug}`, origin).toString();
    return `  <url>\n    <loc>${loc}</loc>\n  </url>`;
  }).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
