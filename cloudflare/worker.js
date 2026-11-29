export default {
  async fetch(request, env) {
    const requestUrl = new URL(request.url);

    if (requestUrl.pathname === '/api' || requestUrl.pathname.startsWith('/api/')) {
      if (!env.API_ORIGIN) {
        return Response.json(
          { success: false, message: 'The backend API is not configured.' },
          { status: 503 }
        );
      }

      let apiUrl;
      try {
        apiUrl = new URL(env.API_ORIGIN);
        if (apiUrl.protocol !== 'https:') throw new Error('API_ORIGIN must use HTTPS.');
      } catch {
        return Response.json(
          { success: false, message: 'The backend API URL is invalid.' },
          { status: 503 }
        );
      }

      apiUrl.pathname = `${apiUrl.pathname.replace(/\/$/, '')}${requestUrl.pathname}`;
      apiUrl.search = requestUrl.search;
      return fetch(new Request(apiUrl, request));
    }

    return env.ASSETS.fetch(request);
  }
};
