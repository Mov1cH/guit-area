/**
 * English dictionary — structure ready, partially translated.
 * Missing keys fall back to French (reference language).
 */
import type { Dictionary } from './fr';

type DeepPartial<T> = { [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]> };

export const en: DeepPartial<Dictionary> = {
  app: {
    tagline: 'Learn to play your favourite songs, at your own pace.',
    skipToContent: 'Skip to content',
    themeDark: 'Switch to dark theme',
    themeLight: 'Switch to light theme',
    language: 'Language',
    backHome: 'Back to home',
  },
  home: {
    title: 'Bring your song. We’ll play it together.',
    titleLead: 'Bring your song.',
    titleTail: 'We’ll play it together.',
    eyebrow: 'Guitar, one song at a time',
    privacy: 'Your files stay on your computer: nothing is sent to the Internet.',
    analyze: 'Work out the chords',
    demo: 'Try the demo song',
  },
  learn: {
    play: 'Play',
    pause: 'Pause',
    speed: 'Speed',
    loop: 'A-B loop',
    metronome: 'Metronome',
    fullscreen: 'Full screen',
    fullscreenExit: 'Exit full screen',
    levels: { beginner: 'Beginner', easy: 'Easy', intermediate: 'Intermediate', advanced: 'Advanced' },
  },
  youtube: {
    listenIntroSeparate: 'The video plays in the YouTube player. We pick out the chords and separate the instruments, for your personal use.',
    privacySeparate: 'Separated tracks stay in this browser, for you only: nothing is sent to the Internet.',
    homeTitle: 'Or start from a YouTube video',
    linkLabel: 'YouTube video link',
    open: 'Open the video',
    invalid: 'This is not a YouTube video link. Paste the address of the video page.',
    start: 'Listen and find the chords',
    haveFile: 'I have the audio file',
    openOnYouTube: 'Open on YouTube',
  },
};
