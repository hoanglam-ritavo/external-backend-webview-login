export interface TaskDraft {
  title: string;
  description?: string | null;
}
export type TaskPatch = Partial<TaskDraft> & { completed?: boolean };
export interface Task extends TaskDraft {
  id: string;
  description: string | null;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}
export const titleLimit = 150;
export const descriptionLimit = 2000;
