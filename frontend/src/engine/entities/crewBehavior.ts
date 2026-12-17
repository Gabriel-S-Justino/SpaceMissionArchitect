import { createRng } from '../core/rng';

export type Activity = 'stand' | 'inspect' | 'clipboard' | 'console' | 'crouch' | 'reach-up' | 'walk' | 'point';

/** A route follows adjacent stations along a surveyed, unobstructed aisle. */
export interface CrewTask {
  activity: Activity;
  seconds: number;
  priority?: 'assembly';
}

export function createCrewBehavior(duty: Activity, seed: number, stations = 0, tasks?: readonly CrewTask[]) {
  const random = createRng(seed);
  let activity: Activity = duty === 'walk' ? 'inspect' : duty;
  let remaining = 2 + 5 * random();
  let station = 0;
  let goal = 0;
  let previous = -1;
  let interlocked = false;
  let lastTask: Activity = activity;
  let nextTask = 0;
  let assemblyWasActive = false;

  function update(dt: number, exclusionActive: boolean, assemblyActive = false): Activity {
    if (exclusionActive) {
      interlocked = true;
      return 'stand';
    }
    if (interlocked) {
      remaining = 0.8 + random();
      interlocked = false;
    }
    if (activity === 'walk') return activity;
    if (tasks?.length) {
      const priority = assemblyActive && !assemblyWasActive
        ? tasks.find(task => task.priority === 'assembly')
        : undefined;
      assemblyWasActive = assemblyActive;
      if (!priority) remaining -= dt;
      if (remaining <= 0 || priority) {
        const task = priority ?? tasks[nextTask++ % tasks.length]!;
        activity = task.activity;
        remaining = task.seconds * (0.85 + 0.3 * random());
      }
      return activity;
    }
    remaining -= dt;
    if (remaining > 0) return activity;
    if (duty === 'walk' && stations >= 2) {
      const choices = Array.from({ length: stations }, (_, i) => i)
        .filter(i => i !== station && (stations === 2 || i !== previous));
      previous = station;
      goal = choices[Math.floor(random() * choices.length)]!;
      activity = 'walk';
    } else {
      if (activity === duty && duty !== 'stand') activity = 'stand';
      else if (duty === 'stand') activity = lastTask === 'point' ? 'stand' : 'point';
      else activity = duty;
      lastTask = activity;
      remaining = activity === 'stand' ? 2 + 3 * random() : 6 + 11 * random();
    }
    return activity;
  }

  return {
    update,
    get nextStation() { return station + Math.sign(goal - station); },
    arrive() {
      if (activity !== 'walk') return;
      station += Math.sign(goal - station);
      if (station === goal) {
        activity = random() < 0.75 ? 'inspect' : 'stand';
        remaining = 3 + 7 * random();
      }
    },
  };
}
