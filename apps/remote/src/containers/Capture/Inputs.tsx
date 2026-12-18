import { Alert, Button } from "@repo/ui";
import { useState } from "react";
import { MdMic, MdVideocam } from "react-icons/md";

import { useCapture } from "../../contexts/capture";
import { AudioDialog, AudioRow } from "./Audio";
import { ConnectDialog, SourceRows } from "./Cameras";
import { useProjectAudio } from "./useProjectAudio";

export const Inputs = () => {
  const { cameras, audioSources } = useCapture((s) => ({
    cameras: s.cameras,
    audioSources: s.audioSources,
  }));
  const audio = useProjectAudio();
  const [connecting, setConnecting] = useState(false);
  const [settingUpAudio, setSettingUpAudio] = useState(false);
  const local = audio.recording;
  // Until the project has it, eg. offline, this computer's shows on its own
  const localOnly =
    !!local && !audioSources.some((s) => s.id === local.sourceId);
  const empty = cameras.length + audioSources.length === 0 && !localOnly;

  return (
    <section className="rt--capture-section">
      <div className="rt--capture-section-header">
        <h3>Inputs</h3>
        <span className="flex gap-1.5">
          <Button
            variant="outline"
            size="xs"
            onClick={() => setConnecting(true)}
          >
            <MdVideocam />
            Camera
          </Button>
          {audio.supported && (
            <Button
              variant="outline"
              size="xs"
              onClick={() => setSettingUpAudio(true)}
            >
              <MdMic />
              Audio
            </Button>
          )}
        </span>
      </div>
      {empty ? (
        <p className="text-sm text-secondary">
          {audio.supported
            ? "Record video from a phone or computer, or a mixer plugged into this computer, along with what's on screen."
            : "Connect a phone or computer to record video along with what's on screen."}
        </p>
      ) : (
        <ul className="rt--capture-takes">
          <SourceRows
            audio={audio}
            onChangeAudio={() => setSettingUpAudio(true)}
          />
          {localOnly && (
            <AudioRow audio={audio} onChange={() => setSettingUpAudio(true)} />
          )}
        </ul>
      )}
      {audio.error && <Alert variant="destructive" title={audio.error} />}
      <ConnectDialog open={connecting} onOpenChange={setConnecting} />
      {audio.supported && (
        <AudioDialog
          audio={audio}
          open={settingUpAudio}
          onOpenChange={setSettingUpAudio}
        />
      )}
    </section>
  );
};
