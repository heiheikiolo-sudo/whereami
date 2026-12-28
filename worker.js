export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/geo') {
      if (request.method !== 'GET') {
        return new Response('Method Not Allowed', {
          status: 405,
          headers: { Allow: 'GET', 'Cache-Control': 'no-store' }
        });
      }
      return geoResponse(request);
    }

    return env.ASSETS.fetch(request);
  }
};

function geoResponse(request) {
  const cf = request.cf || {};
  const data = { source: 'cloudflare' };

  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) data.ip = ip;
  if (cf.city) data.city = cf.city;
  if (cf.region) data.region = cf.region;
  if (cf.country) {
    data.country = cf.country;
    data.country_code = cf.country;
  }

  const lat = Number(cf.latitude);
  const lng = Number(cf.longitude);
  if (cf.latitude !== undefined && Number.isFinite(lat)) data.latitude = lat;
  if (cf.longitude !== undefined && Number.isFinite(lng)) data.longitude = lng;

  if (cf.timezone) data.timezone = cf.timezone;
  if (cf.postalCode) data.postal_code = cf.postalCode;
  if (cf.asn !== undefined && cf.asn !== null) data.asn = cf.asn;
  if (cf.asOrganization) data.isp = cf.asOrganization;

  return new Response(JSON.stringify(data), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    }
  });
}
