import { HelpExample, HelpSheet, HelpTopic } from "@repo/ui";

export const SongEditInfo = () => (
  <HelpSheet title="Formatting songs" data-testid="ly-format-help">
    <HelpTopic title="Sections">
      Put the section name in square brackets on its own line. It can be
      anything you like: Verse 1, Chorus, Bridge, Tag.
      <HelpExample>
        {"[Verse 1]\nAmazing grace how sweet the sound"}
      </HelpExample>
    </HelpTopic>

    <HelpTopic title="Splitting a section into slides">
      A line with a single dash starts a new slide in the same section.
      <HelpExample>
        {
          "[Verse 1]\nAmazing grace how sweet the sound\n-\nThat saved a wretch like me"
        }
      </HelpExample>
    </HelpTopic>

    <HelpTopic title="Chords">
      Chords go inline in square brackets where they need to be. This is the
      ChordPro format which keeps your chords aligned.
      <HelpExample>{"[G]Amazing [C]grace how [D]sweet the sound"}</HelpExample>
    </HelpTopic>

    <HelpTopic title="Chord lines">
      For chords that are above the lines, prefix the line with a dot. This
      indicates that the whole line are for chords.
      <HelpExample>{"[Intro]\n.| D /// | Em / D / | G /// |"}</HelpExample>
    </HelpTopic>

    <HelpTopic title="Chords on screen">
      Chords are for the people on stage. They don't show up on the projected
      slides.
    </HelpTopic>
  </HelpSheet>
);
