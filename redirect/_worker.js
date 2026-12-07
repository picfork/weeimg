// Old domains (tinypngfree.com, www.*) all 301 to the canonical host, keeping path and query.
export default {
  fetch(request) {
    const url = new URL(request.url);
    return Response.redirect(`https://weeimg.com${url.pathname}${url.search}`, 301);
  },
};
