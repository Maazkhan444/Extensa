// Runs in YouTube's own JS world, the only place its data objects are reachable.
// Answers the overlay's request with a JSON string.
(() => {
  function playerVideo() {
    const player = document.querySelector(location.pathname.startsWith('/shorts/') ? '#shorts-player' : '#movie_player');
    const response = player?.getPlayerResponse?.();
    const v = response?.videoDetails;
    const m = response?.microformat?.playerMicroformatRenderer;
    return v ? {
      id: v.videoId, title: v.title, channel: v.author, channelId: v.channelId, thumbnail: v.thumbnail?.thumbnails?.at(-1)?.url,
      views: v.viewCount ?? m?.viewCount, seconds: v.lengthSeconds,
      tags: v.keywords, likes: m?.likeCount, published: m?.publishDate, category: m?.category,
    } : null;
  }

  // Videos beside the player show a channel name but no link, so their channel ids come from YouTube's data.
  function sidebarChannels() {
    const channels = {};
    (function walk(node) {
      if (!node || typeof node !== 'object') return;
      const card = node.lockupViewModel;
      if (!card) return Object.values(node).forEach(walk);
      const id = card.metadata?.lockupMetadataViewModel?.image?.decoratedAvatarViewModel?.rendererContext?.commandContext?.onTap?.innertubeCommand?.browseEndpoint?.browseId;
      if (id) channels[card.contentId] = id;
    })(document.querySelector('ytd-watch-next-secondary-results-renderer')?.data);
    return channels;
  }

  document.addEventListener('extensa:request', () => {
    const detail = JSON.stringify({ video: playerVideo(), channels: location.pathname === '/watch' ? sidebarChannels() : {} });
    document.dispatchEvent(new CustomEvent('extensa:page', { detail }));
  });
})();
