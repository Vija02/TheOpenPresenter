export type ChangelogEntry = {
  date: string;
  title: string;
  body: string;
  details?: string;
  link?: string;
};

const NOVEMBER_2026 =
  "https://theopenpresenter.com/blog/whats-new-november-2026";
const OCTOBER_2026 = "https://theopenpresenter.com/blog/whats-new-october-2026";
const SEPTEMBER_2026 =
  "https://theopenpresenter.com/blog/whats-new-september-2026";
const AUGUST_2026 = "https://theopenpresenter.com/blog/whats-new-august-2026";

// Newest first
export const changelog: ChangelogEntry[] = [
  {
    date: "2026-12-27",
    title: "NDI® output",
    body: "Send any output from the Studio app to OBS, vMix or your video mixer over your network, with sound. Lay your lyrics over a camera for your livestream.",
  },
  {
    date: "2026-12-18",
    title: "Multitrack audio recording",
    body: "Plug your mixer into the Studio computer and record every channel with your service, then mix it when you play it back.",
  },
  {
    date: "2026-12-06",
    title: "Cast to your TV",
    body: "Present straight to a TV with AirPlay, Miracast or Chromecast. You can also share your screen from the phone app.",
  },
  {
    date: "2026-12-01",
    title: "Record and replay your services",
    body: "Record a service and play it back later. Schedule recordings and add cameras.",
  },
  {
    date: "2026-11-30",
    title: "TheOpenPresenter on your phone",
    body: "Our mobile app is out for iPhone and Android. Run your service from your phone, wherever you are in the room.",
    link: NOVEMBER_2026,
  },
  {
    date: "2026-11-24",
    title: "Custom fonts",
    body: "Upload your church's fonts and use them in your lyrics, slides and timers. Everything on screen can match your branding.",
    link: NOVEMBER_2026,
  },
  {
    date: "2026-11-23",
    title: "Service schedules",
    body: "Set your service times and a new project is ready for you each week. Less setup, so you can spend your time on the service itself.",
    link: NOVEMBER_2026,
  },
  {
    date: "2026-11-19",
    title: "Linked PowerPoint files",
    body: "Link a PowerPoint file instead of uploading a copy. Edit it on your computer and your slides update by themselves, so last-minute changes are no trouble.",
    link: NOVEMBER_2026,
  },
  {
    date: "2026-11-13",
    title: "A new way to present",
    body: "See which screen is showing what, all in one place. Switch what's on each screen without losing track.",
    link: NOVEMBER_2026,
  },
  {
    date: "2026-11-09",
    title: "Right-to-left languages",
    body: "Lyrics and slides now work with languages like Arabic and Hebrew. Text flows the right way, so your whole church can follow along.",
    link: NOVEMBER_2026,
  },
  {
    date: "2026-11-02",
    title: "Looks",
    body: "Style all your screens in one place, with presets to start from. Pick a look once and every scene stays consistent.",
    link: NOVEMBER_2026,
  },
  {
    date: "2026-10-23",
    title: "New sidebar with live preview",
    body: "See what's on screen while you pick your next scene. You always know what the room is seeing, even while you get ready for what's next.",
    link: OCTOBER_2026,
  },
  {
    date: "2026-10-21",
    title: "PowerPoint animations and videos",
    body: "Your PowerPoint animations and Google Slides videos now play as they should. Your slides look just like they did when you made them.",
    link: OCTOBER_2026,
  },
  {
    date: "2026-10-18",
    title: "Music player upgrade",
    body: "Play YouTube playlists, search Spotify or use your own audio. Set the mood before and after your service, all from one place.",
    link: OCTOBER_2026,
  },
  {
    date: "2026-10-11",
    title: "Musician view",
    body: "Give your worship team the chords, right on their screen. It follows along as you present, so no one has to turn pages.",
    link: OCTOBER_2026,
  },
  {
    date: "2026-10-10",
    title: "The new desktop app",
    body: "Our desktop app now works offline and syncs with the cloud when you're back online. A bad connection won't stop your service.",
    link: OCTOBER_2026,
  },
  {
    date: "2026-10-06",
    title: "ChurchSuite integration",
    body: "Bring your ChurchSuite plans straight in. Your service order is ready to present without typing it out again.",
    link: OCTOBER_2026,
  },
  {
    date: "2026-10-04",
    title: "Speaker view",
    body: "See your notes and all your slides, and draw on slides as you go. Speakers can stay on track and point out what matters.",
    link: OCTOBER_2026,
  },
  {
    date: "2026-09-21",
    title: "Live confidence monitors",
    body: "Build a confidence monitor from live data like the next slide and the time. Everyone on stage knows what's coming up.",
    link: SEPTEMBER_2026,
  },
  {
    date: "2026-09-19",
    title: "Slido plugin",
    body: "Show your Slido polls and Q&A on screen. Get your congregation involved and see their answers live.",
    link: SEPTEMBER_2026,
  },
  {
    date: "2026-09-16",
    title: "Chords in lyrics",
    body: "Add chords to your songs and change the key. Your band gets the right chords, even when you sing a song in a new key.",
    link: SEPTEMBER_2026,
  },
  {
    date: "2026-09-14",
    title: "Planning Center import",
    body: "Bring your Planning Center plans and songs straight in. Plan in Planning Center and present here, with no copying in between.",
    link: SEPTEMBER_2026,
  },
  {
    date: "2026-09-11",
    title: "Upload links",
    body: "Let others send you their slides with a simple link. Visiting speakers and other teams can get their slides to you before the service.",
    link: SEPTEMBER_2026,
  },
  {
    date: "2026-08-23",
    title: "Build your own plugin",
    body: "Make a plugin for exactly what your church needs. If something's missing, you can add it yourself.",
    link: AUGUST_2026,
  },
  {
    date: "2026-08-17",
    title: "Custom slides",
    body: "Make your own slides right inside the app. Announcements and notices are quick to make, with no other tools needed.",
    link: AUGUST_2026,
  },
  {
    date: "2026-08-12",
    title: "Canva import",
    body: "Bring your Canva designs in as slides. Design in Canva and present here, looking just how you made it.",
    link: AUGUST_2026,
  },
  {
    date: "2026-08-07",
    title: "AI that edits your slides",
    body: "Ask for a change and let AI do it for you. Fix a typo or tweak a layout just by saying what you want.",
    link: AUGUST_2026,
  },
  {
    date: "2026-08-03",
    title: "New layout editor",
    body: "Design exactly how your slides look on screen. Place your lyrics, images and text where you want them.",
    link: AUGUST_2026,
  },
  {
    date: "2026-07-21",
    title: "Bible plugin",
    body: "Show any verse on screen in a few taps, and keep the translations you use most close at hand.",
  },
  {
    date: "2026-07-07",
    title: "Songbook and setlist import",
    body: "Keep your songs in one songbook and bring in whole setlists. Add a song once and reuse it every week.",
  },
  {
    date: "2026-06-28",
    title: "AI song formatting",
    body: "Paste your lyrics and we'll sort them into verses and choruses for you. Adding a new song takes seconds.",
  },
  {
    date: "2026-06-23",
    title: 'A new "add scene" page',
    body: "Finding the right plugin is quicker and easier. See everything you can add, grouped so it's easy to browse.",
  },
  {
    date: "2026-06-15",
    title: "Desktop apps for Windows, Mac and Linux",
    body: "Run TheOpenPresenter right on your computer. It works like the web app, with no browser needed.",
  },
  {
    date: "2026-05-18",
    title: "TheOpenPresenter on your TV",
    body: "Show your slides straight from your TV with our TV apps. Type in a short code to connect and it's ready to go.",
  },
  {
    date: "2026-05-07",
    title: "Let guests use your screens",
    body: "Visiting speakers and other teams can scan a screen's QR code to present on it. Let them straight in or approve each request, and choose whether anyone can ask or only people with a passcode.",
  },
  {
    date: "2026-04-26",
    title: "A big step up for slides and lyrics",
    body: "Better PowerPoint and PDF import, slides that play by themselves, song arrangements, and videos behind your lyrics.",
  },
  {
    date: "2026-03-31",
    title: "Every screen in the room",
    body: "Give each screen its own layout, let people follow along with a QR code, and keep all your media in one library.",
  },
  {
    date: "2025-05-24",
    title: "The whole app, redesigned",
    body: "We rebuilt the whole app to look cleaner and feel faster. You can also upload PowerPoint and PDF files and present them as slides.",
  },
  {
    date: "2025-04-16",
    title: "Countdowns, websites and a home for your media",
    body: "Put a countdown timer or any website on screen. Everything you upload now has its own page too, so it's easy to find and manage.",
  },
  {
    date: "2024-11-25",
    title: "Everything your service needs",
    body: "Google Slides, videos, images, radio, worship pads and audio recording, all alongside your lyrics.",
  },
  {
    date: "2024-07-23",
    title: "Where it all started",
    body: "Our very first public version: lyrics on screen and the plugin system for everything else.",
  },
];
