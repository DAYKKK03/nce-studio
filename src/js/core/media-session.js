const actions = ['play', 'pause', 'previoustrack', 'nexttrack'];
export function mediaState(playing) {
  if (navigator.mediaSession) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
}
export function bindMediaSession(lesson, handlers) {
  const session = navigator.mediaSession;
  if (!session) return;
  if (window.MediaMetadata) {
    session.metadata = lesson
      ? new MediaMetadata({
          title: `L${lesson.lessonId} · ${lesson.title}`,
          artist: 'NCE Studio',
          album: 'Book ' + lesson.book,
          artwork: [192, 512].map((n) => ({
            src: new URL(import.meta.env.BASE_URL + `studio-${n}.png`, location.href).href,
            sizes: `${n}x${n}`,
            type: 'image/png',
          })),
        })
      : null;
  }
  for (const action of actions) {
    try {
      session.setActionHandler(action, handlers?.[action] || null);
    } catch {
      /* Some browsers expose only a subset of controls. */
    }
  }
  session.playbackState = lesson ? 'paused' : 'none';
}
