export type Domain = 'personal' | 'professional';

/** Everything the Universal Capture sheet knows how to file. */
export type EntryType = 'emotion' | 'meal' | 'sleep' | 'idea' | 'task' | 'meeting';

export const PERSONAL_TYPES: EntryType[] = ['emotion', 'meal', 'sleep'];
export const PROFESSIONAL_TYPES: EntryType[] = ['idea', 'task', 'meeting'];

export const TYPE_LABEL: Record<EntryType, string> = {
  emotion: 'Emotion',
  meal: 'Meal',
  sleep: 'Sleep',
  idea: 'Idea',
  task: 'Task',
  meeting: 'Meeting',
};

export const EMOTIONS = [
  'JOY',
  'CALM',
  'FOCUS',
  'GRATEFUL',
  'ANXIETY',
  'TIRED',
  'RESTLESS',
  'LOW',
] as const;

export type Night = {
  date: string; // yyyy-mm-dd
  total: number; // hours
  deep: number; // hours
  bed: string; // HH:MM
  wake: string; // HH:MM
};

export type Meal = { id: string; date: string; time: string; text: string };
export type Idea = { id: string; ts: number; text: string };
export type Task = { id: string; ts: number; text: string; done: boolean };
export type Meeting = {
  id: string;
  date: string;
  time: string;
  title: string;
  attended: boolean;
};
export type Project = { id: string; name: string; progress: number };

export type State = {
  nights: Night[];
  /** date -> active emotion tags */
  emotions: Record<string, string[]>;
  meals: Meal[];
  ideas: Idea[];
  tasks: Task[];
  meetings: Meeting[];
  projects: Project[];
};
