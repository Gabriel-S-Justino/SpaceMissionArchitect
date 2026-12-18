import { buildTimeline, type TimelineInput } from '../../engine/orbital-mechanics/missionTrajectory';

self.onmessage = ({ data }: MessageEvent<TimelineInput>) => {
  try {
    self.postMessage({ timeline: buildTimeline(data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
