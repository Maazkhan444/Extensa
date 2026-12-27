// Runs in YouTube's own JS world, the only place the player's data is reachable.
// Answers the overlay's request with a JSON string.
document.addEventListener('extensa:request', () => {
  const player = document.querySelector(location.pathname.startsWith('/shorts/') ? '#shorts-player' : '#movie_player');
  const response = player?.getPlayerResponse?.();
  const v = response?.videoDetails;
  const m = response?.microformat?.playerMicroformatRenderer;
  document.dispatchEvent(new CustomEvent('extensa:video', {
    detail: JSON.stringify(v ? {
      id: v.videoId, title: v.title, channel: v.author, views: v.viewCount ?? m?.viewCount, seconds: v.lengthSeconds,
      tags: v.keywords, likes: m?.likeCount, published: m?.publishDate, category: m?.category,
    } : null),
  }));
});
