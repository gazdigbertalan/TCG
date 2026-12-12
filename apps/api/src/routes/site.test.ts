import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { siteRoutes } from './site.js';

describe('landing page', () => {
  it('serves the page in the visitor language, the icon and the beta form', async () => {
    const app = Fastify();
    await siteRoutes(app);
    const hu = await app.inject({ url: '/', headers: { 'accept-language': 'hu-HU,hu;q=0.9' } });
    expect(hu.statusCode).toBe(200);
    expect(hu.body).toContain('lang="hu"');
    expect(hu.body).toContain('/v1/waitlist');
    expect(hu.body).toContain('/privacy?lang=hu');
    const en = await app.inject({ url: '/?lang=en' });
    expect(en.body).toContain('Join the beta');
    const del = await app.inject({ url: '/delete-account?lang=hu' });
    expect(del.body).toContain('Fiók törlése');
    const icon = await app.inject({ url: '/icon.png' });
    expect(icon.headers['content-type']).toBe('image/png');
  });
});
